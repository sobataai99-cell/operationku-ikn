import { neon } from "@neondatabase/serverless";
import type { SessionUser } from "./auth";
import { isFullAccessRole, hasFullAccess } from "./rbac";
import { formatUkuranFile } from "./format";
import { catatBackupHistory } from "./backup";
import {
  dekripsiToken,
  driveEnvStatus,
  ensureFolderPath,
  rapikanFolder,
  refreshAccessToken,
} from "./backup-drive";

/**
 * Arsip gambar kerja (paket backup/arsip 2026-12-27): gambar kerja
 * PO yang sudah Selesai (pipeline_stage 10) dan lebih tua dari masa
 * simpan (pengaturan arsip_masa_hari: 30/90/180 hari, bawaan 90)
 * dipindah ke Google Drive supaya database Neon tidak membengkak
 * oleh base64. Sesudah terarsip, data_base64 dikosongkan dan
 * arsip_url menjadi tautan gambarnya (detail PO menampilkannya).
 *
 * Keamanan:
 * - Hanya Admin / Konsultan Sistem (isFullAccessRole), dicek di sini.
 * - Arsip hanya jalan bila Drive terhubung; data di Neon TIDAK
 *   dikosongkan sebelum unggah ke Drive berhasil dan url tersimpan.
 * - Hapus permanen wajib alasan; yang dihapus arsip_url + data,
 *   catatannya (siapa/kapan/alasan) tetap tinggal.
 * - Semua kejadian dicatat ke activity_log (belum ada tabel
 *   backup_history; jalur arsip memakai log aktivitas yang ada).
 */

export const ARSIP_MASA_PILIHAN = [30, 90, 180] as const;
export const ARSIP_MASA_DEFAULT = 90;
export const ARSIP_SETTING_KEY = "arsip_masa_hari";
/** pipeline_stage tahap 10 = Selesai (lihat src/lib/pipeline.ts). */
export const PIPELINE_SELESAI = 10;

export class ArsipError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function assertArsipAdmin(user: SessionUser | null | undefined): SessionUser {
  if (!user) throw new ArsipError("Belum login.", 401);
  if (!hasFullAccess(user)) {
    throw new ArsipError(
      "Arsip gambar kerja hanya boleh dikelola Admin / Konsultan Sistem.",
      403,
    );
  }
  return user;
}

function sqlClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new ArsipError("Database belum terhubung.", 503);
  return neon(url);
}

/* ── Sambungan Google Drive (memakai paket backup-drive) ──────────
 * Sambungan yang sama dengan backup Drive: baris drive_connection
 * (refresh token terenkripsi) + env OAuth. Arsip gambar masuk
 * subfolder "Arsip Gambar Kerja/<PO>" di dalam folder backup
 * terhubung. uploadBackupToDrive() khusus teks JSON, jadi unggah
 * biner gambar memakai pola resumable yang sama di sini. */

export type UploadArsipInput = {
  /** Nama file di Drive, mis. "v2-desain-box.jpg". */
  namaFile: string;
  mime: string;
  buffer: Buffer;
  /** Subfolder di dalam folder Drive terhubung, mis. "Arsip Gambar Kerja/PO-2026-001". */
  folderPath: string;
};

type SambunganDrive = { folder: string; refreshTokenEncrypted: string };

async function loadSambunganDrive(): Promise<SambunganDrive | null> {
  if (!driveEnvStatus().siap) return null;
  try {
    const sql = sqlClient();
    const rows = (await sql.query(
      `SELECT folder, refresh_token_encrypted FROM drive_connection WHERE id = 1`,
    )) as { folder: string; refresh_token_encrypted: string }[];
    if (!rows[0]?.refresh_token_encrypted) return null;
    return {
      folder: rapikanFolder(rows[0].folder),
      refreshTokenEncrypted: rows[0].refresh_token_encrypted,
    };
  } catch {
    // Tabel drive_connection belum termigrasi = belum terhubung.
    return null;
  }
}

export async function driveTerhubung(): Promise<boolean> {
  return (await loadSambunganDrive()) !== null;
}

