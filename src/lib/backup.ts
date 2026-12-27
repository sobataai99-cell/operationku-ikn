import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { hashPassword, type SessionUser } from "./auth";
import { isFullAccessRole, hasFullAccess } from "./rbac";

/**
 * Backup & Pulihkan (Amir 2026-12-26, pratinjau pengaturan-backup):
 * satu file .json berisi data master + data bergerak, lengkap dengan
 * keterangan perusahaan, tanggal/jam WIB, jumlah baris tiap bagian, dan
 * tanda integritas SHA-256 atas isi data.
 *
 * Keamanan:
 * - Hanya Admin / Konsultan Sistem (isFullAccessRole) — dicek di fungsi
 *   server ini, bukan hanya disembunyikan di tampilan.
 * - Kata sandi pengguna TIDAK ikut (password_hash dibuang); tabel
 *   sessions juga tidak ikut.
 * - Pulihkan memvalidasi format, perusahaan, jumlah baris, dan tanda
 *   integritas dulu; file rusak/diubah/bukan backup ditolak tanpa
 *   menimpa apa pun. Penimpaan berjalan dalam satu transaksi.
 * - Pengguna yang username-nya sudah ada mempertahankan kata sandinya;
 *   pengguna baru dari backup diberi kata sandi acak tidak diketahui
 *   (Admin mengatur ulang lewat Pengaturan → Pengguna).
 * - Sesi pengguna lain dibersihkan; sesi pelaku dipertahankan bila
 *   username-nya ada di file backup.
 */

export const BACKUP_FORMAT_VERSI = 1;
/** Batas ukuran file pulihkan yang wajar (gambar kerja base64 tetap jalan). */
export const BACKUP_MAX_BYTES = 100 * 1024 * 1024;

export class BackupError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type BackupSection = {
  table: string;
  label: string;
  isi: string;
  group: "master" | "bergerak";
};

/** Urutan tampil di halaman (data master dulu, lalu data bergerak). */
export const BACKUP_SECTIONS: BackupSection[] = [
  { table: "companies", label: "Perusahaan", isi: "identitas perusahaan pemilik data", group: "master" },
  { table: "vendors", label: "Data master — Vendor", isi: "nama vendor, alamat, PIC", group: "master" },
  {
    table: "processes",
    label: "Data master — Jenis proses (Finishing Cetak + Perakitan + lainnya)",
    isi: "kelompok proses mengikuti urutan tahapan",
    group: "master",
  },
  { table: "vendor_processes", label: "Data master — Vendor per proses", isi: "vendor yang bisa mengerjakan tiap proses + unggulan", group: "master" },
  { table: "materials", label: "Data master — Bahan", isi: "bahan kertas terdaftar, stok, harga rata-rata", group: "master" },
  { table: "pisau_pond", label: "Data master — Perlengkapan Cetak", isi: "pisau pond, klise, film, plat, lainnya + posisi terakhir", group: "master" },
  { table: "roles", label: "Role", isi: "daftar role pengguna", group: "master" },
  { table: "permissions", label: "Hak akses role", isi: "matriks hak akses per modul", group: "master" },
  { table: "users", label: "Pengguna (tanpa kata sandi)", isi: "nama, username, jabatan/role saja", group: "master" },
  { table: "user_roles", label: "Role per pengguna", isi: "satu pengguna bisa beberapa role/jabatan", group: "master" },
  { table: "settings", label: "Pengaturan sistem", isi: "sambungan Kledo, penanda migrasi, catatan backup/pulihkan", group: "master" },
  { table: "pos", label: "PO", isi: "tahapan terpilih + kepingan finishing/perakitan sejak PO", group: "bergerak" },
  { table: "po_stages", label: "Tahap vendor (berjalan + riwayat)", isi: "vendor, qty riil, waste, kendala", group: "bergerak" },
  { table: "po_stage_events", label: "Log tahapan PO", isi: "siapa, kapan, dari apa menjadi apa", group: "bergerak" },
  { table: "po_bom_items", label: "BOM", isi: "daftar BOM per PO", group: "bergerak" },
  { table: "material_stock_positions", label: "Stok bahan per posisi", isi: "Gudang + Di Vendor, harga rata-rata", group: "bergerak" },
  { table: "material_movements", label: "Riwayat pergerakan bahan", isi: "masuk/pakai + jejak harga rata-rata", group: "bergerak" },
  { table: "consignments", label: "Titipan bahan ke vendor", isi: "bahan dititipkan + yang sudah terpakai", group: "bergerak" },
  { table: "material_usages", label: "Pemakaian bahan", isi: "pemakaian riil per PO untuk Register HPP", group: "bergerak" },
  { table: "vendor_invoices", label: "Invoice vendor", isi: "catatan cocok Kledo per PO/proses", group: "bergerak" },
  { table: "hpp_registers", label: "Register HPP", isi: "ongkir + biaya lain per PO", group: "bergerak" },
  { table: "stage_equipment", label: "Perlengkapan tahap vendor", isi: "perlengkapan yang dipakai tiap tahap", group: "bergerak" },
  { table: "pisau_pond_moves", label: "Posisi perlengkapan cetak", isi: "posisi terakhir + riwayat perpindahan", group: "bergerak" },
  { table: "gambar_kerja", label: "Gambar kerja", isi: "file gambar kerja per PO, termasuk isinya", group: "bergerak" },
  { table: "sync_log", label: "Log sinkronisasi", isi: "keterangan terakhir sinkron/impor data", group: "bergerak" },
  { table: "activity_log", label: "Log aktivitas", isi: "jejak tindakan penting", group: "bergerak" },
];

