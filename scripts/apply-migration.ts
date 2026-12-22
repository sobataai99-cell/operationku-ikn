/**
 * Terapkan migrasi bernomor ke Neon secara manual.
 * `npx drizzle-kit migrate` dengan driver HTTP @neondatabase/serverless
 * keluar kode 0 tapi TIDAK membuat tabel. Jadi migrasi diterapkan manual
 * lewat HTTP driver, lalu dicatat di tabel jurnal drizzle.
 * Cara pakai: npx tsx --env-file=.env.local scripts/apply-migration.ts [nama-file.sql]
 * Tanpa argumen = migrasi pertama (0000). Contoh tahap login:
 *   npx tsx --env-file=.env.local scripts/apply-migration.ts 0001_login_hak_akses.sql
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";

config({ path: ".env.local" });

const MIGRATION_DIR = "drizzle";
const MIGRATION_FILE = process.argv[2] ?? "0000_sharp_lionheart.sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL tidak ditemukan. Isi .env.local dulu.");
    process.exit(1);
  }
  const path = `${MIGRATION_DIR}/${MIGRATION_FILE}`;
  if (!existsSync(path)) {
    console.error(`File migrasi tidak ditemukan: ${path}`);
    process.exit(1);
  }
  const sql = readFileSync(path, "utf8");
  const hash = createHash("sha256").update(sql).digest("hex");
  const client = neon(url);
  await client`CREATE SCHEMA IF NOT EXISTS "drizzle"`;
  await client`
    CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )`;
  const done = await client`SELECT id FROM "drizzle"."__drizzle_migrations" WHERE hash = ${hash}`;
  if (done.length > 0) {
    console.log(`Migrasi ${MIGRATION_FILE} sudah diterapkan sebelumnya. Tidak ada yang diubah.`);
    return;
  }
  const statements = sql
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const st of statements) {
    await client.query(st);
  }
  await client`INSERT INTO "drizzle"."__drizzle_migrations" (hash, created_at) VALUES (${hash}, ${Date.now()})`;
  console.log(`OK — migrasi ${MIGRATION_FILE} diterapkan (${statements.length} pernyataan).`);
}

main().catch((err) => {
  console.error("Gagal menerapkan migrasi:", err);
  process.exit(1);
});
