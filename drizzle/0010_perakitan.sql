-- Tahap Perakitan (Amir 2026-12-26): urutan Cetak -> Finishing Cetak
-- -> Pond -> Perakitan (pengeleman/pemasangan box) -> QC & Packing ->
-- Pengiriman. Aditif + idempoten: kolom baru, kelompok master diisi
-- dari nama, kepingan lem dipindah finishing_plan -> perakitan_plan,
-- PO lama selected_stages kosong (lengkap lama) dipetakan eksplisit
-- supaya tidak tiba-tiba wajib Perakitan bila tak ada kepingan/stage
-- perakitan, nomor pipeline_stage/stage events digeser ke nomor baru
-- (Perakitan 7, QC 8, Pengiriman 9, Selesai 10). Transformasi sekali
-- jalan dijaga marker settings migration_0010_perakitan supaya rerun
-- sesudah PO baru tidak menggeser/mengubah PO baru.
ALTER TABLE pos ADD COLUMN IF NOT EXISTS perakitan_plan text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE processes ADD COLUMN IF NOT EXISTS kelompok text NOT NULL DEFAULT '';
--> statement-breakpoint
-- Isi kelompok dari nama hanya bila kosong (perubahan admin di master
-- tidak tertimpa rerun). Steaching bawaan Finishing Cetak; bisa
-- dipindah ke Perakitan dari Data Master bila pengeleman.
UPDATE processes SET kelompok = CASE
  WHEN lower(trim(name)) = 'cetak' THEN 'cetak'
  WHEN lower(trim(name)) = 'pond' THEN 'pond'
  WHEN lower(trim(name)) IN ('lem box', 'lem samping', 'lem hangtag', 'lem manual', 'vendor packing') THEN 'perakitan'
  WHEN lower(trim(name)) IN ('rajang', 'potong mika', 'pengerajin pisau') THEN 'lainnya'
  WHEN lower(trim(name)) LIKE 'pisau pond%' THEN 'lainnya'
  ELSE 'finishing'