/** Urutan sisip yang aman terhadap foreign key. */
const INSERT_ORDER = [
  "companies",
  "processes",
  "vendors",
  "materials",
  "roles",
  "users",
  "user_roles",
  "permissions",
  "vendor_processes",
  "pisau_pond",
  "pos",
  "po_stages",
  "po_stage_events",
  "po_bom_items",
  "material_stock_positions",
  "material_movements",
  "consignments",
  "material_usages",
  "vendor_invoices",
  "hpp_registers",
  "stage_equipment",
  "pisau_pond_moves",
  "gambar_kerja",
  "settings",
  "sync_log",
  "activity_log",
] as const;

/** Urutan hapus yang aman terhadap foreign key (sessions paling dulu). */
const DELETE_ORDER = [
  "sessions",
  "stage_equipment",
  "pisau_pond_moves",
  "gambar_kerja",
  "hpp_registers",
  "vendor_invoices",
  "material_usages",
  "consignments",
  "material_movements",
  "material_stock_positions",
  "po_bom_items",
  "po_stage_events",
  "po_stages",
  "pos",
  "pisau_pond",
  "vendor_processes",
  "permissions",
  "user_roles",
  "users",
  "roles",
  "materials",
  "vendors",
  "processes",
  "companies",
  "settings",
  "sync_log",
  "activity_log",
] as const;

/** Tabel ber-id serial yang sequence-nya direset sesudah pulihkan. */
const SERIAL_TABLES = [
  "processes",
  "vendors",
  "vendor_processes",
  "materials",
  "material_movements",
  "consignments",
  "po_stage_events",
  "po_stages",
  "pisau_pond",
  "pisau_pond_moves",
  "stage_equipment",
  "gambar_kerja",
  "material_usages",
  "po_bom_items",
  "material_stock_positions",
  "vendor_invoices",
  "sync_log",
  "activity_log",
  "roles",
  "permissions",
  "users",
  "user_roles",
] as const;

type Row = Record<string, unknown>;
type BackupData = { dataMaster: Record<string, Row[]>; dataBergerak: Record<string, Row[]> };

export type BackupFile = {
  meta: {
    aplikasi: string;
    perusahaan: string;
    perusahaanId: string;
    formatVersi: number;
    dibuatPada: string;
    dibuatPadaWib: string;
    jumlahBaris: number;
    jumlahBarisPerBagian: Record<string, number>;
    integritas: string;
    catatan: string;
  };
} & BackupData;

function sqlClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new BackupError("Database belum terhubung — backup belum bisa dibuat.", 503);
  return neon(url);
}

/** Gerbang server: hanya Admin / Konsultan Sistem. */
export function assertBackupAdmin(user: SessionUser | null | undefined): SessionUser {
  if (!user) throw new BackupError("Belum login.", 401);
  if (!hasFullAccess(user)) {
    throw new BackupError("Hanya Admin / Konsultan Sistem yang boleh membuka Backup & Pulihkan.", 403);
  }
  return user;
}

export function formatWib(d: Date): string {
  return (
    d.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }) + " WIB"
  );
}

export function backupFileName(d: Date): string {
  const bagian: Record<string, string> = {};
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .formatToParts(d)
    .forEach((x) => {
      bagian[x.type] = x.value;
    });
  return `operationku-ikn-backup-${bagian.year}${bagian.month}${bagian.day}-${bagian.hour}${bagian.minute}-WIB.json`;
}

/** JSON kanonik (kunci terurut) supaya tanda integritas stabil. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
    .join(",")}}`;
}

export function backupIntegrity(data: BackupData): string {
  return "sha256:" + createHash("sha256").update(canonical(data), "utf8").digest("hex");
}

function sortRows(rows: Row[]): Row[] {
  const key = (r: Row) => {
    const v = r.id ?? r.key ?? r.po_id ?? "";
    return typeof v === "number" ? String(v).padStart(12, "0") : String(v);
  };
  return [...rows].sort((a, b) => key(a).localeCompare(key(b), "id", { numeric: true }));
}

async function readTable(table: string): Promise<Row[]> {
  const sql = sqlClient();
  // to_jsonb menjaga format tanggal/jam persis seperti tersimpan, dan
  // kolom baru apa pun (mis. perakitan_plan, processes.kelompok) ikut.
  const rows =
    table === "users"
      ? await sql.query(`SELECT to_jsonb(t) - 'password_hash' AS r FROM "users" t`)
      : await sql.query(`SELECT to_jsonb(t) AS r FROM "${table}" t`);
  return sortRows((rows as { r: Row }[]).map((x) => x.r));
}

async function currentCompany(): Promise<{ id: string; name: string }> {
  const rows = await readTable("companies");
  if (rows.length === 0) throw new BackupError("Data perusahaan belum ada di database.", 503);
  return { id: String(rows[0].id), name: String(rows[0].name) };
}

async function upsertSetting(key: string, value: string): Promise<void> {
  const sql = sqlClient();
  await sql.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value],
  );
}

/** Jumlah baris riil tiap bagian dari DB (untuk tabel Isi file backup). */
export async function loadBackupCounts(
  user: SessionUser | null | undefined,
): Promise<{ section: BackupSection; jumlah: number }[]> {
  assertBackupAdmin(user);
  const sql = sqlClient();
  const query = BACKUP_SECTIONS.map(
    (s) => `SELECT '${s.table}' AS t, count(*)::int AS c FROM "${s.table}"`,
  ).join(" UNION ALL ");
  const rows = (await sql.query(query)) as { t: string; c: number }[];
  const byTable = new Map(rows.map((r) => [r.t, r.c]));
  return BACKUP_SECTIONS.map((section) => ({ section, jumlah: byTable.get(section.table) ?? 0 }));
}

/** Jalur backup: unduh ke PC, manual ke Google Drive, otomatis terjadwal. */
export type BackupJalur = "pc" | "drive" | "otomatis";
export type BackupHasil = "berhasil" | "gagal";

export type BackupMarker = {
  dibuatPadaWib?: string;
  dipulihkanPadaWib?: string;
  backupDibuatPadaWib?: string;
  namaFile?: string;
  jumlahBaris?: number;
  oleh?: string;
  /** Penanda backup_terakhir diperluas (2026-12-27): jalur + hasil + tujuan. */
  jalur?: BackupJalur;
  hasil?: BackupHasil;
  tujuan?: string;
};