const PESAN_DRIVE_BELUM =
  "Google Drive belum terhubung — hubungkan Drive dulu di Pengaturan → Backup & Pulihkan, baru gambar bisa diarsipkan. Data gambar di database tidak diubah.";

export async function uploadArsipKeDrive(
  input: UploadArsipInput,
): Promise<{ url: string }> {
  const sambungan = await loadSambunganDrive();
  if (!sambungan) throw new ArsipError(PESAN_DRIVE_BELUM, 409);
  const accessToken = await refreshAccessToken(
    dekripsiToken(sambungan.refreshTokenEncrypted),
  );
  const folderId = await ensureFolderPath(
    accessToken,
    `${sambungan.folder}/${input.folderPath}`,
  );
  const mulai = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=${encodeURIComponent("id,name,webViewLink")}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": input.mime,
        "X-Upload-Content-Length": String(input.buffer.length),
      },
      body: JSON.stringify({
        name: input.namaFile,
        mimeType: input.mime,
        parents: [folderId],
      }),
    },
  );
  const sessionUrl = mulai.headers.get("location");
  if (!mulai.ok || !sessionUrl) {
    throw new ArsipError("Unggahan arsip gambar ke Google Drive gagal dimulai — coba lagi.", 502);
  }
  const unggah = await fetch(sessionUrl, {
    method: "PUT",
    headers: { "Content-Type": input.mime },
    body: new Uint8Array(input.buffer),
  });
  const hasil = (await unggah.json().catch(() => ({}))) as {
    id?: string;
    webViewLink?: string;
  };
  if (!unggah.ok || !hasil.id) {
    throw new ArsipError("File arsip gambar gagal terunggah ke Google Drive — coba lagi.", 502);
  }
  return {
    url: hasil.webViewLink || `https://drive.google.com/file/d/${hasil.id}/view`,
  };
}

/* ── Tipe untuk UI backup ───────────────────────────────────────── */

export type StatusGambarArsip = "di-database" | "terarsip" | "terhapus";

export type GambarArsipItem = {
  id: number;
  poId: string;
  customer: string;
  product: string;
  version: number;
  filename: string;
  mime: string;
  ukuranAsli: number;
  ukuranTersimpan: number;
  /** Byte base64 yang masih menempati Neon (0 bila terarsip/terhapus). */
  bytesDiDatabase: number;
  createdAt: string;
  umurHari: number;
  status: StatusGambarArsip;
  arsipUrl: string;
  arsipPada: string | null;
  hapusPada: string | null;
  hapusOleh: string;
  hapusAlasan: string;
};

export type ArsipStatus = {
  masaHari: number;
  masaPilihan: readonly number[];
  driveTerhubung: boolean;
  neon: {
    ukuranDatabaseBytes: number;
    ukuranDatabaseLabel: string;
    gambarBase64Bytes: number;
    gambarBase64Label: string;
    jumlahGambar: number;
    jumlahTerarsip: number;
    jumlahTerhapus: number;
  };
  /** Gambar PO selesai yang sudah lewat masa simpan & masih di Neon. */
  kandidat: GambarArsipItem[];
  terarsip: GambarArsipItem[];
  kandidatBytes: number;
  kandidatLabel: string;
};

type GambarRow = {
  id: number;
  po_id: string;
  customer: string;
  product: string;
  version: number;
  filename: string;
  mime: string;
  size: number;
  ukuran_asli: number;
  ukuran_tersimpan: number;
  bytes_di_db: string | number;
  created_at: string | Date;
  umur_hari: number;
  arsip_url: string;
  arsip_pada: string | Date | null;
  hapus_pada: string | Date | null;
  hapus_oleh: string;
  hapus_alasan: string;
};

const GAMBAR_SELECT = `
  SELECT g.id, g.po_id, p.customer, p.product, g.version, g.filename,
         g.mime, g.size, g.ukuran_asli, g.ukuran_tersimpan,
         octet_length(g.data_base64) AS bytes_di_db,
         g.created_at,
         floor(extract(epoch FROM (now() - g.created_at)) / 86400)::int AS umur_hari,
         g.arsip_url, g.arsip_pada, g.hapus_pada, g.hapus_oleh, g.hapus_alasan
  FROM gambar_kerja g
  JOIN pos p ON p.id = g.po_id`;

