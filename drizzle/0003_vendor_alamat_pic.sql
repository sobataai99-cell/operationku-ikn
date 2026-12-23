ALTER TABLE "vendors" ADD COLUMN "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "pic_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "pic_phone" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Kontak lama dipetakan: yang isinya nomor telepon jadi No PIC,
-- sisanya jadi Nama PIC. Kolom contact sendiri tidak dihapus.
UPDATE "vendors" SET "pic_phone" = "contact"
WHERE "contact" <> '' AND "contact" ~ '^[+0-9][0-9 .()/-]*$'
  AND length(regexp_replace("contact", '\D', '', 'g')) >= 6;--> statement-breakpoint
UPDATE "vendors" SET "pic_name" = "contact"
WHERE "contact" <> '' AND "pic_phone" = '';
