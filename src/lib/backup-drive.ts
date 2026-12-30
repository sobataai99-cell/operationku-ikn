import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import type { SessionUser } from "./auth";
import {
  assertBackupAdmin,
  BackupError,
  catatBackupHistory,
  createBackup,
  formatWib,
  tulisMarkerBackupTerakhir,
  type BackupJalur,
  type BackupMarker,
} from "./backup";

/**
 * Backup ke Google Drive + jadwal otomatis (Amir 2026-12-27).
 *
 * Cara kerja:
 * - Admin/Konsultan Sistem menghubungkan akun Google perusahaan lewat
 *   OAuth (scope drive.file: aplikasi hanya bisa melihat/mengubah file
 *   & folder yang dibuat aplikasi ini sendiri — bukan seluruh Drive).
 * - Refresh token Google disimpan terenkripsi AES-256-GCM di tabel
 *   drive_connection (satu baris id=1). Kunci dari env
 *   BACKUP_ENCRYPTION_KEY — WAJIB ada, tidak diturunkan dari
 *   DATABASE_URL. Token tidak pernah dikirim ke client dan tabel
 *   drive_connection/backup_history TIDAK ikut file backup, jadi
 *   pulihkan tidak menghapus sambungan Drive/riwayat.
 * - Backup manual (tombol) dan otomatis (cron tiap jam, jalan hanya
 *   bila jam/hari WIB cocok jadwal) memakai createBackup() yang sama
 *   dengan unduh PC; file .json diunggah resumable ke folder Drive
 *   bertingkat (dibuat aplikasi bila belum ada).
 * - Setiap percobaan dicatat ke backup_history (berhasil/gagal);
 *   penanda settings backup_terakhir hanya menunjuk yang berhasil.
 *
 * Env yang dibutuhkan di server (Vercel Environment Variables):
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  (OAuth client Google Cloud)
 *   BACKUP_ENCRYPTION_KEY                   (acak panjang, mis. openssl rand -base64 32)
 *   CRON_SECRET                             (khusus backup otomatis terjadwal)
 * Tanpa env itu fungsi Drive melempar BackupError berbahasa awam —
 * aplikasi tidak crash, backup PC tetap jalan.
 */

export { loadBackupHistory, loadBackupTerakhir } from "./backup";
export type { BackupHistoryRow, BackupJalur, BackupMarker } from "./backup";

export const DRIVE_DEFAULT_FOLDER = "OperationKu/Backup";
export const DRIVE_OAUTH_COOKIE = "operationku-drive-oauth";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const DRIVE_SCOPES = "openid email https://www.googleapis.com/auth/drive.file";

export type JadwalMode = "mati" | "harian" | "mingguan";

export type DriveConnectionInfo = {
  email: string;
  folder: string;
  folderId: string;
  jadwalMode: JadwalMode;
  /** 0 = Minggu, 1 = Senin, ..., 6 = Sabtu (jadwal mingguan). */
  jadwalHari: number;
  /** Jam WIB 0-23. */
  jadwalJam: number;
  terhubungPada: string | null;
  terhubungPadaWib: string | null;
  oleh: string;
};

type DriveConnectionRow = DriveConnectionInfo & { refreshTokenEncrypted: string };

function sqlClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new BackupError("Database belum terhubung — backup belum bisa dibuat.", 503);
  return neon(url);
}

/* ── Env ─────────────────────────────────────────────────────────────── */

const ENV_DRIVE = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "BACKUP_ENCRYPTION_KEY"] as const;

/** Status env Drive untuk UI (nama saja, tidak pernah nilainya). */
export function driveEnvStatus(): { siap: boolean; kurang: string[]; cronSiap: boolean } {
  const kurang = ENV_DRIVE.filter((nama) => !process.env[nama]?.trim());
  return { siap: kurang.length === 0, kurang: [...kurang], cronSiap: Boolean(process.env.CRON_SECRET?.trim()) };
}

