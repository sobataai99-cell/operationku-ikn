/**
 * Seed login & hak akses OperationKu IKN (tahap 1 swimlane).
 * Idempoten: role/pengguna yang sudah ada tidak diubah (kata sandi yang
 * sudah diganti orangnya tidak ditimpa), baris matriks yang sudah ada
 * tidak ditimpa (perubahan Amir di halaman Hak Akses aman).
 * Cara pakai: npx tsx --env-file=.env.local scripts/seed-users.ts
 */
import bcrypt from "bcryptjs";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { config } from "dotenv";
import * as schema from "../src/db/schema";
import { MODULES, type Level } from "../src/lib/rbac";

config({ path: ".env.local" });

const PASSWORD_AWAL = "ikn2026";

type Matrix = Partial<Record<(typeof MODULES)[number], Level>>;

const ROLES: { name: string; matrix: Matrix }[] = [
  // Amir 2026-12-27: Owner pemilik usaha, Kelola semua menu, baris
  // matriks paling atas. Pengguna Owner belum ditunjuk — jangan buat akun.
  { name: "Owner", matrix: Object.fromEntries(MODULES.map((m) => [m, "kelola"])) },
  { name: "Admin", matrix: Object.fromEntries(MODULES.map((m) => [m, "kelola"])) },
  // Amir 2026-12-24: label role Amir "Konsultan Sistem", hak Kelola semua menu seperti
  // Admin; role Admin tetap ada untuk admin sistem IKN nanti.
  { name: "Konsultan Sistem", matrix: Object.fromEntries(MODULES.map((m) => [m, "kelola"])) },
  {
    name: "Purchasing",
    matrix: {
      Dashboard: "lihat", Antrean: "kelola", "Pesanan (PO)": "kelola", Vendor: "lihat", Bahan: "kelola",
      Invoice: "lihat", HPP: "lihat", Laporan: "lihat", "Data Master": "lihat", Pengaturan: "none",
    },
  },
  {
    name: "Admin SPK & Tagih",
    matrix: {
      Dashboard: "lihat", Antrean: "kelola", "Pesanan (PO)": "lihat", Vendor: "none", Bahan: "none",
      Invoice: "kelola", HPP: "lihat", Laporan: "lihat", "Data Master": "none", Pengaturan: "none",
    },
  },
  {
    name: "Desain",
    matrix: { Dashboard: "lihat", Antrean: "kelola", "Pesanan (PO)": "lihat" },
  },
  {
    name: "Koordinator Vendor",
    matrix: {
      Dashboard: "lihat", Antrean: "kelola", "Pesanan (PO)": "kelola", Vendor: "kelola", Bahan: "lihat",
      Invoice: "lihat", HPP: "lihat", Laporan: "lihat", "Data Master": "kelola", Pengaturan: "none",
    },
  },
  {
    name: "Admin Produksi",
    matrix: {
      Dashboard: "lihat", Antrean: "kelola", "Pesanan (PO)": "kelola", Vendor: "lihat", Bahan: "lihat",
      Invoice: "none", HPP: "none", Laporan: "lihat", "Data Master": "none", Pengaturan: "none",
    },
  },
  {
    name: "Sales",
    matrix: { Dashboard: "lihat", Antrean: "lihat", "Pesanan (PO)": "lihat" },
  },
  {
    name: "Produksi Internal",
    matrix: { Dashboard: "lihat", Antrean: "lihat", "Pesanan (PO)": "lihat" },
  },
  {
    name: "Finance",
    matrix: {
      Dashboard: "lihat", Antrean: "kelola", "Pesanan (PO)": "lihat", Vendor: "lihat", Bahan: "lihat",
      Invoice: "kelola", HPP: "kelola", Laporan: "kelola", "Data Master": "none", Pengaturan: "none",
    },
  },
];

const USERS: { name: string; username: string; role: string }[] = [
  { name: "Amir", username: "amir", role: "Konsultan Sistem" },
  { name: "Okta", username: "okta", role: "Purchasing" },
  { name: "Nella", username: "nella", role: "Admin SPK & Tagih" },
  { name: "Dhani", username: "dhani", role: "Desain" },
  { name: "Basith", username: "basith", role: "Koordinator Vendor" },
  { name: "Humam", username: "humam", role: "Koordinator Vendor" },
  { name: "Fatma", username: "fatma", role: "Admin Produksi" },
  { name: "Said", username: "said", role: "Sales" },
  { name: "Fikri", username: "fikri", role: "Sales" },
  { name: "Aiman", username: "aiman", role: "Produksi Internal" },
  { name: "Simo", username: "simo", role: "Produksi Internal" },
  { name: "Finance", username: "finance", role: "Finance" },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL tidak ditemukan. Isi .env.local dulu.");
    process.exit(1);
  }
  const db = drizzle(neon(url), { schema });

  for (const r of ROLES) {
    const [role] = await db
      .insert(schema.roles)
      .values({ name: r.name })
      .onConflictDoNothing({ target: schema.roles.name })
      .returning();
    const roleId =
      role?.id ??
      (await db.select().from(schema.roles)).find((x) => x.name === r.name)!.id;
    await db
      .insert(schema.permissions)
      .values(
        MODULES.map((module) => ({
          roleId,
          module,
          level: (r.matrix[module] ?? "none") as Level,
        })),
      )
      .onConflictDoNothing({
        target: [schema.permissions.roleId, schema.permissions.module],
      });
  }

  const passwordHash = await bcrypt.hash(PASSWORD_AWAL, 10);
  for (const u of USERS) {
    await db
      .insert(schema.users)
      .values({ ...u, passwordHash, active: true })
      .onConflictDoNothing({ target: schema.users.username });
  }

  const [roles, perms, users] = await Promise.all([
    db.select().from(schema.roles),
    db.select().from(schema.permissions),
    db.select().from(schema.users),
  ]);
  console.log(
    `OK — seed login: ${roles.length} role, ${perms.length} baris matriks, ${users.length} pengguna.`,
  );
}

main().catch((err) => {
  console.error("Gagal seed pengguna:", err);
  process.exit(1);
});
