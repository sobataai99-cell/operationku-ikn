-- Paket papan pantau + BOM (Amir 2026-12-24).
-- BOM per PO, posisi stok per bahan, status purchasing satu data,
-- invoice vendor anti-dobel + sumber, log sinkron per jenis.
-- Idempoten: aman dijalankan ulang, data contoh/test tidak dirusak.
ALTER TABLE "pos" ADD COLUMN IF NOT EXISTS "purchasing_status" text DEFAULT 'belum_dipesan' NOT NULL;
--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN IF NOT EXISTS "purchasing_at" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN IF NOT EXISTS "purchasing_by" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN IF NOT EXISTS "bom_acc_at" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN IF NOT EXISTS "bom_acc_by" text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "po_bom_items" (
  "id" serial PRIMARY KEY NOT NULL,
  "po_id" text NOT NULL REFERENCES "pos"("id"),
  "material_id" integer NOT NULL REFERENCES "materials"("id"),
  "qty" integer NOT NULL,
  "unit" text DEFAULT 'lembar' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "po_bom_items_po_material_unique" ON "po_bom_items" ("po_id", "material_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "material_stock_positions" (
  "id" serial PRIMARY KEY NOT NULL,
  "material_id" integer NOT NULL REFERENCES "materials"("id"),
  "vendor_id" integer REFERENCES "vendors"("id"),
  "position_key" text NOT NULL,
  "qty" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "material_stock_positions_unique" ON "material_stock_positions" ("material_id", "position_key");
--> statement-breakpoint
ALTER TABLE "vendor_invoices" ADD COLUMN IF NOT EXISTS "process_name" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "vendor_invoices" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'manual' NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "vendor_invoices_invoice_no_unique" ON "vendor_invoices" ("invoice_no");
--> statement-breakpoint
ALTER TABLE "sync_log" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'po' NOT NULL;
--> statement-breakpoint
-- Posisi Di Vendor dari sisa titipan yang sudah tercatat (satu saldo per vendor).
INSERT INTO "material_stock_positions" ("material_id", "vendor_id", "position_key", "qty")
SELECT c."material_id", c."vendor_id", 'vendor:' || c."vendor_id",
       GREATEST(SUM(c."qty_titip" - c."qty_terpakai"), 0)
FROM "consignments" c
GROUP BY c."material_id", c."vendor_id"
ON CONFLICT ("material_id", "position_key") DO NOTHING;
--> statement-breakpoint
-- Posisi Gudang = total stok universal dikurangi sisa di vendor.
INSERT INTO "material_stock_positions" ("material_id", "vendor_id", "position_key", "qty")
SELECT m."id", NULL, 'gudang',
       GREATEST(m."qty_on_hand" - COALESCE((SELECT SUM(p."qty") FROM "material_stock_positions" p WHERE p."material_id" = m."id" AND p."position_key" <> 'gudang'), 0), 0)
FROM "materials" m
ON CONFLICT ("material_id", "position_key") DO NOTHING;
--> statement-breakpoint
-- BOM awal PO lama yang bahannya sudah siap: dari pemakaian bahan tercatat.
INSERT INTO "po_bom_items" ("po_id", "material_id", "qty", "unit")
SELECT u."po_id", u."material_id", SUM(u."qty"), COALESCE(MAX(m."unit"), 'lembar')
FROM "material_usages" u
JOIN "materials" m ON m."id" = u."material_id"
JOIN "pos" p ON p."id" = u."po_id"
WHERE p."material_status" IN ('siap', 'dititipkan')
GROUP BY u."po_id", u."material_id"
ON CONFLICT ("po_id", "material_id") DO NOTHING;
--> statement-breakpoint
-- Status purchasing PO lama yang bahannya sudah siap.
UPDATE "pos" SET "purchasing_status" = 'siap'
WHERE "material_status" IN ('siap', 'dititipkan') AND "purchasing_status" = 'belum_dipesan';
--> statement-breakpoint
-- Tahapan tersimpan diselaraskan kasar ke rangkaian baru
-- (hitungan aplikasi dari data PO adalah yang berwenang).
UPDATE "pos" SET "pipeline_stage" = CASE
  WHEN "packing_status" = 'diterima' OR "received_at" <> '' THEN 9
  WHEN "packing_status" IN ('terjadwal', 'surat_jalan', 'terkirim') THEN 8
  WHEN "qc_status" = 'lolos' THEN 7
  WHEN "material_status" NOT IN ('siap', 'dititipkan') THEN 2
  WHEN "spk_no" = '' THEN 3
  ELSE "pipeline_stage"
END;
