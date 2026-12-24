-- Pesan bahan dan ACC paralel (Amir 2026-12-24): ACC tidak menunggu
-- stok cukup; yang terpotong dari stok dicatat per baris BOM,
-- kekurangannya = qty - deducted_qty dan tetap terpantau sampai
-- bahan datang tercatat (Bahan Masuk mengalokasikan ke kekurangan).
ALTER TABLE po_bom_items ADD COLUMN IF NOT EXISTS deducted_qty integer NOT NULL DEFAULT 0;
--> statement-breakpoint
-- PO lama yang bahannya sudah ACC/siap: BOM dianggap sudah terpotong
-- penuh supaya tidak muncul kekurangan palsu.
UPDATE po_bom_items b SET deducted_qty = b.qty
FROM pos p WHERE p.id = b.po_id AND p.material_status IN ('siap','dititipkan') AND b.deducted_qty = 0;