function toItem(r: GambarRow): GambarArsipItem {
  const iso = (v: string | Date | null) =>
    v ? new Date(v).toISOString() : null;
  return {
    id: r.id,
    poId: r.po_id,
    customer: r.customer,
    product: r.product,
    version: r.version,
    filename: r.filename,
    mime: r.mime,
    ukuranAsli: r.ukuran_asli || r.size,
    ukuranTersimpan: r.ukuran_tersimpan || r.size,
    bytesDiDatabase: Number(r.bytes_di_db) || 0,
    createdAt: iso(r.created_at) ?? "",
    umurHari: r.umur_hari,
    status: r.hapus_pada ? "terhapus" : r.arsip_url ? "terarsip" : "di-database",
    arsipUrl: r.arsip_url,
    arsipPada: iso(r.arsip_pada),
    hapusPada: iso(r.hapus_pada),
    hapusOleh: r.hapus_oleh,
    hapusAlasan: r.hapus_alasan,
  };
}

async function catatLog(
  user: SessionUser,
  poId: string,
  action: string,
  note = "",
): Promise<void> {
  const sql = sqlClient();
  await sql.query(
    `INSERT INTO activity_log (po_id, actor, action, note) VALUES ($1, $2, $3, $4)`,
    [poId, `${user.name} (${user.role})`, action, note],
  );
}

/* ── Masa simpan ────────────────────────────────────────────────── */

export async function loadMasaSimpanHari(): Promise<number> {
  const sql = sqlClient();
  const rows = (await sql.query(
    `SELECT value FROM settings WHERE key = $1`,
    [ARSIP_SETTING_KEY],
  )) as { value: string }[];
  const nilai = Number(rows[0]?.value);
  return (ARSIP_MASA_PILIHAN as readonly number[]).includes(nilai)
    ? nilai
    : ARSIP_MASA_DEFAULT;
}

export async function setMasaSimpanHari(
  user: SessionUser | null | undefined,
  hari: number,
): Promise<{ masaHari: number; message: string }> {
  const admin = assertArsipAdmin(user);
  if (!(ARSIP_MASA_PILIHAN as readonly number[]).includes(hari)) {
    throw new ArsipError(
      `Masa simpan harus salah satu dari ${ARSIP_MASA_PILIHAN.join("/") } hari.`,
    );
  }
  const sql = sqlClient();
  await sql.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [ARSIP_SETTING_KEY, String(hari)],
  );
  await catatLog(admin, "", `Masa simpan gambar kerja diubah jadi ${hari} hari`);
  return {
    masaHari: hari,
    message: `Masa simpan gambar kerja PO selesai: ${hari} hari. Gambar yang lebih tua dari itu masuk daftar siap arsip.`,
  };
}

/* ── Status + daftar kandidat ───────────────────────────────────── */

