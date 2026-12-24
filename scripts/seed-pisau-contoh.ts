/**
 * Contoh pisau pond (ditandai contoh) supaya halaman Pisau Pond tidak
 * kosong sebelum data asli IKN masuk. Idempoten: hanya mengisi bila
 * tabel pisau_pond masih kosong.
 * Cara pakai: npx tsx --env-file=.env.local scripts/seed-pisau-contoh.ts
 */
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL tidak ditemukan. Isi .env.local dulu.");
    process.exit(1);
  }
  const sql = neon(url);
  const existing = await sql`SELECT count(*)::int AS n FROM pisau_pond`;
  if (existing[0].n > 0) {
    console.log(`pisau_pond sudah berisi ${existing[0].n} baris — contoh tidak ditambah.`);
    return;
  }
  const contoh: { sku: string; name: string; customer: string; size: string; condition: string; vendor: string | null }[] = [
    { sku: "PP-001", name: "Pisau Box Kopi 250gr", customer: "Contoh pelanggan", size: "30 x 40 cm", condition: "baik", vendor: "Dasa 157" },
    { sku: "PP-002", name: "Pisau Box Teh Melati 100gr", customer: "Contoh pelanggan", size: "25 x 35 cm", condition: "baik", vendor: null },
    { sku: "PP-003", name: "Pisau Box Kue Lipat", customer: "Contoh pelanggan", size: "32 x 45 cm", condition: "perlu_servis", vendor: "Golden" },
  ];
  for (const c of contoh) {
    let vendorId: number | null = null;
    if (c.vendor) {
      const v = await sql`SELECT id FROM vendors WHERE name = ${c.vendor} LIMIT 1`;
      vendorId = v[0]?.id ?? null;
    }
    const inserted = await sql`
      INSERT INTO pisau_pond (sku, name, customer, size, condition, vendor_id, note, is_example)
      VALUES (${c.sku}, ${c.name}, ${c.customer}, ${c.size}, ${c.condition}, ${vendorId}, 'Data contoh — ganti dengan pisau asli IKN', true)
      RETURNING id`;
    await sql`
      INSERT INTO pisau_pond_moves (pisau_id, from_vendor_id, to_vendor_id, note, actor_name, actor_role)
      VALUES (${inserted[0].id}, ${vendorId}, ${vendorId},
        ${`Pisau terdaftar — posisi awal ${c.vendor ? `Di Vendor ${c.vendor}` : "Gudang"} (contoh)`},
        'Sistem', 'Data contoh')`;
  }
  console.log(`OK — ${contoh.length} pisau contoh ditambahkan (bertanda contoh).`);
}

main().catch((err) => {
  console.error("Gagal seed pisau contoh:", err);
  process.exit(1);
});