export async function loadBackupMarkers(
  user: SessionUser | null | undefined,
): Promise<{ backupTerakhir: BackupMarker | null; restoreTerakhir: BackupMarker | null }> {
  assertBackupAdmin(user);
  const sql = sqlClient();
  const rows = (await sql.query(
    `SELECT key, value FROM settings WHERE key IN ('backup_terakhir', 'restore_terakhir')`,
  )) as { key: string; value: string }[];
  const parse = (key: string): BackupMarker | null => {
    const row = rows.find((r) => r.key === key);
    if (!row) return null;
    try {
      return JSON.parse(row.value) as BackupMarker;
    } catch {
      return null;
    }
  };
  return { backupTerakhir: parse("backup_terakhir"), restoreTerakhir: parse("restore_terakhir") };
}

/** Backup terakhir yang berhasil (penanda settings backup_terakhir). */
export async function loadBackupTerakhir(
  user: SessionUser | null | undefined,
): Promise<BackupMarker | null> {
  const markers = await loadBackupMarkers(user);
  return markers.backupTerakhir;
}

/**
 * Tulis/hapus penanda backup_terakhir. Dipakai backup Drive untuk
 * mengembalikan penanda lama bila unggahan gagal (penanda hanya
 * menunjuk backup yang benar-benar berhasil sampai tujuan).
 */
export async function tulisMarkerBackupTerakhir(marker: BackupMarker | null): Promise<void> {
  const sql = sqlClient();
  if (marker === null) {
    await sql.query(`DELETE FROM settings WHERE key = 'backup_terakhir'`);
    return;
  }
  await upsertSetting("backup_terakhir", JSON.stringify(marker));
}

export type BackupHistoryEntry = {
  oleh: string;
  jalur: BackupJalur;
  hasil: BackupHasil;
  namaFile?: string;
  jumlahBaris?: number;
  tujuan?: string;
  pesan?: string;
};

export type BackupHistoryRow = {
  id: number;
  /** ISO 8601 (UTC) + versi terbaca WIB untuk tampilan. */
  dibuatPada: string;
  dibuatPadaWib: string;
  oleh: string;
  jalur: BackupJalur;
  hasil: BackupHasil;
  namaFile: string;
  jumlahBaris: number;
  tujuan: string;
  pesan: string;
};

/**
 * Catat satu percobaan backup ke backup_history (berhasil/gagal).
 * Best-effort: kegagalan mencatat tidak boleh menggagalkan backup
 * yang sudah berhasil (unduhan/unggahan tetap jalan), tapi dicatat
 * ke log server. Mengembalikan true bila tercatat.
 */