function requireDriveEnv(): { clientId: string; clientSecret: string } {
  const { siap, kurang } = driveEnvStatus();
  if (!siap) {
    throw new BackupError(
      `Backup Google Drive belum diaktifkan di server: pengaturan ${kurang.join(", ")} belum diisi. ` +
        "Minta Konsultan Sistem mengisinya di Vercel Environment Variables, lalu coba lagi. " +
        "Backup unduh ke PC tetap bisa dipakai.",
      503,
    );
  }
  return {
    clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
  };
}

/* ── Enkripsi refresh token (AES-256-GCM) ────────────────────────────── */

function encryptionKey(): Buffer {
  const raw = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new BackupError(
      "Backup Google Drive belum diaktifkan di server: pengaturan BACKUP_ENCRYPTION_KEY belum diisi. " +
        "Minta Konsultan Sistem mengisinya di Vercel Environment Variables, lalu coba lagi.",
      503,
    );
  }
  // Terima kunci 32 byte base64/hex apa adanya; string acak panjang
  // lain diturunkan jadi 32 byte lewat SHA-256. Kunci TIDAK pernah
  // diturunkan dari DATABASE_URL.
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) return b64;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  return createHash("sha256").update(raw, "utf8").digest();
}

/** Enkripsi token untuk disimpan: format "v1:<iv>:<tag>:<isi>" (base64). */
export function enkripsiToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const isi = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), isi.toString("base64")].join(":");
}

export function dekripsiToken(stored: string): string {
  const bagian = stored.split(":");
  if (bagian.length !== 4 || bagian[0] !== "v1") {
    throw new BackupError(
      "Sambungan Google Drive rusak (token tidak terbaca) — putuskan sambungan lalu hubungkan lagi.",
      503,
    );
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(bagian[1], "base64"));
    decipher.setAuthTag(Buffer.from(bagian[2], "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(bagian[3], "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch (err) {
    if (err instanceof BackupError) throw err;
    throw new BackupError(
      "Sambungan Google Drive tidak bisa dibuka (kunci enkripsi berubah?) — putuskan sambungan lalu hubungkan lagi.",
      503,
    );
  }
}

/* ── OAuth Google ────────────────────────────────────────────────────── */

export function driveRedirectUri(origin: string): string {
  return `${origin.replace(/\/$/, "")}/pengaturan/backup/drive/callback`;
}

/** URL halaman izin Google (offline + consent supaya refresh token keluar). */
export function buildAuthUrl(state: string, redirectUri: string, email?: string): string {
  const { clientId } = requireDriveEnv();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: DRIVE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    state,
    // Email tujuan yang diisi pengguna diarahkan ke akun itu di Google.
    ...(email?.trim() ? { login_hint: email.trim().toLowerCase() } : {}),
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function googleFetch(url: string, init: RequestInit, konteks: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new BackupError(`Tidak bisa menghubungi Google (${konteks}) — cek koneksi server lalu coba lagi.`, 502);
  }
  return res;
}

async function bacaJsonGoogle(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Tukar kode izin Google jadi refresh token + email akun. */
export async function exchangeCode(
  code: string,
  redirectUri: string,
): Promise<{ refreshToken: string; accessToken: string; email: string }> {
  const { clientId, clientSecret } = requireDriveEnv();
  const res = await googleFetch(
    GOOGLE_TOKEN_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    },
    "tukar kode izin",
  );
  const data = await bacaJsonGoogle(res);
  if (!res.ok || typeof data.access_token !== "string") {
    throw new BackupError(
      "Google menolak kode izin sambungan Drive — coba hubungkan lagi dari halaman Backup.",
      502,
    );
  }
  if (typeof data.refresh_token !== "string" || !data.refresh_token) {
    throw new BackupError(
      "Google tidak memberi izin jangka panjang untuk Drive — putuskan sambungan (bila ada) lalu hubungkan lagi dan setujui semua izin.",
      502,
    );
  }
  const accessToken = data.access_token;
  const infoRes = await googleFetch(
    GOOGLE_USERINFO_URL,
    { headers: { Authorization: `Bearer ${accessToken}` } },
    "baca email akun",
  );
  const info = await bacaJsonGoogle(infoRes);
  const email = typeof info.email === "string" ? info.email : "";
  if (!email) {
    throw new BackupError("Email akun Google tidak terbaca — coba hubungkan lagi dari halaman Backup.", 502);
  }
  return { refreshToken: data.refresh_token, accessToken, email };
}

/** Access token baru dari refresh token tersimpan. */
export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const { clientId, clientSecret } = requireDriveEnv();
  const res = await googleFetch(
    GOOGLE_TOKEN_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
      }),
    },
    "perbarui izin Drive",
  );
  const data = await bacaJsonGoogle(res);
  if (!res.ok || typeof data.access_token !== "string") {
    throw new BackupError(
      "Izin Google Drive sudah tidak berlaku (mungkin dicabut di akun Google) — hubungkan lagi dari halaman Backup.",
      502,
    );
  }
  return data.access_token;
}

