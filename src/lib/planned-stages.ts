import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  computePipelineStage,
  defaultProcessGroup,
  isCetakProcess,
  isFinishingProcess,
  isPerakitanProcess,
  isPondProcess,
  parseFinishingPlan,
  parsePerakitanPlan,
  parseSelectedStages,
  processStageKey,
  processStageNumber,
} from "./pipeline";

/**
 * Tahap vendor rencana sejak PO (Amir 2026-12-26): tahapan sudah
 * diketahui sejak Input PO, Koordinator Vendor tinggal
 * mendistribusikan proses tercentang itu ke vendor mana.
 * ensurePlannedStages membuat baris po_stages vendor kosong
 * (status belum_vendor) untuk Cetak, tiap kepingan finishingPlan,
 * Pond, dan tiap kepingan perakitanPlan yang dicentang — hanya yang
 * belum ada baris prosesnya (kepingan dihitung per nama proses,
 * kepingan dobel tetap dobel).
 * Idempoten: dipanggil berkali-kali tidak membuat baris dobel.
 * Dipanggil dari loadPoDetail (PO belum selesai), dari aksi
 * distribusi, dan boleh dipanggil halaman server sebelum load.
 */

export type PlannedStagesResult = {
  /** Jumlah baris rencana yang baru dibuat pada panggilan ini. */
  created: number;
  /** Id semua baris tahap vendor PO sesudah ensure, urut seq. */
  stageIds: number[];
};

const EMPTY: PlannedStagesResult = { created: 0, stageIds: [] };

export async function ensurePlannedStages(
  poId: string,
  knownPo?: typeof schema.pos.$inferSelect,
): Promise<PlannedStagesResult> {
  if (!db || !poId) return EMPTY;
  const po =
    knownPo ??
    (await db.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1))[0];
  if (!po) return EMPTY;
  const stageRows = await db
    .select({ stage: schema.poStages, processName: schema.processes.name })
    .from(schema.poStages)
    .leftJoin(schema.processes, eq(schema.poStages.processId, schema.processes.id))
    .where(eq(schema.poStages.poId, poId))
    .orderBy(asc(schema.poStages.seq));
  const stages = stageRows.map((x) => x.stage);
  // PO selesai/terkirim tidak dibuatkan rencana baru.
  if (po.status === "selesai" || po.packingStatus === "diterima" || po.receivedAt) {
    return { created: 0, stageIds: stages.map((x) => x.id) };
  }

  const selected = new Set(parseSelectedStages(po.selectedStages));
  const plan = parseFinishingPlan(po.finishingPlan);
  const planPerakitan = parsePerakitanPlan(po.perakitanPlan);
  const wanted: string[] = [];
  if (selected.has(4)) wanted.push("Cetak");
  if (selected.has(5)) wanted.push(...plan);
  if (selected.has(6)) wanted.push("Pond");
  if (selected.has(7)) wanted.push(...planPerakitan);
  if (wanted.length === 0) return { created: 0, stageIds: stages.map((x) => x.id) };

  // Hitung baris yang sudah ada per nama proses (kepingan per nama,
  // kepingan rencana yang sama dua kali butuh dua baris).
  const existingCount = new Map<string, number>();
  for (const row of stageRows) {
    const key = (row.processName ?? "").toLowerCase();
    if (key) existingCount.set(key, (existingCount.get(key) ?? 0) + 1);
  }
  const wantedCount = new Map<string, number>();
  for (const name of wanted) {
    const key = name.toLowerCase();
    wantedCount.set(key, (wantedCount.get(key) ?? 0) + 1);
  }
  const missing = [...wantedCount.entries()].some(
    ([key, n]) => (existingCount.get(key) ?? 0) < n,
  );
  if (!missing) return { created: 0, stageIds: stages.map((x) => x.id) };

  const procs = await db.select().from(schema.processes);
  const procByName = new Map(procs.map((p) => [p.name.toLowerCase(), p]));

  // Urutan seq baris baru: cetak < finishing < pond < perakitan
  // (urutan rencana), sesudah seq terbesar yang sudah ada.
  let seq = stages.reduce((m, s) => Math.max(m, s.seq), 0);
  const seen = new Map<string, number>();
  let created = 0;
  for (const name of wanted) {
    const key = name.toLowerCase();
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    if (nth <= (existingCount.get(key) ?? 0)) continue;
    let proc = procByName.get(key);
    if (!proc) {
      // Proses rencana harus ada barisnya; daftarkan ke Jenis Proses
      // bila belum ada (mis. rencana dari impor lama).
      const inserted = await db
        .insert(schema.processes)
        .values({ name, kelompok: defaultProcessGroup(name) })
        .onConflictDoNothing()
        .returning();
      proc = inserted[0] ?? (await db.select().from(schema.processes)).find(
        (p) => p.name.toLowerCase() === key,
      );
      if (!proc) continue;
      procByName.set(key, proc);
    }
    seq += 1;
    await db.insert(schema.poStages).values({
      poId,
      seq,
      processId: proc.id,
      vendorId: null,
      status: "belum_vendor",
      qtyIn: po.qty,
    });
    created += 1;
  }

  const after = await db
    .select({ id: schema.poStages.id })
    .from(schema.poStages)
    .where(eq(schema.poStages.poId, poId))
    .orderBy(asc(schema.poStages.seq));
  return { created, stageIds: after.map((x) => x.id) };
}

