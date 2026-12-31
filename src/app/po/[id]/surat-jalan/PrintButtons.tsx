"use client";

import { btnGhost, btnPrimary } from "@/components/ui";

/**
 * Tombol Cetak + Jadikan PDF surat jalan (perintah Amir 2026-12-31).
 * Jadikan PDF membuka dialog cetak browser (tujuan "Simpan sebagai
 * PDF") dengan judul dokumen diatur jadi nama file
 * Surat-Jalan-<nomor>, lalu judul dikembalikan sesudah dialog selesai.
 * CSS print di halaman memastikan yang tercetak/termasuk PDF hanya
 * lembar surat jalan; tombol-tombol ini tidak ikut.
 */
export default function PrintButtons({ nomor }: { nomor: string }) {
  function jadikanPdf() {
    const lama = document.title;
    document.title = `Surat-Jalan-${nomor}`.replace(/[\\/:*?"<>|]/g, "-");
    const pulih = () => {
      document.title = lama;
      window.removeEventListener("afterprint", pulih);
    };
    window.addEventListener("afterprint", pulih);
    window.print();
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => window.print()} className={btnGhost}>
        Cetak
      </button>
      <button type="button" onClick={jadikanPdf} className={btnPrimary}>
        Jadikan PDF
      </button>
    </span>
  );
}