/* ── Folder + unggah file Drive ──────────────────────────────────────── */

/** Rapikan jalur folder dari pengguna: "OperationKu/Backup IKN". */
export function rapikanFolder(folder: string | null | undefined): string {
  const bersih = (folder ?? "")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .join("/")
    .slice(0, 200);
  return bersih || DRIVE_DEFAULT_FOLDER;
}

function escapeDriveQuery(nama: string): string {
  return nama.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/**
 * Cari/buat folder bertingkat milik aplikasi (scope drive.file hanya
 * melihat folder buatan aplikasi ini). Mengembalikan id folder daun.
 */
export async function ensureFolderPath(accessToken: string, folderPath: string): Promise<string> {
  const bagian = rapikanFolder(folderPath).split("/");
  let parentId = "root";
  for (const nama of bagian) {
    const q =
      `name = '${escapeDriveQuery(nama)}' and mimeType = 'application/vnd.google-apps.folder' ` +
      `and '${parentId}' in parents and trashed = false`;
    const cari = await googleFetch(
      `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent("files(id,name)")}&pageSize=1`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      "cari folder Drive",
    );
    const hasilCari = await bacaJsonGoogle(cari);
    const files = Array.isArray(hasilCari.files) ? (hasilCari.files as { id?: string }[]) : [];
    if (cari.ok && files[0]?.id) {
      parentId = files[0].id;
      continue;
    }
    const buat = await googleFetch(
      `${DRIVE_API}/files?fields=id`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: nama,
          mimeType: "application/vnd.google-apps.folder",
          parents: [parentId],
        }),
      },
      "buat folder Drive",
    );
    const hasilBuat = await bacaJsonGoogle(buat);
    if (!buat.ok || typeof hasilBuat.id !== "string") {
      throw new BackupError(`Folder Google Drive "${nama}" gagal dibuat — coba lagi.`, 502);
    }
    parentId = hasilBuat.id;
  }
  return parentId;
}

/** Unggah file backup .json (resumable, aman untuk file besar). */
export async function uploadBackupToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  text: string,
): Promise<{ id: string; name: string; webViewLink: string }> {
  const mulai = await googleFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=${encodeURIComponent("id,name,webViewLink")}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "application/json",
        "X-Upload-Content-Length": String(Buffer.byteLength(text, "utf8")),
      },
      body: JSON.stringify({ name: fileName, mimeType: "application/json", parents: [folderId] }),
    },
    "mulai unggah backup",
  );
  const sessionUrl = mulai.headers.get("location");
  if (!mulai.ok || !sessionUrl) {
    throw new BackupError("Unggahan backup ke Google Drive gagal dimulai — coba lagi.", 502);
  }
  const unggah = await googleFetch(
    sessionUrl,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: text,
    },
    "unggah file backup",
  );
  const hasil = await bacaJsonGoogle(unggah);
  if (!unggah.ok || typeof hasil.id !== "string") {
    throw new BackupError("File backup gagal terunggah ke Google Drive — coba lagi.", 502);
  }
  return {
    id: hasil.id,
    name: typeof hasil.name === "string" ? hasil.name : fileName,
    webViewLink: typeof hasil.webViewLink === "string" ? hasil.webViewLink : "",
  };
}

/* ── Sambungan tersimpan ─────────────────────────────────────────────── */