END
WHERE kelompok = '';
--> statement-breakpoint
DO $$
DECLARE
  r record;
  fin_items text[];
  per_items text[];
  moved text[];
  kept text[];
  item text;
  has_perakitan boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM settings WHERE key = 'migration_0010_perakitan') THEN
    RETURN;
  END IF;

  FOR r IN SELECT id, finishing_plan, perakitan_plan, selected_stages FROM pos LOOP
    -- Baca rencana kepingan: JSON array (format kini) atau titik koma (lama).
    IF r.finishing_plan LIKE '[%' THEN
      SELECT COALESCE(array_agg(x ORDER BY ord), '{}') INTO fin_items
      FROM jsonb_array_elements_text(r.finishing_plan::jsonb) WITH ORDINALITY AS t(x, ord);
    ELSIF trim(r.finishing_plan) = '' THEN
      fin_items := '{}';
    ELSE
      fin_items := string_to_array(r.finishing_plan, ';');
    END IF;
    IF r.perakitan_plan LIKE '[%' THEN
      SELECT COALESCE(array_agg(x ORDER BY ord), '{}') INTO per_items
      FROM jsonb_array_elements_text(r.perakitan_plan::jsonb) WITH ORDINALITY AS t(x, ord);
    ELSIF trim(r.perakitan_plan) = '' THEN
      per_items := '{}';
    ELSE
      per_items := string_to_array(r.perakitan_plan, ';');
    END IF;

    -- Pindahkan kepingan kelompok perakitan (nama lem/packing atau
    -- kelompok master perakitan) dari finishing ke perakitan,
    -- urutan + kepingan dobel yang direncanakan dipertahankan.
    moved := '{}';
    kept := '{}';
    FOREACH item IN ARRAY COALESCE(fin_items, '{}') LOOP
      item := trim(item);
      IF item = '' THEN
        CONTINUE;
      END IF;
      IF lower(item) IN ('lem box', 'lem samping', 'lem hangtag', 'lem manual', 'vendor packing')
         OR EXISTS (SELECT 1 FROM processes p WHERE lower(p.name) = lower(item) AND p.kelompok = 'perakitan') THEN
        moved := moved || item;
      ELSE
        kept := kept || item;
      END IF;
    END LOOP;
    per_items := COALESCE(per_items, '{}') || moved;

    UPDATE pos SET
      finishing_plan = CASE WHEN cardinality(kept) = 0 THEN '' ELSE to_jsonb(kept)::text END,
      perakitan_plan = CASE WHEN cardinality(per_items) = 0 THEN '' ELSE to_jsonb(per_items)::text END
    WHERE id = r.id;

    -- PO lama: punya perakitan bila ada kepingan perakitan atau baris
    -- tahap vendor kelompok perakitan (mis. SO-2026-114 Lem Box).
    has_perakitan := cardinality(per_items) > 0 OR EXISTS (
      SELECT 1 FROM po_stages s JOIN processes p ON p.id = s.process_id
      WHERE s.po_id = r.id
        AND (p.kelompok = 'perakitan'
             OR lower(p.name) IN ('lem box', 'lem samping', 'lem hangtag', 'lem manual', 'vendor packing'))
    );

    IF trim(r.selected_stages) = '' THEN
      -- Lengkap lama dipetakan eksplisit: tanpa kepingan/stage
      -- perakitan tidak tiba-tiba wajib Perakitan.
      UPDATE pos SET selected_stages = CASE WHEN has_perakitan
        THEN 'cek-bahan,desain,cetak,finishing,pond,perakitan,qc-packing,pengiriman'
        ELSE 'cek-bahan,desain,cetak,finishing,pond,qc-packing,pengiriman'
      END WHERE id = r.id;
    ELSIF trim(r.selected_stages) <> '-' AND has_perakitan
          AND r.selected_stages NOT LIKE '%perakitan%' THEN
      UPDATE pos SET selected_stages = CASE
        WHEN r.selected_stages LIKE '%qc-packing%'
          THEN replace(r.selected_stages, 'qc-packing', 'perakitan,qc-packing')
        ELSE r.selected_stages || ',perakitan'
      END WHERE id = r.id;
    END IF;
  END LOOP;

  -- Nomor tahapan tersimpan: QC lama 7 -> 8, Pengiriman 8 -> 9,
  -- Selesai 9 -> 10. Tahap dihitung ulang aplikasi dari data PO,
  -- ini menyamakan nilai tersimpan. Sekali saja (marker di bawah).
  UPDATE pos SET pipeline_stage = pipeline_stage + 1 WHERE pipeline_stage >= 7;
END $$;
--> statement-breakpoint
-- Stage events: petakan dari stage_key (nomor lama tidak konsisten),
-- kunci lama disamakan ke kunci baru. Idempoten (target tetap).
UPDATE po_stage_events SET stage = CASE stage_key
  WHEN 'po' THEN 1
  WHEN 'cek-bahan' THEN 2
  WHEN 'bahan' THEN 2
  WHEN 'desain' THEN 3
  WHEN 'cetak' THEN 4
  WHEN 'finishing' THEN 5
  WHEN 'pond' THEN 6
  WHEN 'perakitan' THEN 7
  WHEN 'qc' THEN 8
  WHEN 'qc-packing' THEN 8
  WHEN 'kirim' THEN 9
  WHEN 'pengiriman' THEN 9
  WHEN 'selesai' THEN 10
  ELSE stage
END,
stage_key = CASE stage_key
  WHEN 'bahan' THEN 'cek-bahan'
  WHEN 'qc' THEN 'qc-packing'
  WHEN 'kirim' THEN 'pengiriman'
  ELSE stage_key
END
WHERE stage_key IN ('po', 'cek-bahan', 'bahan', 'desain', 'cetak', 'finishing', 'pond', 'perakitan', 'qc', 'qc-packing', 'kirim', 'pengiriman', 'selesai');
--> statement-breakpoint
INSERT INTO settings (key, value) VALUES ('migration_0010_perakitan', '2026-12-26 tahap Perakitan: perakitan_plan + processes.kelompok + petakan PO lama')
ON CONFLICT (key) DO NOTHING;
