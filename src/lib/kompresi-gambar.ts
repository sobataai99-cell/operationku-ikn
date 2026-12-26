import sharp from "sharp";
import { formatUkuranFile } from "./format";

/**
 * Kompresi gambar kerja di server saat unggah (paket backup/arsip
 * 2026-12-27): JPG/PNG diperkecil supaya database Neon tidak cepat
 * penuh — lebar maks 2000px (tinggi mengikuti, tidak diperbesar),
 * JPEG kualitas 80. PNG tanpa transparansi diubah jadi JPEG (jauh
 * lebih kecil); PNG bertransparansi tetap PNG terkompresi. PDF tidak
 * dikompresi (isi vektor/teksnya tidak boleh berubah).
 *
 * Hasil kompresi hanya dipakai bila benar-benar lebih kecil dari
 * aslinya; bila gagal/lebih besar, file asli disimpan apa adanya —
 * unggah gambar kerja tidak boleh gagal gara-gara kompresi.
 * Orientasi EXIF foto HP diterapkan (rotate) sebelum metadata dibuang.
 */

export const GAMBAR_MAKS_LEBAR = 2000;
export const GAMBAR_JPEG_KUALITAS = 80;

export type HasilKompresi = {
  buffer: Buffer;
  mime: string;
  /** Ekstensi hasil akhir, mis. ".jpg" — untuk menyesuaikan nama file. */
  ext: string;
  ukuranAsli: number;
  ukuranTersimpan: number;
  /** true bila file yang disimpan hasil kompresi (lebih kecil). */
  dikompresi: boolean;
  lebarAsli: number | null;
  lebarTersimpan: number | null;
  /** Keterangan bahasa awam untuk banner sesudah unggah. */
  keterangan: string;
};

function keteranganDari(
  ukuranAsli: number,
  ukuranTersimpan: number,
  dikompresi: boolean,
  mime: string,
): string {
  if (mime === "application/pdf") {
    return `PDF disimpan apa adanya (${formatUkuranFile(ukuranAsli)}) — PDF tidak dikompresi.`;
  }
  if (!dikompresi) {
    return `Gambar sudah kecil (${formatUkuranFile(ukuranAsli)}) — disimpan apa adanya.`;
  }
  const hemat = Math.round((1 - ukuranTersimpan / ukuranAsli) * 100);
  return `Gambar dikompresi otomatis: ${formatUkuranFile(ukuranAsli)} → ${formatUkuranFile(ukuranTersimpan)} (hemat ${hemat}%).`;
}

export async function kompresGambarKerja(
  buffer: Buffer,
  mime: string,
): Promise<HasilKompresi> {
  const ukuranAsli = buffer.length;
  const extAsli = mime === "image/png" ? ".png" : mime === "application/pdf" ? ".pdf" : ".jpg";
  const apaAdanya = (lebar: number | null = null): HasilKompresi => ({
    buffer,
    mime,
    ext: extAsli,
    ukuranAsli,
    ukuranTersimpan: ukuranAsli,
    dikompresi: false,
    lebarAsli: lebar,
    lebarTersimpan: lebar,
    keterangan: keteranganDari(ukuranAsli, ukuranAsli, false, mime),
  });

  if (mime !== "image/jpeg" && mime !== "image/png") return apaAdanya();

  try {
    const meta = await sharp(buffer).metadata();
    const lebarAsli = meta.width ?? null;
    // PNG bertransparansi harus tetap PNG; selain itu JPEG q80.
    const tetapPng = mime === "image/png" && Boolean(meta.hasAlpha);
    let pipeline = sharp(buffer)
      .rotate()
      .resize({ width: GAMBAR_MAKS_LEBAR, withoutEnlargement: true });
    pipeline = tetapPng
      ? pipeline.png({ compressionLevel: 9 })
      : pipeline.jpeg({ quality: GAMBAR_JPEG_KUALITAS, mozjpeg: true });
    const hasil = await pipeline.toBuffer({ resolveWithObject: true });
    if (hasil.data.length >= ukuranAsli) return apaAdanya(lebarAsli);
    const mimeHasil = tetapPng ? "image/png" : "image/jpeg";
    return {
      buffer: hasil.data,
      mime: mimeHasil,
      ext: tetapPng ? ".png" : ".jpg",
      ukuranAsli,
      ukuranTersimpan: hasil.data.length,
      dikompresi: true,
      lebarAsli,
      lebarTersimpan: hasil.info.width ?? null,
      keterangan: keteranganDari(ukuranAsli, hasil.data.length, true, mimeHasil),
    };
  } catch {
    // File gambar rusak/aneh: simpan asli (validasi magic byte sudah
    // lolos di pemanggil) daripada menggagalkan unggahan.
    return apaAdanya();
  }
}

/** Sesuaikan ekstensi nama file dengan hasil kompresi (PNG→JPG). */
export function sesuaikanNamaGambar(filename: string, ext: string): string {
  if (filename.toLowerCase().endsWith(ext)) return filename;
  const titik = filename.lastIndexOf(".");
  const dasar = titik > 0 ? filename.slice(0, titik) : filename;
  return `${dasar}${ext}`;
}