async function loadDriveConnectionRow(): Promise<DriveConnectionRow | null> {
  const sql = sqlClient();
  const rows = (await sql.query(
    `SELECT email, folder, folder_id, refresh_token_encrypted, jadwal_mode,
            jadwal_hari, jadwal_jam, terhubung_pada, oleh
     FROM drive_connection WHERE id = 1`,
  )) as {
    email: string;
    folder: string;
    folder_id: string;
    refresh_token_encrypted: string;
    jadwal_mode: JadwalMode;
    jadwal_hari: number;
    jadwal_jam: number;
    terhubung_pada: string | null;
    oleh: string;
  }[];
  if (rows.length === 0 || !rows[0].refresh_token_encrypted) return null;
  const r = rows[0];
  const terhubung = r.terhubung_pada ? new Date(r.terhubung_pada) : null;
  return {
    email: r.email,
    folder: r.folder,
    folderId: r.folder_id,
    jadwalMode: r.jadwal_mode,
    jadwalHari: r.jadwal_hari,
    jadwalJam: r.jadwal_jam,
    terhubungPada: terhubung ? terhubung.toISOString() : null,
    terhubungPadaWib: terhubung ? formatWib(terhubung) : null,
    oleh: r.oleh,
    refreshTokenEncrypted: r.refresh_token_encrypted,
  };
}

/** Info sambungan Drive untuk UI — TANPA token, plus status env. */
export async function loadDriveConnection(
  user: SessionUser | null | undefined,
): Promise<(DriveConnectionInfo & { envSiap: boolean; envKurang: string[]; cronSiap: boolean }) | null> {
  assertBackupAdmin(user);
  const env = driveEnvStatus();
  const row = await loadDriveConnectionRow();
  if (!row) return null;
  const { refreshTokenEncrypted: _token, ...info } = row;
  void _token;
  return { ...info, envSiap: env.siap, envKurang: env.kurang, cronSiap: env.cronSiap };
}

/** Simpan sambungan sesudah OAuth berhasil (jadwal lama dipertahankan). */
export async function saveDriveConnection(input: {
  email: string;
  folder: string;
  folderId: string;
  refreshToken: string;
  oleh: string;
}): Promise<void> {
  const sql = sqlClient();
  await sql.query(
    `INSERT INTO drive_connection
       (id, email, folder, folder_id, refresh_token_encrypted, terhubung_pada, oleh)
     VALUES (1, $1, $2, $3, $4, now(), $5)
     ON CONFLICT (id) DO UPDATE SET
       email = EXCLUDED.email,
       folder = EXCLUDED.folder,
       folder_id = EXCLUDED.folder_id,
       refresh_token_encrypted = EXCLUDED.refresh_token_encrypted,
       terhubung_pada = now(),
       oleh = EXCLUDED.oleh`,
    [input.email, rapikanFolder(input.folder), input.folderId, enkripsiToken(input.refreshToken), input.oleh],
  );
}

/** Putuskan sambungan: cabut izin di Google (best-effort) + hapus baris. */
export async function disconnectDrive(user: SessionUser | null | undefined): Promise<void> {
  assertBackupAdmin(user);
  const row = await loadDriveConnectionRow();
  if (row) {
    try {
      const token = dekripsiToken(row.refreshTokenEncrypted);
      await fetch(GOOGLE_REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      });
    } catch {
      /* pencabutan di Google best-effort; baris lokal tetap dihapus */
    }
  }
  const sql = sqlClient();
  await sql.query(`DELETE FROM drive_connection WHERE id = 1`);
}

