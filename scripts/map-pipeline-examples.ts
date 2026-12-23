/**
 * Pemetaan PO contoh/lama ke pipeline 9 tahap (tahap 2 swimlane).
 * Idempoten: PO yang sudah punya nomor SPK tidak diubah; riwayat hanya
 * dibuat bila belum ada. PO yang tahap vendornya sudah berjalan diisi
 * ACC/SPK/kesiapan bahan seperlunya supaya gerbang baru tidak mengunci
 * pekerjaan yang sudah jalan. Jalankan:
 *   npx tsx --env-file=.env.local scripts/map-pipeline-examples.ts
 */
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";

config({ path: ".env.local" });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL tidak ditemukan.");
  process.exit(1);
}
const sql = neon(url);

type PoRow = {
  id: string;
  status: string;
  po_date: string;
  ship_date: string;
  qty: number;
  customer: string;
  spk_no: string;
  is_example: boolean;
};

async function nextSpk(monthKey: string, used: Set<string>): Promise<string> {
  let n = 1;
  let candidate = "";
  do {
    candidate = `SPK/IKN/${monthKey}/${String(n).padStart(3, "0")}`;
    n++;
  } while (used.has(candidate));
  used.add(candidate);
  return candidate;
}

async function main() {
  const pos = (await sql`SELECT id, status, po_date, ship_date, qty, customer, spk_no, is_example FROM pos ORDER BY po_date, id`) as PoRow[];
  const used = new Set(pos.map((p) => p.spk_no).filter(Boolean));
  let mapped = 0;

  for (const po of pos) {
    const stages = (await sql`
      SELECT s.status, pr.name AS process, s.date_in, s.date_out
      FROM po_stages s JOIN processes pr ON pr.id = s.process_id
      WHERE s.po_id = ${po.id} ORDER BY s.seq`) as { status: string; process: string; date_in: string; date_out: string }[];
    if (po.spk_no) continue;
    if (stages.length === 0 && po.status === "berjalan") continue; // PO baru: mulai dari desain

    const poDate = po.po_date || "2026-12-01";
    const monthKey = poDate.slice(0, 7).replace("-", "/");
    const spkNo = await nextSpk(monthKey, used);
    const firstIn = stages.map((s) => s.date_in).filter(Boolean).sort()[0] || poDate;
    const shipped = po.status === "terkirim";
    const allVendorDone = stages.length > 0 && stages.every((s) => s.status === "selesai" || s.status === "lanjut");
    const cetakOpen = stages.some((s) => s.process.toLowerCase() === "cetak" && s.status !== "selesai" && s.status !== "lanjut");
    const finishingOpen = stages.some((s) => s.process.toLowerCase() !== "cetak" && s.status !== "selesai" && s.status !== "lanjut");
    const stage = shipped ? 8 : cetakOpen ? 4 : finishingOpen ? 5 : allVendorDone ? 6 : 4;
    const shipDate = po.ship_date || firstIn;
    const sjNo = shipped ? `SJ/IKN/${shipDate.slice(0, 7).replace("-", "/")}/001` : "";

    await sql`
      UPDATE pos SET
        pipeline_stage = ${stage},
        design_acc_customer_at = ${poDate}, design_acc_customer_by = 'Dhani',
        design_acc_print_at = ${firstIn}, design_acc_print_by = 'Dhani',
        spk_no = ${spkNo}, spk_issued_at = ${firstIn}, spk_issued_by = 'Nella',
        material_status = 'dititipkan',
        material_note = 'Pemetaan data lama/contoh',
        qc_status = ${shipped ? "lolos" : "menunggu"},
        qc_pass_qty = ${shipped ? po.qty : 0},
        qc_at = ${shipped ? shipDate : ""}, qc_by = ${shipped ? "Humam" : ""},
        packing_status = ${shipped ? "diterima" : "belum"},
        delivery_note_no = ${sjNo},
        delivery_note_at = ${shipped ? shipDate : ""},
        received_at = ${shipped ? shipDate : ""},
        receiver_name = ${shipped ? po.customer : ""}
      WHERE id = ${po.id}`;

    const existing = (await sql`SELECT id FROM po_stage_events WHERE po_id = ${po.id} LIMIT 1`) as unknown[];
    if (existing.length === 0) {
      const events: [number, string, string][] = [
        [1, "po", "PO tercatat (pemetaan data lama/contoh)"],
        [2, "desain", `ACC pelanggan & percetakan tercatat, SPK ${spkNo} terbit (pemetaan)`],
        [3, "bahan", "Bahan dititipkan ke vendor cetak (pemetaan)"],
      ];
      if (shipped) {
        events.push([6, "qc", "QC lolos (pemetaan data terkirim)"]);
        events.push([7, "kirim", `Terkirim dengan surat jalan ${sjNo}, diterima pelanggan (pemetaan)`]);
      }
      for (const [st, key, ev] of events) {
        await sql`
          INSERT INTO po_stage_events (po_id, stage, stage_key, event, actor_name, actor_role, note)
          VALUES (${po.id}, ${st}, ${key}, ${ev}, 'Sistem', 'Pemetaan data', 'Diisi otomatis saat pipeline 9 tahap dibangun')`;
      }
    }
    mapped++;
    console.log(`Dipetakan: ${po.id} → tahap ${stage}, ${spkNo}`);
  }
  console.log(`OK — ${mapped} PO dipetakan, total ${pos.length} PO.`);
}

main().catch((err) => {
  console.error("Gagal memetakan:", err instanceof Error ? err.message : err);
  process.exit(1);
});