export async function catatBackupHistory(entry: BackupHistoryEntry): Promise<boolean> {
  try {
    const sql = sqlClient();
    await sql.query(
      `INSERT INTO backup_history (oleh, jalur, hasil, nama_file, jumlah_baris, tujuan, pesan)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        entry.oleh,
        entry.jalur,
        entry.hasil,
        entry.namaFile ?? "",
        entry.jumlahBaris ?? 0,
        entry.tujuan ?? "",
        entry.pesan ?? "",
      ],
    );
    return true;
  } catch (err) {
    console.error("Gagal mencatat riwayat backup:", err);
    return false;
  }
}

/** Riwayat backup terbaru dulu (bawaan 20 baris) untuk halaman Backup. */
export async function loadBackupHistory(
  user: SessionUser | null | undefined,
  limit = 20,
): Promise<BackupHistoryRow[]> {
  assertBackupAdmin(user);
  const sql = sqlClient();
  const batas = Math.min(Math.max(Math.trunc(limit) || 20, 1), 100);
  const rows = (await sql.query(
    `SELECT id, dibuat_pada, oleh, jalur, hasil, nama_file, jumlah_baris, tujuan, pesan
     FROM backup_history ORDER BY dibuat_pada DESC, id DESC LIMIT $1`,
    [batas],
  )) as {
    id: number;
    dibuat_pada: string;
    oleh: string;
    jalur: BackupJalur;
    hasil: BackupHasil;
    nama_file: string;
    jumlah_baris: number;
    tujuan: string;
    pesan: string;
  }[];
  return rows.map((r) => {
    const d = new Date(r.dibuat_pada);
    return {
      id: r.id,
      dibuatPada: d.toISOString(),
      dibuatPadaWib: formatWib(d),
      oleh: r.oleh,
      jalur: r.jalur,
      hasil: r.hasil,
      namaFile: r.nama_file,
      jumlahBaris: r.jumlah_baris,
      tujuan: r.tujuan,
      pesan: r.pesan,
    };
  });
}

export type CreateBackupOpts = {
  /** Jalur backup untuk penanda backup_terakhir (bawaan "pc"). */
  jalur?: BackupJalur;
  /** Tujuan terbaca manusia, mis. "Google Drive a@b / OperationKu/Backup". */
  tujuan?: string;
  /** Label pelaku penanda (bawaan "Nama (Role)"); mis. "Otomatis (jadwal)". */
  olehLabel?: string;
  /**
   * Hanya untuk backup otomatis terjadwal dari cron server yang sudah
   * memeriksa CRON_SECRET: lewati cek sesi Admin. JANGAN dipakai route
   * yang bisa dipanggil pengguna.
   */
  lewatSistem?: boolean;
};

/**
 * Buat file backup dari DB riil + catat backup terakhir di settings.
 * Isi file persis keadaan DB sesudah pencatatan itu.
 */
export async function createBackup(
  user: SessionUser | null | undefined,
  opts: CreateBackupOpts = {},
): Promise<{ fileName: string; text: string; jumlahBaris: number; dibuatPadaWib: string }> {
  const actor = opts.lewatSistem ? null : assertBackupAdmin(user);
  const company = await currentCompany();
  const now = new Date();
  const dibuatPadaWib = formatWib(now);
  const fileName = backupFileName(now);

  const data: BackupData = { dataMaster: {}, dataBergerak: {} };
  for (const s of BACKUP_SECTIONS) {
    const rows = await readTable(s.table);
    if (s.group === "master") data.dataMaster[s.table] = rows;
    else data.dataBergerak[s.table] = rows;
  }

  const counts = (): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const s of BACKUP_SECTIONS) {
      out[s.table] = (s.group === "master" ? data.dataMaster : data.dataBergerak)[s.table].length;
    }
    return out;
  };
  const totalOf = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

  // Catat backup terakhir dulu, lalu samakan baris settings di dalam
  // file dengan keadaan DB sesudah pencatatan (file = keadaan riil).
  const markerValue = (jumlahBaris: number) =>
    JSON.stringify({
      dibuatPadaWib,
      namaFile: fileName,
      jumlahBaris,
      oleh: opts.olehLabel ?? (actor ? `${actor.name} (${actor.role})` : "Sistem"),
      jalur: opts.jalur ?? "pc",
      hasil: "berhasil" as BackupHasil,
      tujuan: opts.tujuan ?? "PC (unduhan)",
    } satisfies BackupMarker);
  const hadMarker = data.dataMaster.settings.some((r) => r.key === "backup_terakhir");
  const jumlahBaris = totalOf(counts()) + (hadMarker ? 0 : 1);
  await upsertSetting("backup_terakhir", markerValue(jumlahBaris));
  data.dataMaster.settings = await readTable("settings");

  const perBagian = counts();
  const file: BackupFile = {
    meta: {
      aplikasi: "OperationKu",
      perusahaan: company.name,
      perusahaanId: company.id,
      formatVersi: BACKUP_FORMAT_VERSI,
      dibuatPada: now.toISOString(),
      dibuatPadaWib,
      jumlahBaris: totalOf(perBagian),
      jumlahBarisPerBagian: perBagian,
      integritas: backupIntegrity(data),
      catatan: "Kata sandi pengguna TIDAK termasuk dalam file ini.",
    },
    ...data,
  };
  return { fileName, text: JSON.stringify(file, null, 2), jumlahBaris: file.meta.jumlahBaris, dibuatPadaWib };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Validasi file backup tanpa menimpa apa pun: format, perusahaan,
 * jumlah baris, tanda integritas. File rusak/diubah/bukan backup
 * ditolak dengan pesan bahasa awam.
 */
export function validateBackupFile(parsed: unknown, perusahaanId: string): BackupFile {
  const bukan = () =>
    new BackupError("File ini bukan file backup OperationKu — tidak ada data yang ditimpa.");
  if (!isPlainObject(parsed) || !isPlainObject(parsed.meta)) throw bukan();
  const meta = parsed.meta as Record<string, unknown>;
  if (meta.aplikasi !== "OperationKu" || meta.formatVersi !== BACKUP_FORMAT_VERSI) throw bukan();
  if (!isPlainObject(parsed.dataMaster) || !isPlainObject(parsed.dataBergerak)) throw bukan();

  const data: BackupData = { dataMaster: {}, dataBergerak: {} };
  for (const group of ["dataMaster", "dataBergerak"] as const) {
    const expected = BACKUP_SECTIONS.filter((s) => (s.group === "master") === (group === "dataMaster")).map(
      (s) => s.table,
    );
    const actual = Object.keys(parsed[group] as Record<string, unknown>);
    // File backup lama belum punya user_roles (satu role per pengguna).
    const wajib = expected.filter((t) => t !== "user_roles");
    if (!wajib.every((t) => actual.includes(t)) || !actual.every((t) => expected.includes(t))) throw bukan();
    for (const table of expected) {
      const rows = (parsed[group] as Record<string, unknown>)[table];
      if (rows === undefined && table === "user_roles") continue;
      if (!Array.isArray(rows) || !rows.every(isPlainObject)) throw bukan();
      data[group][table] = rows as Row[];
    }
  }

  // Kata sandi tidak pernah ikut file backup yang sah.
  if (data.dataMaster.users.some((r) => "password_hash" in r)) {
    throw new BackupError(
      "File backup ini mengandung kata sandi pengguna — ditolak, tidak ada data yang ditimpa.",
    );
  }

  if (meta.perusahaanId !== perusahaanId) {
    throw new BackupError(
      `File backup ini milik perusahaan lain (${String(meta.perusahaan ?? meta.perusahaanId ?? "tidak dikenal")}) — ditolak, tidak ada data yang ditimpa.`,
    );
  }
  if (!data.dataMaster.companies.some((r) => r.id === perusahaanId)) throw bukan();

  const perBagian = meta.jumlahBarisPerBagian;
  if (!isPlainObject(perBagian)) throw bukan();
  let total = 0;
  for (const s of BACKUP_SECTIONS) {
    const rows = (s.group === "master" ? data.dataMaster : data.dataBergerak)[s.table];
    if (!rows) continue; // user_roles di file lama
    if (perBagian[s.table] !== rows.length) {
      throw new BackupError(
        "File backup rusak atau isinya sudah diubah (jumlah baris tidak cocok) — ditolak, tidak ada data yang ditimpa.",
      );
    }
    total += rows.length;
  }
  if (meta.jumlahBaris !== total) {
    throw new BackupError(
      "File backup rusak atau isinya sudah diubah (total baris tidak cocok) — ditolak, tidak ada data yang ditimpa.",
    );
  }
  if (meta.integritas !== backupIntegrity(data)) {
    throw new BackupError(
      "File backup rusak atau isinya sudah diubah (tanda integritas tidak cocok) — ditolak, tidak ada data yang ditimpa.",
    );
  }

  if (!data.dataMaster.user_roles) {
    data.dataMaster.user_roles = data.dataMaster.users.map((r, i) => ({ id: i + 1, user_id: r.id, role: r.role }));
  }
  // Pengaman anti-terkunci: file harus menyisakan minimal satu
  // Admin / Konsultan Sistem aktif.
  const adaAdmin = data.dataMaster.users.some(
    (r) => typeof r.role === "string" && isFullAccessRole(r.role) && r.active !== false,
  );
  if (!adaAdmin) {
    throw new BackupError(
      "File backup ini tidak punya pengguna Admin / Konsultan Sistem aktif — ditolak supaya tidak terkunci dari aplikasi.",
    );
  }

  return { ...(parsed as BackupFile), ...data };
}

export function parseBackupText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new BackupError("File ini bukan file backup OperationKu — tidak ada data yang ditimpa.");
  }
}

export type BackupPreview = {
  perusahaan: string;
  dibuatPadaWib: string;
  jumlahBaris: number;
  perBagian: { table: string; label: string; group: "master" | "bergerak"; jumlah: number }[];
};

function previewOf(file: BackupFile): BackupPreview {
  return {
    perusahaan: file.meta.perusahaan,
    dibuatPadaWib: file.meta.dibuatPadaWib || file.meta.dibuatPada,
    jumlahBaris: file.meta.jumlahBaris,
    perBagian: BACKUP_SECTIONS.map((s) => ({
      table: s.table,
      label: s.label,
      group: s.group,
      jumlah: (s.group === "master" ? file.dataMaster : file.dataBergerak)[s.table].length,
    })),
  };
}

/** Pratinjau isi file di server — belum ada data yang ditimpa. */
export async function previewBackup(
  user: SessionUser | null | undefined,
  text: string,
): Promise<BackupPreview> {
  assertBackupAdmin(user);
  const company = await currentCompany();
  return previewOf(validateBackupFile(parseBackupText(text), company.id));
}

/**
 * Pulihkan: menimpa semua tabel backup dalam satu transaksi
 * (urutan foreign key aman, sequence direset ke id terbesar).
 */
export async function restoreBackup(
  user: SessionUser | null | undefined,
  text: string,
  opts: { fileName?: string } = {},
): Promise<{ jumlahBaris: number; dibuatPadaWib: string; penggunaBaru: string[]; sesiDipertahankan: boolean }> {
  const actor = assertBackupAdmin(user);
  const company = await currentCompany();
  const file = validateBackupFile(parseBackupText(text), company.id);
  const sql = sqlClient();

  // Kata sandi pengguna yang sudah ada dipertahankan (username sama);
  // pengguna baru dari backup diberi kata sandi acak tidak diketahui.
  const existing = (await sql.query(`SELECT username, password_hash FROM users`)) as {
    username: string;
    password_hash: string;
  }[];
  const hashByUsername = new Map(existing.map((r) => [r.username, r.password_hash]));
  const penggunaBaru: string[] = [];
  const userRows: Row[] = [];
  for (const r of file.dataMaster.users) {
    const username = String(r.username ?? "");
    let hash = hashByUsername.get(username);
    if (!hash) {
      hash = await hashPassword(randomBytes(32).toString("hex"));
      penggunaBaru.push(username);
    }
    userRows.push({ ...r, password_hash: hash });
  }

  // Sesi pelaku dipertahankan bila username-nya ada di file backup.
  const actorInBackup = file.dataMaster.users.find((r) => r.username === actor.username);
  const actorSessions = actorInBackup
    ? ((await sql.query(
        `SELECT to_jsonb(s) AS r FROM sessions s WHERE s.user_id = $1`,
        [actor.id],
      )) as { r: Row }[]).map((x) => ({
        ...x.r,
        user_id: actorInBackup.id,
      }))
    : [];

  // Kolom yang dikenal database sekarang; kolom file yang tidak
  // dikenal diabaikan, kolom baru yang belum ada di file lama memakai
  // nilai bawaan tabel.
  const colRows = (await sql.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public'`,
  )) as { table_name: string; column_name: string }[];
  const knownCols = new Map<string, Set<string>>();
  for (const r of colRows) {
    if (!knownCols.has(r.table_name)) knownCols.set(r.table_name, new Set());
    knownCols.get(r.table_name)!.add(r.column_name);
  }

  const rowsOf = (table: string): Row[] => {
    if (table === "users") return userRows;
    const section = BACKUP_SECTIONS.find((s) => s.table === table)!;
    return (section.group === "master" ? file.dataMaster : file.dataBergerak)[table];
  };

  const q = (text: string, params?: unknown[]) => sql.query<false, false>(text, params as never);
  const queries: ReturnType<typeof q>[] = [];
  for (const table of DELETE_ORDER) {
    queries.push(q(`DELETE FROM "${table}"`));
  }
  for (const table of INSERT_ORDER) {
    const rows = rowsOf(table);
    if (rows.length === 0) continue;
    const known = knownCols.get(table) ?? new Set<string>();
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((c) => known.has(c));
    if (cols.length === 0) continue;
    const colList = cols.map((c) => `"${c}"`).join(", ");
    // Sisip per potongan supaya gambar kerja base64 besar tetap jalan.
    let chunk: Row[] = [];
    let chunkBytes = 0;
    const flush = () => {
      if (chunk.length === 0) return;
      queries.push(
        q(
          `INSERT INTO "${table}" (${colList})
           SELECT ${colList} FROM jsonb_populate_recordset(null::"${table}", $1::jsonb)`,
          [JSON.stringify(chunk)],
        ),
      );
      chunk = [];
      chunkBytes = 0;
    };
    for (const row of rows) {
      const picked: Row = {};
      for (const c of cols) if (c in row) picked[c] = row[c];
      const size = JSON.stringify(picked).length;
      if (chunk.length > 0 && chunkBytes + size > 4 * 1024 * 1024) flush();
      chunk.push(picked);
      chunkBytes += size;
    }
    flush();
  }
  for (const table of SERIAL_TABLES) {
    queries.push(
      q(
        `SELECT setval(pg_get_serial_sequence('"${table}"', 'id'),
           COALESCE((SELECT MAX(id) FROM "${table}"), 1),
           (SELECT MAX(id) IS NOT NULL FROM "${table}"))`,
      ),
    );
  }

  const dipulihkanPadaWib = formatWib(new Date());
  const restoreMarker = JSON.stringify({
    dipulihkanPadaWib,
    backupDibuatPadaWib: file.meta.dibuatPadaWib,
    namaFile: opts.fileName ?? "",
    jumlahBaris: file.meta.jumlahBaris,
    oleh: `${actor.name} (${actor.role})`,
  });
  queries.push(
    sql.query(
      `INSERT INTO settings (key, value, updated_at) VALUES ('restore_terakhir', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [restoreMarker],
    ),
  );
  queries.push(
    sql.query(
      `INSERT INTO activity_log (po_id, actor, action, note)
       VALUES ('', $1, 'Pulihkan backup', $2)`,
      [
        `${actor.name} (${actor.role})`,
        `Data dipulihkan dari backup ${file.meta.dibuatPadaWib} (${file.meta.jumlahBaris} baris)` +
          (opts.fileName ? `, file ${opts.fileName}` : "") +
          ". Kata sandi pengguna lama dipertahankan; pengguna baru dari backup diatur ulang oleh Admin.",
      ],
    ),
  );
  if (actorSessions.length > 0) {
    queries.push(
      q(
        `INSERT INTO sessions (id, user_id, expires_at, created_at)
         SELECT id, user_id, expires_at, created_at
         FROM jsonb_populate_recordset(null::sessions, $1::jsonb)`,
        [JSON.stringify(actorSessions)],
      ),
    );
  }

  await sql.transaction(queries);

  return {
    jumlahBaris: file.meta.jumlahBaris,
    dibuatPadaWib: file.meta.dibuatPadaWib,
    penggunaBaru,
    sesiDipertahankan: actorSessions.length > 0,
  };
}
