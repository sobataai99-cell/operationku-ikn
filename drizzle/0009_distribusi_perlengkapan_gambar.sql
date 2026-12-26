-- Distribusi vendor sejak PO + perlengkapan cetak + gambar kerja
-- (pratinjau papan pantau, 2026-12-26). Aditif & idempoten: aman
-- dijalankan ulang dan kode lama tetap jalan sesudah migrasi ini.
--
-- 1) Tahap vendor boleh belum ditentukan vendornya sejak Input PO:
--    po_stages.vendor_id boleh kosong, status 'belum_vendor'.
--    Kendala vendor + perkiraan selesai kendala dicatat per tahap.
ALTER TABLE po_stages ALTER COLUMN vendor_id DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE po_stages ADD COLUMN IF NOT EXISTS kendala text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE po_stages ADD COLUMN IF NOT EXISTS kendala_eta text NOT NULL DEFAULT '';
--> statement-breakpoint
-- 2) Tabel pisau_pond menjadi master Perlengkapan Cetak umum
--    (Pisau Pond, Plat, Film, Klise, dst): kolom jenis + nama
--    perlengkapan digabung spek (ukuran + pelanggan) bila belum ada
--    di nama, supaya pilihan perlengkapan terbaca lengkap.
ALTER TABLE pisau_pond ADD COLUMN IF NOT EXISTS jenis text NOT NULL DEFAULT 'Pisau Pond';
--> statement-breakpoint
UPDATE pisau_pond
SET name = trim(both ' •' from concat_ws(
  ' • ',
  NULLIF(trim(name), ''),
  CASE
    WHEN trim(size) <> '' AND position(lower(trim(size)) in lower(name)) = 0
    THEN trim(size)
  END,
  CASE
    WHEN trim(customer) <> '' AND position(lower(trim(customer)) in lower(name)) = 0
    THEN trim(customer)
  END
))
WHERE
  (trim(size) <> '' AND position(lower(trim(size)) in lower(name)) = 0)
  OR (trim(customer) <> '' AND position(lower(trim(customer)) in lower(name)) = 0);
--> statement-breakpoint
-- 3) Perlengkapan yang dipakai satu tahap vendor PO. Posisi fisik
--    perlengkapan (pisau_pond.vendor_id) langsung pindah ke vendor
--    tujuan saat ditentukan; status 'menunggu' = badge Menunggu
--    perlengkapan sampai ditandai Sudah sampai ('sudah').
CREATE TABLE IF NOT EXISTS stage_equipment (
  id serial PRIMARY KEY,
  stage_id integer NOT NULL REFERENCES po_stages(id),
  equipment_id integer NOT NULL REFERENCES pisau_pond(id),
  po_id text NOT NULL REFERENCES pos(id),
  status text NOT NULL DEFAULT 'menunggu',
  from_vendor_id integer REFERENCES vendors(id),
  to_vendor_id integer REFERENCES vendors(id),
  arrived_at timestamptz,
  arrived_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stage_equipment_stage_equipment_unique UNIQUE (stage_id, equipment_id),
  CONSTRAINT stage_equipment_status_check CHECK (status IN ('menunggu', 'sudah'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stage_equipment_equipment_idx ON stage_equipment (equipment_id, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stage_equipment_po_idx ON stage_equipment (po_id);
--> statement-breakpoint
-- 4) Gambar kerja nempel ke PO, berversi (unggah ulang = versi baru,
--    versi lama tetap tersimpan). File disimpan base64 di Neon
--    (JPG/PNG/PDF maks 10 MB, divalidasi server) — tanpa layanan
--    penyimpanan berbayar baru.
CREATE TABLE IF NOT EXISTS gambar_kerja (
  id serial PRIMARY KEY,
  po_id text NOT NULL REFERENCES pos(id),
  version integer NOT NULL,
  filename text NOT NULL DEFAULT '',
  mime text NOT NULL DEFAULT '',
  size integer NOT NULL DEFAULT 0,
  data_base64 text NOT NULL DEFAULT '',
  uploaded_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gambar_kerja_po_version_unique UNIQUE (po_id, version)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS gambar_kerja_po_idx ON gambar_kerja (po_id, version DESC);