export async function loadArsipStatus(
  user: SessionUser | null | undefined,
): Promise<ArsipStatus> {
  assertArsipAdmin(user);
  const sql = sqlClient();
  const masaHari = await loadMasaSimpanHari();
  const [ukuranRows, kandidatRows, terarsipRows, terhubung] = await Promise.all([
    sql.query(
      `SELECT pg_database_size(current_database()) AS db_bytes,
              (SELECT coalesce(sum(octet_length(data_base64)), 0) FROM gambar_kerja) AS gambar_bytes,
              (SELECT count(*)::int FROM gambar_kerja) AS jumlah,
              (SELECT count(*)::int FROM gambar_kerja WHERE arsip_url <> '' AND hapus_pada IS NULL) AS terarsip,
              (SELECT count(*)::int FROM gambar_kerja WHERE hapus_pada IS NOT NULL) AS terhapus`,
    ) as unknown as Promise<
      {
        db_bytes: string | number;
        gambar_bytes: string | number;
        jumlah: number;
        terarsip: number;
        terhapus: number;
      }[]
    >,
    sql.query(
      `${GAMBAR_SELECT}
       WHERE p.pipeline_stage >= $1
         AND g.created_at < now() - make_interval(days => $2)
         AND g.data_base64 <> ''
         AND g.arsip_url = ''
         AND g.hapus_pada IS NULL
       ORDER BY g.created_at ASC`,
      [PIPELINE_SELESAI, masaHari],
    ) as unknown as Promise<GambarRow[]>,
    sql.query(
      `${GAMBAR_SELECT}
       WHERE g.arsip_url <> '' OR g.hapus_pada IS NOT NULL
       ORDER BY coalesce(g.hapus_pada, g.arsip_pada) DESC NULLS LAST
       LIMIT 50`,
    ) as unknown as Promise<GambarRow[]>,
    driveTerhubung(),
  ]);
  const u = ukuranRows[0];
  const kandidat = kandidatRows.map(toItem);
  const kandidatBytes = kandidat.reduce((s, k) => s + k.bytesDiDatabase, 0);
  const gambarBase64Bytes = Number(u?.gambar_bytes) || 0;
  const ukuranDatabaseBytes = Number(u?.db_bytes) || 0;
  return {
    masaHari,
    masaPilihan: ARSIP_MASA_PILIHAN,
    driveTerhubung: terhubung,
    neon: {
      ukuranDatabaseBytes,
      ukuranDatabaseLabel: formatUkuranFile(ukuranDatabaseBytes),
      gambarBase64Bytes,
      gambarBase64Label: formatUkuranFile(gambarBase64Bytes),
      jumlahGambar: u?.jumlah ?? 0,
      jumlahTerarsip: u?.terarsip ?? 0,
      jumlahTerhapus: u?.terhapus ?? 0,
    },
    kandidat,
    terarsip: terarsipRows.map(toItem),
    kandidatBytes,
    kandidatLabel: formatUkuranFile(kandidatBytes),
  };
}

/* ── Arsipkan ke Drive ──────────────────────────────────────────── */

export type HasilArsip = {
  diarsipkan: number;
  gagal: { id: number; poId: string; error: string }[];
  dibebaskanBytes: number;
  message: string;
};

/**
 * Arsipkan gambar kandidat (semua bila ids kosong) ke Drive.
 * Urutan aman per gambar: unggah dulu → simpan arsip_url +
 * kosongkan data_base64 → catat log. Gagal unggah = baris utuh.
 */
