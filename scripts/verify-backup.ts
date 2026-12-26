/**
 * Uji Backup & Pulihkan terhadap DB riil (Amir 2026-12-26).
 * HATI-HATI: skrip ini memulihkan backup ke database riil dua kali.
 * Ia hanya boleh jalan dengan UJI_BACKUP=1, dan di akhir mengembalikan
 * keadaan persis seperti sebelum uji (sidik jari semua tabel +
 * sequence dibandingkan; penanda backup/pulihkan + baris log aktivitas
 * hasil uji dibersihkan).
 *
 * Cara pakai:
 *   UJI_BACKUP=1 npx tsx --env-file=.env.local scripts/verify-backup.ts
 */
import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";
import {
  BACKUP_SECTIONS,
  createBackup,
  loadBackupCounts,
  previewBackup,
  restoreBackup,
  validateBackupFile,
} from "../src/lib/backup";
import type { SessionUser } from "../src/lib/auth";

config({ path: ".env.local" });
if (process.env.UJI_BACKUP !== "1") {
  console.error("Tolak jalan: set UJI_BACKUP=1 dulu (skrip ini memulihkan data riil).");
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL tidak ditemukan.");
  process.exit(1);
}
const sql = neon(url);

let passed = 0;
function check(name: string, cond: boolean, extra = "") {
  if (!cond) throw new Error(`GAGAL: ${name} ${extra}`);
  passed++;
  console.log(`  ok — ${name}${extra ? ` (${extra})` : ""}`);
}

type Row = Record<string, unknown>;
const ALL_TABLES = [...BACKUP_SECTIONS.map((s) => s.table), "sessions"];
const SERIAL_TABLES = [
  "processes", "vendors", "vendor_processes", "materials", "material_movements",
  "consignments", "po_stage_events", "po_stages", "pisau_pond", "pisau_pond_moves",
  "stage_equipment", "gambar_kerja", "material_usages", "po_bom_items",
  "material_stock_positions", "vendor_invoices", "sync_log", "activity_log",
  "roles", "permissions", "users",
];

async function counts(): Promise<Record<string, number>> {
  const q = ALL_TABLES.map((t) => `SELECT '${t}' AS t, count(*)::int AS c FROM "${t}"`).join(" UNION ALL ");
  const rows = (await sql.query(q)) as { t: string; c: number }[];
  return Object.fromEntries(rows.map((r) => [r.t, r.c]));
}

/** Sidik jari isi semua tabel backup (termasuk password_hash, tidak dicetak). */
async function fingerprint(): Promise<string> {
  const parts: string[] = [];
  for (const s of BACKUP_SECTIONS) {
    const rows = (await sql.query(`SELECT to_jsonb(t) AS r FROM "${s.table}" t`)) as { r: Row }[];
    const sorted = rows.map((x) => JSON.stringify(x.r)).sort();
    parts.push(`${s.table}:${sorted.join("|")}`);
  }
  return createHash("sha256").update(parts.join("\n")).digest("hex");
}

async function sequenceState(): Promise<Record<string, { seq: string; last: number; called: boolean }>> {
  const out: Record<string, { seq: string; last: number; called: boolean }> = {};
  for (const t of SERIAL_TABLES) {
    const rows = (await sql.query(`SELECT pg_get_serial_sequence('"${t}"', 'id') AS seq`)) as { seq: string }[];
    const seq = rows[0].seq;
    const st = (await sql.query(`SELECT last_value::bigint AS last, is_called AS called FROM ${seq}`)) as {
      last: string;
      called: boolean;
    }[];
    out[t] = { seq, last: Number(st[0].last), called: st[0].called };
  }
  return out;
}

