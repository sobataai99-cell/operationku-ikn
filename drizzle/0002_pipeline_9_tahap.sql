CREATE TABLE "po_stage_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"po_id" text NOT NULL,
	"stage" integer NOT NULL,
	"stage_key" text NOT NULL,
	"event" text NOT NULL,
	"from_value" text DEFAULT '' NOT NULL,
	"to_value" text DEFAULT '' NOT NULL,
	"actor_name" text DEFAULT '' NOT NULL,
	"actor_role" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "pipeline_stage" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "design_acc_customer_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "design_acc_customer_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "design_acc_print_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "design_acc_print_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "spk_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "spk_issued_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "spk_issued_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "material_status" text DEFAULT 'cek_stok' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "material_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_officer_username" text DEFAULT 'humam' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_officer_name" text DEFAULT 'Humam' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_status" text DEFAULT 'menunggu' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_pass_qty" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_reject_qty" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_reject_decision" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "qc_reject_target" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "packing_status" text DEFAULT 'belum' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "delivery_note_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "delivery_note_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "shipped_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "received_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "received_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "receiver_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "hpp_validated_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "hpp_validated_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "invoice_status" text DEFAULT 'belum' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "customer_invoice_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "invoice_issued_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "paid_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "complaint" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos" ADD COLUMN "closed_at" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "po_stage_events" ADD CONSTRAINT "po_stage_events_po_id_pos_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."pos"("id") ON DELETE no action ON UPDATE no action;