export async function arsipkanGambar(
  user: SessionUser | null | undefined,
  ids?: number[],
): Promise<HasilArsip> {
  const admin = assertArsipAdmin(user);
  if (!(await driveTerhubung())) throw new ArsipError(PESAN_DRIVE_BELUM, 409);
  const sql = sqlClient();
  const masaHari = await loadMasaSimpanHari();
  const pilih = (ids ?? []).filter((n) => Number.isInteger(n) && n > 0);
  const rows = (await sql.query(
    `${GAMBAR_SELECT.replace("SELECT g.id", "SELECT g.id, g.data_base64")}
     WHERE p.pipeline_stage >= $1
       AND g.created_at < now() - make_interval(days => $2)
       AND g.data_base64 <> ''
       AND g.arsip_url = ''
       AND g.hapus_pada IS NULL
       ${pilih.length ? "AND g.id = ANY($3::int[])" : ""}
     ORDER BY g.created_at ASC`,
    pilih.length ? [PIPELINE_SELESAI, masaHari, pilih] : [PIPELINE_SELESAI, masaHari],
  )) as (GambarRow & { data_base64: string })[];

  if (rows.length === 0) {
    return {
      diarsipkan: 0,
      gagal: [],
      dibebaskanBytes: 0,
      message: `Tidak ada gambar PO selesai yang lebih tua dari ${masaHari} hari untuk diarsipkan.`,
    };
  }

  let diarsipkan = 0;
  let dibebaskanBytes = 0;
  const gagal: HasilArsip["gagal"] = [];
  for (const r of rows) {
    try {
      const buffer = Buffer.from(r.data_base64, "base64");
      const namaAman = (r.filename || `gambar-kerja-v${r.version}`).replace(
        /[\\/:*?"<>|]/g,
        "-",
      );
      const { url } = await uploadArsipKeDrive({
        namaFile: `v${r.version}-${namaAman}`,
        mime: r.mime || "application/octet-stream",
        buffer,
        folderPath: `Arsip Gambar Kerja/${r.po_id}`,
      });
      if (!url) throw new ArsipError("Drive tidak mengembalikan tautan arsip.", 502);
      await sql.query(
        `UPDATE gambar_kerja
         SET arsip_url = $1, arsip_pada = now(), data_base64 = ''
         WHERE id = $2 AND data_base64 <> '' AND hapus_pada IS NULL`,
        [url, r.id],
      );
      diarsipkan += 1;
      dibebaskanBytes += Number(r.bytes_di_db) || 0;
      await catatLog(
        admin,
        r.po_id,
        `Gambar kerja v${r.version} (${r.filename}) diarsipkan ke Google Drive`,
        `Masa simpan ${masaHari} hari terlampaui; ${formatUkuranFile(Number(r.bytes_di_db) || 0)} dibebaskan dari database. Tautan: ${url}`,
      );
    } catch (err) {
      gagal.push({
        id: r.id,
        poId: r.po_id,
        error: err instanceof Error ? err.message : "Arsip gagal.",
      });
    }
  }
  const message =
    `${diarsipkan} gambar kerja diarsipkan ke Google Drive — ${formatUkuranFile(dibebaskanBytes)} dibebaskan dari database.` +
    (gagal.length ? ` ${gagal.length} gambar gagal dan tetap utuh di database.` : "");
  // Riwayat backup jalur Drive (best-effort) + activity_log per gambar
  // di atas; belum ada jalur khusus "arsip" di backup_history.
  await catatBackupHistory({
    oleh: admin.name,
    jalur: "drive",
    hasil: gagal.length && diarsipkan === 0 ? "gagal" : "berhasil",
    namaFile: `Arsip gambar kerja (${diarsipkan} gambar)`,
    jumlahBaris: diarsipkan,
    tujuan: "Google Drive — Arsip Gambar Kerja",
    pesan: message,
  });
  return { diarsipkan, gagal, dibebaskanBytes, message };
}

/* ── Hapus permanen ─────────────────────────────────────────────── */

export async function hapusGambarPermanen(
  user: SessionUser | null | undefined,
  id: number,
  alasan: string,
): Promise<{ message: string }> {
  const admin = assertArsipAdmin(user);
  const alasanBersih = (alasan ?? "").trim();
  if (!alasanBersih) {
    throw new ArsipError("Alasan hapus permanen wajib diisi.");
  }
  if (!Number.isInteger(id) || id <= 0) {
    throw new ArsipError("Gambar yang akan dihapus tidak terbaca.");
  }
  const sql = sqlClient();
  const rows = (await sql.query(`${GAMBAR_SELECT} WHERE g.id = $1`, [
    id,
  ])) as GambarRow[];
  const r = rows[0];
  if (!r) throw new ArsipError("Gambar kerja tidak ditemukan.", 404);
  if (r.hapus_pada) {
    throw new ArsipError(
      `Gambar ini sudah dihapus permanen oleh ${r.hapus_oleh || "-"}: ${r.hapus_alasan}`,
      409,
    );
  }
  await sql.query(
    `UPDATE gambar_kerja
     SET data_base64 = '', arsip_url = '',
         hapus_pada = now(), hapus_oleh = $1, hapus_alasan = $2
     WHERE id = $3 AND hapus_pada IS NULL`,
    [admin.name, alasanBersih, id],
  );
  await catatLog(
    admin,
    r.po_id,
    `Gambar kerja v${r.version} (${r.filename}) dihapus permanen`,
    `Alasan: ${alasanBersih}${r.arsip_url ? ` Tautan arsip yang dilepas: ${r.arsip_url}` : ""}`,
  );
  return {
    message: `Gambar kerja v${r.version} PO ${r.po_id} dihapus permanen. Catatan penghapusan tetap tersimpan.`,
  };
}