/** Hitung ulang pipeline_stage PO dari keadaan terbaru lalu simpan. */
export async function refreshPipelineStageDb(poId: string): Promise<number> {
  if (!db) return 0;
  const poRows = await db.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  const po = poRows[0];
  if (!po) return 0;
  const [stages, procs] = await Promise.all([
    db.select().from(schema.poStages).where(eq(schema.poStages.poId, poId)),
    db.select().from(schema.processes),
  ]);
  const stage = computePipelineStage(
    po,
    stages.map((s) => {
      const proc = procs.find((p) => p.id === s.processId);
      return { process: proc?.name ?? "", status: s.status, kelompok: proc?.kelompok ?? "" };
    }),
  );
  if (stage !== po.pipelineStage) {
    await db.update(schema.pos).set({ pipelineStage: stage }).where(eq(schema.pos.id, poId));
  }
  return stage;
}

export type VendorOption = {
  id: number;
  name: string;
  process: string;
  /** Kelompok proses master (cetak/finishing/pond/perakitan/lainnya). */
  kelompok: string;
  /** Bintang 5 untuk proses ini — selalu di urutan atas. */
  starred: boolean;
};

/**
 * Pilihan vendor per proses untuk pop-up Tentukan Vendor:
 * hanya vendor aktif yang bisa proses itu, berbintang di atas,
 * lalu urut nama.
 */
export async function loadVendorOptions(processName?: string): Promise<VendorOption[]> {
  if (!db) return [];
  try {
    const [vends, procs, links] = await Promise.all([
      db.select().from(schema.vendors),
      db.select().from(schema.processes),
      db.select().from(schema.vendorProcesses),
    ]);
    const wanted = processName?.trim().toLowerCase();
    const out: VendorOption[] = [];
    for (const link of links) {
      const vendor = vends.find((v) => v.id === link.vendorId);
      const proc = procs.find((p) => p.id === link.processId);
      if (!vendor?.active || !proc?.active) continue;
      if (wanted && proc.name.toLowerCase() !== wanted) continue;
      out.push({ id: vendor.id, name: vendor.name, process: proc.name, kelompok: proc.kelompok, starred: link.starred });
    }
    return out.sort(
      (a, b) =>
        Number(b.starred) - Number(a.starred) ||
        a.name.localeCompare(b.name, "id") ||
        a.process.localeCompare(b.process, "id"),
    );
  } catch {
    return [];
  }
}

/** Pilihan vendor dikelompokkan per nama proses (berbintang di atas). */
export async function loadVendorOptionsByProcess(): Promise<Record<string, VendorOption[]>> {
  const all = await loadVendorOptions();
  const out: Record<string, VendorOption[]> = {};
  for (const opt of all) {
    (out[opt.process] ??= []).push(opt);
  }
  return out;
}

/** Nomor tahapan pipeline satu proses vendor (kelompok master). */
export const vendorStageNumber = processStageNumber;
export const vendorStageKey = processStageKey;

export { isCetakProcess, isFinishingProcess, isPerakitanProcess, isPondProcess };
