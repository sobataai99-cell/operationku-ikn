/**
 * Backfill satu baris log sinkron manual (Amir 2026-12-24).
 *
 * Upload templat Amir (CONTOH-002 s.d. CONTOH-005) terjadi sebelum tabel
 * sync_log ada, jadi keterangannya masih "belum pernah sinkron" padahal
 * PO-nya sudah masuk. Baris log ditulis dari riwayat kejadian tahap 1
 * yang tercatat di po_stage_events — waktu kejadian terakhir, jumlah PO,
 * nomor PO terakhir, dan nama pengimpornya persis dari riwayat, tidak
 * dikarang. Idempoten: bila baris backfill sudah ada, tidak ditulis lagi.
 * Cara pakai: npx tsx --env-file=.env.local scripts/backfill-sync-log.ts
 */
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";

config({ path: ".env.local" });

const PO_IDS = ["CONTOH-002", "CONTOH-003", "CONTOH-004", "CONTOH-005"];
const NOTE = "sinkron manual (upload templat)";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL tidak ada");
  const sql = neon(url);

  const existing = await sql`
    SELECT id FROM sync_log
    WHERE source = 'impor-file' AND last_po_no = ${PO_IDS[PO_IDS.length - 1]} AND note = ${NOTE}
    LIMIT 1`;
  if (existing.length > 0) {
    console.log("Baris backfill sudah ada (id", existing[0].id, ") — dilewati.");
    return;
  }

  // Kejadian tahap 1 (PO tercatat dari impor templat) untuk keempat PO.
  const events = await sql`
    SELECT po_id, actor_name, created_at
    FROM po_stage_events
    WHERE po_id = ANY(${PO_IDS}) AND stage = 1
      AND event LIKE 'PO tercatat dari impor templat%'
    ORDER BY created_at, id`;
  if (events.length === 0) {
    console.log("Riwayat kejadian impor templat tidak ketemu — log TIDAK dibuat.");
    return;
  }

  const last = events[events.length - 1];
  // created_at timestamp tanpa zona, tersimpan GMT — jadikan instant UTC.
  const syncedAt =
    last.created_at instanceof Date
      ? last.created_at
      : new Date(`${String(last.created_at).replace(" ", "T")}Z`);
  const poCount = new Set(events.map((e) => e.po_id)).size;

  const inserted = await sql`
    INSERT INTO sync_log (source, synced_at, po_count, last_po_no, note, actor)
    VALUES ('impor-file', ${syncedAt.toISOString()}, ${poCount}, ${last.po_id}, ${NOTE}, ${last.actor_name})
    RETURNING id, source, synced_at, po_count, last_po_no, note, actor`;
  console.log("Backfill tertulis:", JSON.stringify(inserted[0]));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