/** Simpan jadwal backup otomatis (mode mati/harian/mingguan, jam WIB). */
export async function saveJadwalBackup(
  user: SessionUser | null | undefined,
  jadwal: { mode: JadwalMode; hari: number; jam: number },
): Promise<DriveConnectionInfo> {
  assertBackupAdmin(user);
  if (!["mati", "harian", "mingguan"].includes(jadwal.mode)) {
    throw new BackupError("Pilihan jadwal tidak dikenal — pilih Mati, Harian, atau Mingguan.");
  }
  if (!Number.isInteger(jadwal.jam) || jadwal.jam < 0 || jadwal.jam > 23) {
    throw new BackupError("Jam jadwal harus antara 00 sampai 23 (WIB).");
  }
  if (!Number.isInteger(jadwal.hari) || jadwal.hari < 0 || jadwal.hari > 6) {
    throw new BackupError("Hari jadwal tidak dikenal — pilih hari dalam seminggu.");
  }
  const row = await loadDriveConnectionRow();
  if (!row) {
    throw new BackupError("Google Drive belum terhubung — hubungkan dulu sebelum mengatur jadwal otomatis.");
  }
  const sql = sqlClient();
  await sql.query(
    `UPDATE drive_connection SET jadwal_mode = $1, jadwal_hari = $2, jadwal_jam = $3 WHERE id = 1`,
    [jadwal.mode, jadwal.hari, jadwal.jam],
  );
  const { refreshTokenEncrypted: _token, ...info } = row;
  void _token;
  return { ...info, jadwalMode: jadwal.mode, jadwalHari: jadwal.hari, jadwalJam: jadwal.jam };
}

/* ── Jalankan backup ke Drive ────────────────────────────────────────── */

export type BackupKeDriveResult = {
  fileName: string;
  jumlahBaris: number;
  dibuatPadaWib: string;
  email: string;
  folder: string;
  driveFileId: string;
  webViewLink: string;
};

async function markerLama(): Promise<BackupMarker | null> {
  try {
    const sql = sqlClient();
    const rows = (await sql.query(
      `SELECT value FROM settings WHERE key = 'backup_terakhir'`,
    )) as { value: string }[];
    if (rows.length === 0) return null;
    return JSON.parse(rows[0].value) as BackupMarker;
  } catch {
    return null;
  }
}

/**
 * Buat backup lalu unggah ke Google Drive. jalur "drive" = tombol
 * manual (wajib Admin), "otomatis" = cron terjadwal (user null,
 * pemanggil wajib sudah memeriksa CRON_SECRET). Berhasil/gagal
 * tercatat di backup_history; penanda backup_terakhir hanya
 * berpindah bila unggahan benar-benar berhasil.
 */
export async function backupKeDrive(
  user: SessionUser | null | undefined,
  jalur: Extract<BackupJalur, "drive" | "otomatis">,
): Promise<BackupKeDriveResult> {
  const actor = jalur === "drive" ? assertBackupAdmin(user) : null;
  const oleh = actor ? `${actor.name} (${actor.role})` : "Otomatis (jadwal)";
  let tujuan = "Google Drive";
  let namaFile = "";
  let jumlahBaris = 0;
  try {
    requireDriveEnv();
    const row = await loadDriveConnectionRow();
    if (!row) {
      throw new BackupError(
        "Google Drive belum terhubung — hubungkan akun Google perusahaan dulu di halaman Backup.",
        409,
      );
    }
    tujuan = `Google Drive ${row.email} / ${row.folder}`;
    const accessToken = await refreshAccessToken(dekripsiToken(row.refreshTokenEncrypted));
    const folderId = await ensureFolderPath(accessToken, row.folder);
    if (folderId !== row.folderId) {
      const sql = sqlClient();
      await sql.query(`UPDATE drive_connection SET folder_id = $1 WHERE id = 1`, [folderId]);
    }

    const sebelum = await markerLama();
    const backup = await createBackup(actor, {
      jalur,
      tujuan,
      olehLabel: oleh,
      lewatSistem: jalur === "otomatis",
    });
    namaFile = backup.fileName;
    jumlahBaris = backup.jumlahBaris;

    let unggahan: Awaited<ReturnType<typeof uploadBackupToDrive>>;
    try {
      unggahan = await uploadBackupToDrive(accessToken, folderId, backup.fileName, backup.text);
    } catch (err) {
      // File tidak sampai Drive: penanda kembali ke backup berhasil
      // sebelumnya, riwayat tetap mencatat kegagalan ini.
      await tulisMarkerBackupTerakhir(sebelum).catch(() => undefined);
      throw err;
    }

    await catatBackupHistory({
      oleh,
      jalur,
      hasil: "berhasil",
      namaFile: backup.fileName,
      jumlahBaris: backup.jumlahBaris,
      tujuan,
      pesan: `Terunggah ke Google Drive folder ${row.folder}.`,
    });
    return {
      fileName: backup.fileName,
      jumlahBaris: backup.jumlahBaris,
      dibuatPadaWib: backup.dibuatPadaWib,
      email: row.email,
      folder: row.folder,
      driveFileId: unggahan.id,
      webViewLink: unggahan.webViewLink,
    };
  } catch (err) {
    const pesan = err instanceof Error ? err.message : "Backup ke Google Drive gagal.";
    await catatBackupHistory({ oleh, jalur, hasil: "gagal", namaFile, jumlahBaris, tujuan, pesan });
    if (err instanceof BackupError) throw err;
    throw new BackupError(pesan, 500);
  }
}