async function main() {
  const users = (await sql.query(
    `SELECT id, name, username, role, password_hash FROM users ORDER BY id`,
  )) as (SessionUser & { password_hash: string })[];
  const admin = users.find((u) => u.role === "Admin" || u.role === "Konsultan Sistem");
  const nonAdmin = users.find((u) => u.role !== "Admin" && u.role !== "Konsultan Sistem");
  if (!admin || !nonAdmin) throw new Error("Butuh satu pengguna Admin/Konsultan Sistem dan satu non-admin.");
  const adminHashAwal = admin.password_hash;
  console.log(`Pelaku uji: ${admin.username} (${admin.role}); non-admin: ${nonAdmin.username} (${nonAdmin.role})`);

  // Keadaan awal persis.
  const countsAwal = await counts();
  const totalAwal = Object.values(countsAwal).reduce((a, b) => a + b, 0);
  const sidikAwal = await fingerprint();
  const seqAwal = await sequenceState();
  const settingsAwal = (await sql.query(`SELECT to_jsonb(t) AS r FROM settings t`)) as { r: Row }[];
  const activityMaxAwal = ((await sql.query(`SELECT COALESCE(MAX(id),0)::int AS m FROM activity_log`)) as { m: number }[])[0].m;
  const procAwal = ((await sql.query(`SELECT id, name, kelompok FROM processes ORDER BY id LIMIT 1`)) as {
    id: number; name: string; kelompok: string;
  }[])[0];
  console.log(`Baris awal: total ${totalAwal} (termasuk sessions ${countsAwal.sessions})`);
  console.log("  " + BACKUP_SECTIONS.map((s) => `${s.table}=${countsAwal[s.table]}`).join(" "));

  const PO_UJI = "PO-UJI-BACKUP-001";
  const VENDOR_UJI = "Vendor Uji Backup";
  const USER_UJI = "uji_backup_baru";
  const sesiAdminUji = randomBytes(32).toString("hex");
  const sesiLainUji = randomBytes(32).toString("hex");
  const kelompokUji = procAwal.kelompok === "lainnya" ? "finishing" : "lainnya";

  async function bersihkanPersis() {
    await sql.query(`DELETE FROM sessions WHERE id IN ($1, $2)`, [sesiAdminUji, sesiLainUji]);
    await sql.query(`DELETE FROM pos WHERE id = $1`, [PO_UJI]);
    await sql.query(`DELETE FROM vendors WHERE name = $1`, [VENDOR_UJI]);
    await sql.query(`DELETE FROM users WHERE username = $1`, [USER_UJI]);
    await sql.query(`UPDATE processes SET kelompok = $1 WHERE id = $2`, [procAwal.kelompok, procAwal.id]);
    await sql.query(`DELETE FROM activity_log WHERE id > $1`, [activityMaxAwal]);
    // Settings kembali persis: buang penanda hasil uji, kembalikan baris awal.
    await sql.query(`DELETE FROM settings WHERE key IN ('backup_terakhir', 'restore_terakhir')`);
    for (const { r } of settingsAwal) {
      if (r.key === "backup_terakhir" || r.key === "restore_terakhir") {
        await sql.query(
          `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3::timestamp)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
          [r.key, r.value, r.updated_at],
        );
      }
    }
    for (const t of SERIAL_TABLES) {
      const s = seqAwal[t];
      await sql.query(`SELECT setval($1::regclass, $2, $3)`, [s.seq, s.last, s.called]);
    }
  }

  try {
    // ── Role non-admin ditolak di level fungsi server ──────────────
    console.log("Role non-admin:");
    for (const [nama, fn] of [
      ["loadBackupCounts", () => loadBackupCounts(nonAdmin)],
      ["createBackup", () => createBackup(nonAdmin)],
      ["previewBackup", () => previewBackup(nonAdmin, "{}")],
      ["restoreBackup", () => restoreBackup(nonAdmin, "{}")],
    ] as const) {
      let ditolak = false;
      try {
        await fn();
      } catch (e) {
        ditolak = (e as { status?: number }).status === 403;
      }
      check(`${nama} non-admin ditolak 403`, ditolak);
    }

    // ── Backup dari DB riil ────────────────────────────────────────
    console.log("Backup awal (B1):");
    const b1 = await createBackup(admin);
    check("nama file pola operationku-ikn-backup-YYYYMMDD-HHMM-WIB.json",
      /^operationku-ikn-backup-\d{8}-\d{4}-WIB\.json$/.test(b1.fileName), b1.fileName);
    check("tanpa password_hash di file", !b1.text.includes("password_hash"));
    const parsed1 = JSON.parse(b1.text);
    check("tanpa tabel sessions di file",
      !("sessions" in parsed1.dataMaster) && !("sessions" in parsed1.dataBergerak));
    const companyId = parsed1.meta.perusahaanId as string;
    const file1 = validateBackupFile(parsed1, companyId);
    check("integritas SHA-256 cocok + jumlah baris cocok", file1.meta.jumlahBaris === b1.jumlahBaris,
      `${b1.jumlahBaris} baris`);
    check("pos memuat kolom perakitan_plan",
      file1.dataBergerak.pos.every((r) => "perakitan_plan" in r), `${file1.dataBergerak.pos.length} PO`);
    check("processes memuat kolom kelompok",
      file1.dataMaster.processes.every((r) => "kelompok" in r));
    const gambarDb = ((await sql.query(
      `SELECT count(*)::int AS c, COALESCE(sum(length(data_base64)),0)::bigint AS len FROM gambar_kerja`,
    )) as { c: number; len: string }[])[0];
    const gambarFileLen = file1.dataBergerak.gambar_kerja.reduce(
      (a, r) => a + String(r.data_base64 ?? "").length, 0);
    check("gambar kerja ikut termasuk data_base64",
      file1.dataBergerak.gambar_kerja.length === gambarDb.c && gambarFileLen === Number(gambarDb.len),
      `${gambarDb.c} gambar, ${gambarFileLen} karakter base64`);

    // ── File rusak/diubah/bukan backup ditolak ─────────────────────
    console.log("File rusak ditolak:");
    const rusak = JSON.parse(b1.text);
    rusak.dataBergerak.pos[0] = { ...rusak.dataBergerak.pos[0], customer: "DIUBAH" };
    for (const [nama, teks] of [
      ["isi diubah (integritas)", JSON.stringify(rusak)],
      ["JSON terpotong", b1.text.slice(0, 200)],
      ["bukan backup", JSON.stringify({ halo: "dunia" })],
      ["perusahaan lain", JSON.stringify({ ...parsed1, meta: { ...parsed1.meta, perusahaanId: "LAIN" } })],
      ["jumlah baris diubah", JSON.stringify({ ...parsed1, meta: { ...parsed1.meta, jumlahBaris: 999999 } })],
    ] as const) {
      let ditolak = false;
      try {
        await previewBackup(admin, teks);
      } catch {
        ditolak = true;
      }
      check(`pratinjau ${nama} ditolak`, ditolak);
    }
    const previewOk = await previewBackup(admin, b1.text);
    check("pratinjau file sah diterima", previewOk.jumlahBaris === b1.jumlahBaris);

    // ── Data uji + backup B2 ───────────────────────────────────────
    console.log("Data uji + backup B2:");
    await sql.query(
      `INSERT INTO pos (id, customer, product, qty, selected_stages, perakitan_plan)
       VALUES ($1, 'Pelanggan Uji Backup', 'Box Uji Backup', 10,
         'cek-bahan,desain,cetak,finishing,pond,perakitan,qc-packing,pengiriman', '["Lem Box"]')`,
      [PO_UJI],
    );
    await sql.query(`INSERT INTO vendors (name) VALUES ($1)`, [VENDOR_UJI]);
    await sql.query(
      `INSERT INTO users (name, username, password_hash, role) VALUES ('Uji Backup Baru', $1, 'hash-uji', $2)`,
      [USER_UJI, nonAdmin.role],
    );
    await sql.query(`UPDATE processes SET kelompok = $1 WHERE id = $2`, [kelompokUji, procAwal.id]);
    const b2 = await createBackup(admin);
    check("B2 memuat PO uji + perakitan_plan",
      JSON.parse(b2.text).dataBergerak.pos.some(
        (r: Row) => r.id === PO_UJI && String(r.perakitan_plan).includes("Lem Box")));

    // Hapus data uji, lalu pulihkan B2: semuanya harus kembali.
    await sql.query(`DELETE FROM pos WHERE id = $1`, [PO_UJI]);
    await sql.query(`DELETE FROM vendors WHERE name = $1`, [VENDOR_UJI]);
    await sql.query(`DELETE FROM users WHERE username = $1`, [USER_UJI]);
    await sql.query(`UPDATE processes SET kelompok = $1 WHERE id = $2`, [procAwal.kelompok, procAwal.id]);

    console.log("Pulihkan B2:");
    const r2 = await restoreBackup(admin, b2.text, { fileName: b2.fileName });
    check("pengguna baru dari backup terdeteksi", r2.penggunaBaru.includes(USER_UJI), r2.penggunaBaru.join(","));
    const cekUji = (await sql.query(
      `SELECT (SELECT count(*)::int FROM pos WHERE id = $1) AS po,
              (SELECT count(*)::int FROM vendors WHERE name = $2) AS vendor,
              (SELECT count(*)::int FROM users WHERE username = $3 AND password_hash <> '' AND password_hash <> 'hash-uji') AS user_baru,
              (SELECT kelompok FROM processes WHERE id = $4) AS kelompok`,
      [PO_UJI, VENDOR_UJI, USER_UJI, procAwal.id],
    )) as { po: number; vendor: number; user_baru: number; kelompok: string }[];
    check("PO uji + vendor uji kembali", cekUji[0].po === 1 && cekUji[0].vendor === 1);
    check("pengguna baru diberi kata sandi acak (bukan hash lama)", cekUji[0].user_baru === 1);
    check("master uji (kelompok proses) kembali", cekUji[0].kelompok === kelompokUji);
    const hashSesudahB2 = ((await sql.query(
      `SELECT password_hash FROM users WHERE username = $1`, [admin.username],
    )) as { password_hash: string }[])[0].password_hash;
    check("kata sandi pelaku dipertahankan", hashSesudahB2 === adminHashAwal);

    // ── Sesi pelaku dipertahankan, sesi lain dibersihkan ───────────
    console.log("Pulihkan B1 (kembali ke awal):");
    await sql.query(
      `INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [sesiAdminUji, admin.id],
    );
    await sql.query(
      `INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [sesiLainUji, nonAdmin.id],
    );
    const r1 = await restoreBackup(admin, b1.text, { fileName: b1.fileName });
    check("sesi pelaku dipertahankan (flag)", r1.sesiDipertahankan);
    const sesi = (await sql.query(
      `SELECT id FROM sessions WHERE id IN ($1, $2)`, [sesiAdminUji, sesiLainUji],
    )) as { id: string }[];
    check("sesi pelaku ada, sesi pengguna lain dibersihkan",
      sesi.length === 1 && sesi[0].id === sesiAdminUji);
    const cekAwal = (await sql.query(
      `SELECT (SELECT count(*)::int FROM pos WHERE id = $1) AS po,
              (SELECT count(*)::int FROM vendors WHERE name = $2) AS vendor,
              (SELECT count(*)::int FROM users WHERE username = $3) AS user_uji,
              (SELECT kelompok FROM processes WHERE id = $4) AS kelompok,
              (SELECT count(*)::int FROM settings WHERE key = 'restore_terakhir') AS marker,
              (SELECT count(*)::int FROM activity_log WHERE action = 'Pulihkan backup' AND id > $5) AS log`,
      [PO_UJI, VENDOR_UJI, USER_UJI, procAwal.id, activityMaxAwal],
    )) as Record<string, number | string>[];
    check("PO uji hilang sesudah pulihkan B1", cekAwal[0].po === 0);
    check("vendor + pengguna uji hilang", cekAwal[0].vendor === 0 && cekAwal[0].user_uji === 0);
    check("master kembali ke nilai awal", cekAwal[0].kelompok === procAwal.kelompok);
    check("restore terakhir dicatat di settings + activity log",
      cekAwal[0].marker === 1 && cekAwal[0].log === 1);
    const hashSesudahB1 = ((await sql.query(
      `SELECT password_hash FROM users WHERE username = $1`, [admin.username],
    )) as { password_hash: string }[])[0].password_hash;
    check("kata sandi pelaku tetap sama sesudah B1", hashSesudahB1 === adminHashAwal);

    const countsSesudahRestore = await counts();
    console.log(`Baris sesudah pulihkan B1: total ${Object.values(countsSesudahRestore).reduce((a, b) => a + b, 0)} ` +
      `(selisih dari awal hanya penanda restore + log + sesi uji pelaku)`);
  } finally {
    await bersihkanPersis();
  }

  // ── Keadaan akhir persis awal ────────────────────────────────────
  console.log("Keadaan akhir:");
  const countsAkhir = await counts();
  const beda = ALL_TABLES.filter((t) => countsAkhir[t] !== countsAwal[t]);
  check("jumlah baris semua tabel sama dengan awal", beda.length === 0,
    beda.map((t) => `${t}:${countsAwal[t]}->${countsAkhir[t]}`).join(" ") || `total ${totalAwal}`);
  check("sidik jari isi semua tabel sama dengan awal", (await fingerprint()) === sidikAwal);
  const seqAkhir = await sequenceState();
  check("sequence semua tabel sama dengan awal",
    SERIAL_TABLES.every((t) => seqAkhir[t].last === seqAwal[t].last && seqAkhir[t].called === seqAwal[t].called));
  console.log(`\nSEMUA LULUS (${passed} pemeriksaan). Baris sebelum = sesudah = ${totalAwal}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
