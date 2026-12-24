-- Pipeline disesuaikan sejak PO (Amir 2026-12-24 malam): centangan
-- tahapan yang dilalui + rencana kepingan finishing (1-5 proses).
-- Aditif & idempoten; PO lama kosong = tahapan lengkap seperti sekarang.
ALTER TABLE pos ADD COLUMN IF NOT EXISTS selected_stages text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE pos ADD COLUMN IF NOT EXISTS finishing_plan text NOT NULL DEFAULT '';