/* ── Jadwal otomatis (cron tiap jam, cocokkan WIB) ───────────────────── */

/** Bagian tanggal/jam WIB dari satu waktu (hari 0=Minggu..6=Sabtu). */
export function bagianWib(now: Date): { hari: number; jam: number } {
  const bagian: Record<string, string> = {};
  new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    hour: "2-digit",
    hour12: false,
  })
    .formatToParts(now)
    .forEach((x) => {
      bagian[x.type] = x.value;
    });
  const hariMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { hari: hariMap[bagian.weekday] ?? 0, jam: Number(bagian.hour) % 24 };
}

export function jadwalCocok(
  jadwal: { jadwalMode: JadwalMode; jadwalHari: number; jadwalJam: number },
  now: Date = new Date(),
): boolean {
  if (jadwal.jadwalMode === "mati") return false;
  const { hari } = bagianWib(now);
  // Paket Vercel Hobby hanya mengizinkan cron sekali sehari (00.00 WIB),
  // jadi jam pilihan tidak lagi menyaring; hari tetap menyaring mingguan.
  return jadwal.jadwalMode === "harian" || hari === jadwal.jadwalHari;
}

/** Cek header rahasia cron (Vercel mengirim Authorization: Bearer …). */
export function cronSecretCocok(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  const dariHeader = request.headers.get("x-cron-secret") ?? "";
  const kandidat = auth.startsWith("Bearer ") ? auth.slice(7) : dariHeader;
  const a = Buffer.from(kandidat);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Dipanggil route cron tiap jam: jalankan backup otomatis hanya bila
 * Drive terhubung, jadwal aktif, jam/hari WIB cocok, dan belum ada
 * backup otomatis dalam 50 menit terakhir (anti dobel bila cron
 * terpicu dua kali).
 */
export async function runScheduledBackupIfDue(
  now: Date = new Date(),
): Promise<{ dijalankan: boolean; alasan: string; hasil?: BackupKeDriveResult }> {
  const row = await loadDriveConnectionRow();
  if (!row) return { dijalankan: false, alasan: "Google Drive belum terhubung." };
  if (row.jadwalMode === "mati") return { dijalankan: false, alasan: "Jadwal backup otomatis mati." };
  if (!jadwalCocok(row, now)) {
    const { jam } = bagianWib(now);
    return {
      dijalankan: false,
      alasan: `Belum waktunya (sekarang ${String(jam).padStart(2, "0")}.00 WIB, jadwal ${String(row.jadwalJam).padStart(2, "0")}.00 WIB ${row.jadwalMode}).`,
    };
  }
  const sql = sqlClient();
  const baru = (await sql.query(
    `SELECT 1 FROM backup_history
     WHERE jalur = 'otomatis' AND dibuat_pada > now() - interval '50 minutes'
     LIMIT 1`,
  )) as unknown[];
  if (baru.length > 0) {
    return { dijalankan: false, alasan: "Backup otomatis jam ini sudah jalan." };
  }
  const hasil = await backupKeDrive(null, "otomatis");
  return { dijalankan: true, alasan: "Backup otomatis terjadwal dijalankan.", hasil };
}
