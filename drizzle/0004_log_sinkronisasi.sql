CREATE TABLE "sync_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"po_count" integer DEFAULT 0 NOT NULL,
	"last_po_no" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"actor" text DEFAULT '' NOT NULL
);
