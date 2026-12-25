import { eq, asc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as seed from "./seed-data";
import { PROCESSES, VENDOR_PROCESS_MAP, vendorName, isStarred, uniqueVendors } from "./vendors";
import { daysBetween, daysSince } from "./format";
import { computeHpp, type HppResult } from "./hpp";
import { computePipelineStage, materialReady, parseFinishingPlan, parseSelectedStages, pipelineHolder, queueOf, EMPTY_PIPELINE, isCetakProcess, isFinishingProcess, isPondProcess, type PipelineFields, type QueueInfo } from "./pipeline";

export const STAGE_LABEL: Record<seed.StageStatus, string> = {
  dikirim: "Dikirim",
  diterima: "Diterima vendor",
  dikerjakan: "Sedang dikerjakan",
  selesai: "Selesai",
  lanjut: "Dikirim ke tahap berikutnya",
};

export const STAGE_STYLE: Record<seed.StageStatus, string> = {
  dikirim: "bg-sky-200 text-sky-950",
  diterima: "bg-amber-100 text-amber-900",
  dikerjakan: "bg-violet-200 text-violet-950",
  selesai: "bg-emerald-100 text-emerald-900",
  lanjut: "bg-emerald-700 text-white",
};

export const PO_STATUS_LABEL: Record<seed.PoStatus, string> = {
  berjalan: "Berjalan",
  selesai: "Selesai",
  terkirim: "Terkirim",
};

export type StageView = {
  id: number;
  poId: string;
  seq: number;
  process: string;
  vendor: string;
  status: seed.StageStatus;
  dateIn: string;
  dateOut: string;
  days: number | null;
  daysRunning: number | null;
  qtyIn: number;
  qtyDone: number;
  qtyReject: number;
  note: string;
  vendorNote: string;
  /** Vendor tahap ini + pisau pond terpilih (tahap Pond, 2026-12-25). */
  vendorId: number | null;
  pisauPondId: number | null;
  pisauSku: string;
};

export type BomItemView = {
  id: number;
  materialId: number;
  material: string;
  sku: string;
  qty: number;
  deductedQty: number;
  unit: string;
};

export type StockPositionView = {
  materialId: number;
  material: string;
  sku: string;
  unit: string;
  vendorId: number | null;
  vendor: string; // "" = Gudang
  positionLabel: string; // "Gudang" | "Di Vendor X"
  qty: number;
};

export type PoView = {
  id: string;
  kledoNo: string;
  customer: string;
  product: string;
  qty: number;
  unit: string;
  poDate: string;
  dueDate: string;
  shipDate: string;
  status: seed.PoStatus;
  notes: string;
  currentStage: string;
  currentVendor: string;
  totalDays: number | null;
  totalReject: number;
  stageCount: number;
  doneCount: number;
  pipelineStage: number;
  pipelineHolder: string;
  /** Antrean penanggung jawab tahap aktif (null bila selesai/lunas). */
  queue: QueueInfo | null;
  /** Tanggal masuk tahap aktif (YYYY-MM-DD) + sudah berapa hari di tahap ini. */
  stageSince: string;
  agingDays: number | null;
  /** Log perpindahan/aksi tahap paling akhir (papan pantau halaman PO). */
  lastLog: { actorName: string; actorRole: string; event: string; createdAt: string } | null;
  spkNo: string;
  materialStatus: string;
  purchasingStatus: string;
  bomItems: BomItemView[];
  /** Kekurangan bahan sesudah ACC (bahan menyusul), dari baris BOM yang sama. */
  bomShortages: { materialId: number; material: string; qty: number; unit: string }[];
  /** Tahapan yang dilalui PO ini (nomor 2-8 terpilih sejak PO). */
  selectedStages: number[];
  /** Rencana kepingan finishing sejak PO (nama proses berurutan). */
  finishingPlan: string[];
  /** Kepingan Finishing: rencana sejak PO digabung tahap vendor riil. */
  finishingChips: { process: string; vendor: string; status: string }[];
  /** Vendor tahapan berjalan sekarang (untuk "Vendor <b>nama</b>"). */
  currentVendorStage: { process: string; vendor: string; status: seed.StageStatus } | null;
  qcOfficerName: string;
  qcStatus: string;
  packingStatus: string;
  deliveryNoteNo: string;
  invoiceStatus: string;
  hppValidatedAt: string;
  hppValidatedBy: string;
};

export type PipelineDetail = PipelineFields & {
  designAccCustomerAt: string;
  designAccCustomerBy: string;
  designAccPrintAt: string;
  designAccPrintBy: string;
  spkIssuedAt: string;
  spkIssuedBy: string;
  materialNote: string;
  qcOfficerUsername: string;
  qcOfficerName: string;
  deliveryNoteNo: string;
  qcPassQty: number;
  qcRejectQty: number;
  qcReason: string;
  qcAt: string;
  qcBy: string;
  qcRejectDecision: string;
  packingNote: string;
  deliveryNoteAt: string;
  shippedBy: string;
  receivedBy: string;
  receiverName: string;
  hppValidatedBy: string;
  customerInvoiceNo: string;
  invoiceIssuedAt: string;
  paidAt: string;
  complaint: string;
  closedAt: string;
};

export type PoEventView = {
  id: number;
  stage: number;
  stageKey: string;
  event: string;
  fromValue: string;
  toValue: string;
  actorName: string;
  actorRole: string;
  note: string;
  createdAt: string;
};

export type PoDetail = PoView & {
  pipeline: PipelineDetail;
  events: PoEventView[];
  stages: StageView[];
  usages: { material: string; unit: string; vendor: string; qty: number; unitCost: number; amount: number; note: string }[];
  invoices: { invoiceNo: string; vendor: string; stageSeq: number; process: string; date: string; amount: number; status: string; note: string }[];
  hpp: HppResult;
  shippingCost: number;
  otherCost: number;
  hppNote: string;
};

export type VendorView = {
  id: number;
  name: string;
  address: string;
  picName: string;
  picPhone: string;
  processes: { name: string; starred: boolean }[];
  active: boolean;
  queue: { poId: string; kledoNo: string; product: string; process: string; status: seed.StageStatus; dateIn: string; daysRunning: number | null; qty: number; unit: string }[];
  history: { poId: string; kledoNo: string; product: string; process: string; dateIn: string; dateOut: string; days: number | null; qtyDone: number; qtyReject: number; qty: number; unit: string; invoiceAmount: number }[];
  avgDaysByProcess: { process: string; avgDays: number; count: number }[];
};

export type MaterialView = {
  id: number;
  sku: string;
  name: string;
  unit: string;
  qtyOnHand: number;
  avgCost: number;
  totalValue: number;
};

export type MovementView = {
  materialSku: string;
  material: string;
  type: "masuk" | "pakai" | "pindah";
  qty: number;
  unitCost: number;
  avgBefore: number;
  avgAfter: number;
  qtyBefore: number;
  qtyAfter: number;
  poId: string;
  date: string;
  note: string;
};

export type ConsignmentView = {
  material: string;
  unit: string;
  vendor: string;
  qtyTitip: number;
  qtyTerpakai: number;
  sisa: number;
  date: string;
  note: string;
};

function stageView(s: seed.StageSeed, id: number): StageView {
  return {
    id,
    poId: s.poId,
    seq: s.seq,
    process: s.process,
    vendor: s.vendor,
    status: s.status,
    dateIn: s.dateIn,
    dateOut: s.dateOut,
    days: daysBetween(s.dateIn, s.dateOut),
    daysRunning: s.dateOut ? null : daysSince(s.dateIn),
    qtyIn: s.qtyIn,
    qtyDone: s.qtyDone,
    qtyReject: s.qtyReject,
    note: s.note,
    vendorNote: s.vendorNote,
    vendorId: null,
    pisauPondId: null,
    pisauSku: "",
  };
}

function seedPipeline(p: seed.PoSeed): PipelineDetail {
  const shipped = p.status === "terkirim";
  return {
    ...EMPTY_PIPELINE,
    spkNo: p.id === "PO-2026-002" ? "SPK/IKN/2026/11/001" : p.id === "PO-2026-001" ? "SPK/IKN/2026/11/002" : "SPK/IKN/2026/12/001",
    materialStatus: "dititipkan",
    qcStatus: shipped ? "lolos" : "menunggu",
    packingStatus: shipped ? "diterima" : "belum",
    receivedAt: shipped ? p.shipDate : "",
    hppValidatedAt: "",
    designAccCustomerAt: p.poDate, designAccCustomerBy: "Dhani",
    designAccPrintAt: p.poDate, designAccPrintBy: "Dhani",
    spkIssuedAt: p.poDate, spkIssuedBy: "Nella",
    materialNote: "Data contoh", qcOfficerUsername: "humam", qcOfficerName: "Humam",
    deliveryNoteNo: shipped ? "SJ/IKN/2026/11/001" : "",
    qcPassQty: shipped ? p.qty : 0, qcRejectQty: 0, qcReason: "",
    qcAt: shipped ? p.shipDate : "", qcBy: shipped ? "Humam" : "",
    qcRejectDecision: "", packingNote: "",
    deliveryNoteAt: shipped ? p.shipDate : "", shippedBy: "",
    receivedBy: "", receiverName: shipped ? p.customer : "",
    hppValidatedBy: "", customerInvoiceNo: "", invoiceIssuedAt: "",
    paidAt: "", complaint: "", closedAt: "",
    qcRejectTarget: "", invoiceStatus: "belum",
  };
}

type EventLite = { stage: number; createdAt: string; actorName?: string; actorRole?: string; event?: string };

/**
 * Tanggal masuk tahap aktif (untuk aging "sudah X hari di tahap ini"):
 * tahap vendor (4/5) dari tanggal masuk tahap vendor yang sedang jalan;
 * tahap lain dari kejadian riwayat paling awal di tahap itu, atau
 * kejadian terakhir tahap sebelumnya, atau tanggal PO.
 */
function stageSinceOf(stage: number, p: seed.PoSeed, stages: seed.StageSeed[], events: EventLite[]): string {
  if (stage === 4 || stage === 5 || stage === 6) {
    const open = stages
      .filter((s) => s.status === "dikerjakan" || s.status === "diterima" || s.status === "dikirim")
      .map((s) => s.dateIn)
      .filter(Boolean)
      .sort();
    if (open[0]) return open[0];
  }
  const tgl = (iso: string) => iso.slice(0, 10);
  const diTahap = events.filter((e) => e.stage === stage).map((e) => tgl(e.createdAt)).sort();
  if (diTahap[0]) return diTahap[0];
  const sebelum = events.filter((e) => e.stage < stage).map((e) => tgl(e.createdAt)).sort();
  if (sebelum.length) return sebelum[sebelum.length - 1];
  return p.poDate;
}

function poView(p: seed.PoSeed, stages: seed.StageSeed[], pipeline?: PipelineDetail, events: EventLite[] = [], bomItems: BomItemView[] = [], purchasingStatus = "belum_dipesan", selectedStagesRaw = "", finishingPlanRaw = ""): PoView {
  const open = stages.find((s) => s.status === "dikerjakan" || s.status === "diterima" || s.status === "dikirim");
  const firstIn = stages.map((s) => s.dateIn).filter(Boolean).sort()[0] ?? "";
  const end = p.shipDate || stages.map((s) => s.dateOut).filter(Boolean).sort().pop() || "";
  return {
    id: p.id,
    kledoNo: p.kledoNo,
    customer: p.customer,
    product: p.product,
    qty: p.qty,
    unit: p.unit,
    poDate: p.poDate,
    dueDate: p.dueDate,
    shipDate: p.shipDate,
    status: p.status,
    notes: p.notes,
    currentStage: open ? open.process : stages.length ? "Selesai" : "Belum ada tahap",
    currentVendor: open ? open.vendor : "",
    totalDays: daysBetween(firstIn, end),
    totalReject: stages.reduce((s, x) => s + x.qtyReject, 0),
    stageCount: stages.length,
    doneCount: stages.filter((s) => s.status === "selesai" || s.status === "lanjut").length,
    ...(() => {
      const pl = { ...(pipeline ?? seedPipeline(p)), selectedStages: selectedStagesRaw, finishingPlan: finishingPlanRaw };
      const stage = computePipelineStage(pl, stages);
      const stageSince = stage >= 10 ? "" : stageSinceOf(stage, p, stages, events);
      return {
        pipelineStage: stage,
        pipelineHolder: pipelineHolder(stage, pl.qcOfficerName, open ? open.vendor : ""),
        queue: queueOf(stage, pl),
        stageSince,
        agingDays: stageSince ? daysSince(stageSince) : null,
        lastLog: (() => {
          const last = [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).pop();
          return last
            ? { actorName: last.actorName ?? "", actorRole: last.actorRole ?? "", event: last.event ?? "", createdAt: last.createdAt }
            : null;
        })(),
        spkNo: pl.spkNo,
        materialStatus: pl.materialStatus,
        purchasingStatus,
        bomItems,
        bomShortages: materialReady(pl.materialStatus)
          ? bomItems.filter((b) => b.qty > b.deductedQty).map((b) => ({ materialId: b.materialId, material: b.material, qty: b.qty - b.deductedQty, unit: b.unit }))
          : [],
        selectedStages: parseSelectedStages(selectedStagesRaw),
        finishingPlan: parseFinishingPlan(finishingPlanRaw),
        finishingChips: (() => {
          if (!parseSelectedStages(selectedStagesRaw).includes(5)) return [];
          const actual = stages
            .filter((x) => isFinishingProcess(x.process))
            .sort((a, b) => a.seq - b.seq)
            .map((x) => ({ process: x.process, vendor: x.vendor, status: x.status as string }));
          const plan = parseFinishingPlan(finishingPlanRaw);
          if (plan.length === 0) return actual;
          const pool = [...actual];
          const chips = plan.map((proc) => {
            const i = pool.findIndex((x) => x.process.toLowerCase() === proc.toLowerCase());
            if (i < 0) return { process: proc, vendor: "", status: "rencana" };
            return pool.splice(i, 1)[0];
          });
          return [...chips, ...pool];
        })(),
        currentVendorStage: open ? { process: open.process, vendor: open.vendor, status: open.status } : null,
        qcOfficerName: pl.qcOfficerName,
        qcStatus: pl.qcStatus,
        packingStatus: pl.packingStatus,
        deliveryNoteNo: pl.deliveryNoteNo,
        invoiceStatus: pl.invoiceStatus,
        hppValidatedAt: pl.hppValidatedAt,
        hppValidatedBy: (pl as { hppValidatedBy?: string }).hppValidatedBy ?? "",
      };
    })(),
  };
}

function buildDetail(p: seed.PoSeed): PoDetail {
  const stages = seed.STAGES.filter((s) => s.poId === p.id).sort((a, b) => a.seq - b.seq);
  const usages = seed.USAGES.filter((u) => u.poId === p.id).map((u) => {
    const m = seed.MATERIALS.find((x) => x.sku === u.materialSku);
    return {
      material: m?.name ?? u.materialSku,
      unit: m?.unit ?? "",
      vendor: u.vendor,
      qty: u.qty,
      unitCost: u.unitCost,
      amount: u.qty * u.unitCost,
      note: u.note,
    };
  });
  const invoices = seed.INVOICES.filter((i) => i.poId === p.id).map((i) => {
    const st = stages.find((s) => s.seq === i.stageSeq);
    return {
      invoiceNo: i.invoiceNo,
      vendor: i.vendor,
      stageSeq: i.stageSeq,
      process: st?.process ?? "",
      date: i.date,
      amount: i.amount,
      status: i.status,
      note: i.note,
    };
  });
  const hppRow = seed.HPP.find((h) => h.poId === p.id) ?? { shippingCost: 0, otherCost: 0, note: "" };
  const hpp = computeHpp({
    qty: p.qty,
    usages: usages.map((u) => ({ materialName: u.material, unit: u.unit, qty: u.qty, unitCost: u.unitCost })),
    invoices: invoices.map((i) => ({ label: `${i.process} — ${i.vendor}`, amount: i.amount, invoiceNo: i.invoiceNo, status: i.status })),
    shippingCost: hppRow.shippingCost,
    otherCost: hppRow.otherCost,
  });
  const pl = seedPipeline(p);
  return {
    ...poView(p, stages, pl),
    pipeline: pl,
    events: [],
    stages: stages.map((s, i) => stageView(s, i + 1)),
    usages,
    invoices,
    hpp,
    shippingCost: hppRow.shippingCost,
    otherCost: hppRow.otherCost,
    hppNote: hppRow.note,
  };
}

/* ------------------------- Seed (fallback) ------------------------- */

function seedPos(): PoView[] {
  return seed.POS.map((p) => poView(p, seed.STAGES.filter((s) => s.poId === p.id)));
}

function seedVendors(): VendorView[] {
  return uniqueVendors().map((name, i) => {
    const processes = VENDOR_PROCESS_MAP.filter(([, list]) => list.some((v) => vendorName(v) === name)).map(
      ([p, list]) => ({ name: p, starred: list.some((v) => vendorName(v) === name && isStarred(v)) }),
    );
    const all = seed.STAGES.filter((s) => s.vendor === name);
    const queue = all
      .filter((s) => s.status === "dikerjakan" || s.status === "diterima" || s.status === "dikirim")
      .map((s) => {
        const po = seed.POS.find((p) => p.id === s.poId);
        return { poId: s.poId, kledoNo: po?.kledoNo ?? "", product: po?.product ?? "", process: s.process, status: s.status, dateIn: s.dateIn, daysRunning: daysSince(s.dateIn), qty: po?.qty ?? 0, unit: po?.unit ?? "box" };
      });
    const history = all
      .filter((s) => s.status === "selesai" || s.status === "lanjut")
      .map((s) => {
        const po = seed.POS.find((p) => p.id === s.poId);
        return { poId: s.poId, kledoNo: po?.kledoNo ?? "", product: po?.product ?? "", process: s.process, dateIn: s.dateIn, dateOut: s.dateOut, days: daysBetween(s.dateIn, s.dateOut), qtyDone: s.qtyDone, qtyReject: s.qtyReject, qty: po?.qty ?? 0, unit: po?.unit ?? "box", invoiceAmount: 0 };
      });
    const byProcess = new Map<string, number[]>();
    for (const h of history) {
      if (h.days === null) continue;
      const arr = byProcess.get(h.process) ?? [];
      arr.push(h.days);
      byProcess.set(h.process, arr);
    }
    const avgDaysByProcess = [...byProcess.entries()].map(([process, days]) => ({
      process,
      avgDays: Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10,
      count: days.length,
    }));
    return { id: i + 1, name, address: "", picName: "", picPhone: "", processes, active: true, queue, history, avgDaysByProcess };
  });
}

/* ------------------------- Loader publik ------------------------- */

function pipelineOfRow(r: typeof schema.pos.$inferSelect): PipelineDetail {
  return {
    spkNo: r.spkNo, materialStatus: r.materialStatus, qcStatus: r.qcStatus,
    qcRejectTarget: r.qcRejectTarget, packingStatus: r.packingStatus,
    receivedAt: r.receivedAt, hppValidatedAt: r.hppValidatedAt, invoiceStatus: r.invoiceStatus,
    designAccCustomerAt: r.designAccCustomerAt, designAccCustomerBy: r.designAccCustomerBy,
    designAccPrintAt: r.designAccPrintAt, designAccPrintBy: r.designAccPrintBy,
    spkIssuedAt: r.spkIssuedAt, spkIssuedBy: r.spkIssuedBy, materialNote: r.materialNote,
    qcOfficerUsername: r.qcOfficerUsername, qcOfficerName: r.qcOfficerName,
    deliveryNoteNo: r.deliveryNoteNo, qcPassQty: r.qcPassQty, qcRejectQty: r.qcRejectQty,
    qcReason: r.qcReason, qcAt: r.qcAt, qcBy: r.qcBy, qcRejectDecision: r.qcRejectDecision,
    packingNote: "", deliveryNoteAt: r.deliveryNoteAt, shippedBy: r.shippedBy,
    receivedBy: r.receivedBy, receiverName: r.receiverName, hppValidatedBy: r.hppValidatedBy,
    selectedStages: r.selectedStages, finishingPlan: r.finishingPlan,
    customerInvoiceNo: r.customerInvoiceNo, invoiceIssuedAt: r.invoiceIssuedAt,
    paidAt: r.paidAt, complaint: r.complaint, closedAt: r.closedAt,
  };
}

export async function loadPos(): Promise<PoView[]> {
  if (db) {
    try {
      const [rows, stages, procs, vends, events, bomRows, mats] = await Promise.all([
        db.select().from(schema.pos).orderBy(asc(schema.pos.poDate)),
        db.select().from(schema.poStages),
        db.select().from(schema.processes),
        db.select().from(schema.vendors),
        db.select().from(schema.poStageEvents),
        db.select().from(schema.poBomItems),
        db.select().from(schema.materials),
      ]);
      const pName = (id: number) => procs.find((p) => p.id === id)?.name ?? "";
      const vName = (id: number) => vends.find((v) => v.id === id)?.name ?? "";
      return rows.map((r) =>
        poView(
          {
            id: r.id,
            kledoNo: r.kledoNo,
            customer: r.customer,
            product: r.product,
            qty: r.qty,
            unit: r.unit,
            poDate: r.poDate,
            dueDate: r.dueDate,
            shipDate: r.shipDate,
            status: r.status as seed.PoStatus,
            notes: r.notes,
          },
          stages
            .filter((s) => s.poId === r.id)
            .map((s) => ({
              poId: s.poId,
              seq: s.seq,
              process: pName(s.processId),
              vendor: vName(s.vendorId),
              status: s.status as seed.StageStatus,
              dateIn: s.dateIn,
              dateOut: s.dateOut,
              qtyIn: s.qtyIn,
              qtyDone: s.qtyDone,
              qtyReject: s.qtyReject,
              note: s.note,
              vendorNote: s.vendorNote,
            })),
          pipelineOfRow(r),
          events
            .filter((e) => e.poId === r.id)
            .map((e) => ({
              stage: e.stage,
              createdAt: e.createdAt.toISOString(),
              actorName: e.actorName,
              actorRole: e.actorRole,
              event: e.event,
            })),
          bomRows
            .filter((b) => b.poId === r.id)
            .map((b) => {
              const m = mats.find((x) => x.id === b.materialId);
              return { id: b.id, materialId: b.materialId, material: m?.name ?? "", sku: m?.sku ?? "", qty: b.qty, deductedQty: b.deductedQty, unit: b.unit };
            }),
          r.purchasingStatus,
          r.selectedStages,
          r.finishingPlan,
        ),
      );
    } catch {
      // Database tidak bisa dijangkau — pakai data contoh.
    }
  }
  return seedPos();
}

export async function loadPoDetail(id: string): Promise<PoDetail | null> {
  if (db) {
    try {
      const rows = await db.select().from(schema.pos).where(eq(schema.pos.id, id)).limit(1);
      if (rows.length === 0) return null;
      const r = rows[0];
      const [stageRows, procs, vends, mats] = await Promise.all([
        db.select().from(schema.poStages).where(eq(schema.poStages.poId, id)).orderBy(asc(schema.poStages.seq)),
        db.select().from(schema.processes),
        db.select().from(schema.vendors),
        db.select().from(schema.materials),
      ]);
      const pName = (pid: number) => procs.find((p) => p.id === pid)?.name ?? "";
      const vName = (vid: number | null) => vends.find((v) => v.id === vid)?.name ?? "";
      const mOf = (mid: number) => mats.find((m) => m.id === mid);
      const stages: seed.StageSeed[] = stageRows.map((s) => ({
        poId: s.poId,
        seq: s.seq,
        process: pName(s.processId),
        vendor: vName(s.vendorId),
        status: s.status as seed.StageStatus,
        dateIn: s.dateIn,
        dateOut: s.dateOut,
        qtyIn: s.qtyIn,
        qtyDone: s.qtyDone,
        qtyReject: s.qtyReject,
        note: s.note,
        vendorNote: s.vendorNote,
      }));
      const [usageRows, invRows, hppRows, eventRows, bomRows] = await Promise.all([
        db.select().from(schema.materialUsages).where(eq(schema.materialUsages.poId, id)),
        db.select().from(schema.vendorInvoices).where(eq(schema.vendorInvoices.poId, id)),
        db.select().from(schema.hppRegisters).where(eq(schema.hppRegisters.poId, id)).limit(1),
        db.select().from(schema.poStageEvents).where(eq(schema.poStageEvents.poId, id)).orderBy(asc(schema.poStageEvents.id)),
        db.select().from(schema.poBomItems).where(eq(schema.poBomItems.poId, id)),
      ]);
      const detail = buildDetailFromParts(
        {
          id: r.id,
          kledoNo: r.kledoNo,
          customer: r.customer,
          product: r.product,
          qty: r.qty,
          unit: r.unit,
          poDate: r.poDate,
          dueDate: r.dueDate,
          shipDate: r.shipDate,
          status: r.status as seed.PoStatus,
          notes: r.notes,
        },
        stages,
        usageRows.map((u) => {
          const m = mOf(u.materialId);
          return { material: m?.name ?? "", unit: m?.unit ?? "", vendor: vName(u.vendorId), qty: u.qty, unitCost: u.unitCost, amount: u.totalCost, note: u.note };
        }),
        invRows.map((i) => {
          const st = stageRows.find((s) => s.id === i.stageId);
          return {
            invoiceNo: i.invoiceNo,
            vendor: vName(i.vendorId),
            stageSeq: st?.seq ?? 0,
            process: st ? pName(st.processId) : i.processName,
            date: i.date,
            amount: i.amount,
            status: i.status,
            note: i.note,
          };
        }),
        hppRows[0] ? { shippingCost: hppRows[0].shippingCost, otherCost: hppRows[0].otherCost, note: hppRows[0].note } : { shippingCost: 0, otherCost: 0, note: "" },
        stageRows.map((s) => s.id),
        pipelineOfRow(r),
        eventRows.map((e) => ({
          id: e.id, stage: e.stage, stageKey: e.stageKey, event: e.event,
          fromValue: e.fromValue, toValue: e.toValue, actorName: e.actorName,
          actorRole: e.actorRole, note: e.note,
          createdAt: e.createdAt.toISOString(),
        })),
        bomRows.map((b) => {
          const m = mOf(b.materialId);
          return { id: b.id, materialId: b.materialId, material: m?.name ?? "", sku: m?.sku ?? "", qty: b.qty, deductedQty: b.deductedQty, unit: b.unit };
        }),
        r.purchasingStatus,
        r.selectedStages,
        r.finishingPlan,
      );
      const pisauRows = await db.select().from(schema.pisauPond).catch(() => []);
      detail.stages = detail.stages.map((st, i) => ({
        ...st,
        vendorId: stageRows[i]?.vendorId ?? null,
        pisauPondId: stageRows[i]?.pisauPondId ?? null,
        pisauSku: pisauRows.find((x) => x.id === stageRows[i]?.pisauPondId)?.sku ?? "",
      }));
      return detail;
    } catch {
      // jatuh ke data contoh
    }
  }
  const p = seed.POS.find((x) => x.id === id);
  return p ? buildDetail(p) : null;
}

function buildDetailFromParts(
  p: seed.PoSeed,
  stages: seed.StageSeed[],
  usages: PoDetail["usages"],
  invoices: PoDetail["invoices"],
  hppRow: { shippingCost: number; otherCost: number; note: string },
  stageIds: number[],
  pipeline: PipelineDetail,
  events: PoEventView[],
  bomItems: BomItemView[] = [],
  purchasingStatus = "belum_dipesan",
  selectedStagesRaw = "",
  finishingPlanRaw = "",
): PoDetail {
  const hpp = computeHpp({
    qty: p.qty,
    usages: usages.map((u) => ({ materialName: u.material, unit: u.unit, qty: u.qty, unitCost: u.unitCost })),
    invoices: invoices.map((i) => ({ label: `${i.process} — ${i.vendor}`, amount: i.amount, invoiceNo: i.invoiceNo, status: i.status })),
    shippingCost: hppRow.shippingCost,
    otherCost: hppRow.otherCost,
  });
  return {
    ...poView(p, stages, pipeline, events, bomItems, purchasingStatus, selectedStagesRaw, finishingPlanRaw),
    pipeline,
    events,
    stages: stages.map((s, i) => stageView(s, stageIds[i] ?? i + 1)),
    usages,
    invoices,
    hpp,
    shippingCost: hppRow.shippingCost,
    otherCost: hppRow.otherCost,
    hppNote: hppRow.note,
  };
}

export async function loadVendors(): Promise<VendorView[]> {
  if (db) {
    try {
      const [vends, procs, links, stages, pos, invs] = await Promise.all([
        db.select().from(schema.vendors).orderBy(asc(schema.vendors.name)),
        db.select().from(schema.processes),
        db.select().from(schema.vendorProcesses),
        db.select().from(schema.poStages),
        db.select().from(schema.pos),
        db.select().from(schema.vendorInvoices),
      ]);
      const pName = (id: number) => procs.find((p) => p.id === id)?.name ?? "";
      return vends.map((v, i) => {
        const processes = links
          .filter((l) => l.vendorId === v.id)
          .map((l) => ({ name: pName(l.processId), starred: l.starred }));
        const mine = stages.filter((s) => s.vendorId === v.id);
        const queue = mine
          .filter((s) => ["dikerjakan", "diterima", "dikirim"].includes(s.status))
          .map((s) => {
            const po = pos.find((p) => p.id === s.poId);
            return {
              poId: s.poId,
              kledoNo: po?.kledoNo ?? "",
              product: po?.product ?? "",
              process: pName(s.processId),
              status: s.status as seed.StageStatus,
              dateIn: s.dateIn,
              daysRunning: daysSince(s.dateIn),
              qty: po?.qty ?? 0,
              unit: po?.unit ?? "box",
            };
          });
        const history = mine
          .filter((s) => ["selesai", "lanjut"].includes(s.status))
          .map((s) => {
            const po = pos.find((p) => p.id === s.poId);
            return {
              poId: s.poId,
              kledoNo: po?.kledoNo ?? "",
              product: po?.product ?? "",
              process: pName(s.processId),
              dateIn: s.dateIn,
              dateOut: s.dateOut,
              days: daysBetween(s.dateIn, s.dateOut),
              qtyDone: s.qtyDone,
              qtyReject: s.qtyReject,
              qty: po?.qty ?? 0,
              unit: po?.unit ?? "box",
              invoiceAmount: invs
                .filter((i) => i.vendorId === v.id && (i.stageId === s.id || (i.poId === s.poId && i.processName === pName(s.processId))))
                .reduce((sum, i) => sum + i.amount, 0),
            };
          });
        const byProcess = new Map<string, number[]>();
        for (const h of history) {
          if (h.days === null) continue;
          const arr = byProcess.get(h.process) ?? [];
          arr.push(h.days);
          byProcess.set(h.process, arr);
        }
        return {
          id: v.id,
          name: v.name,
          address: v.address ?? "",
          picName: v.picName ?? "",
          picPhone: v.picPhone ?? v.contact ?? "",
          processes,
          active: v.active,
          queue,
          history,
          avgDaysByProcess: [...byProcess.entries()].map(([process, days]) => ({
            process,
            avgDays: Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10,
            count: days.length,
          })),
        };
      });
    } catch {
      // jatuh ke data contoh
    }
  }
  return seedVendors();
}

export async function loadVendorById(id: number): Promise<VendorView | null> {
  const all = await loadVendors();
  return all.find((v) => v.id === id) ?? null;
}

export type MaterialOption = { id: number; sku: string; name: string; unit: string };

export async function loadMaterials(): Promise<{
  materials: MaterialView[];
  movements: MovementView[];
  consignments: ConsignmentView[];
  positions: StockPositionView[];
}> {
  if (db) {
    try {
      const [mats, movs, cons, vends, posRows] = await Promise.all([
        db.select().from(schema.materials).orderBy(asc(schema.materials.name)),
        db.select().from(schema.materialMovements).orderBy(asc(schema.materialMovements.createdAt)),
        db.select().from(schema.consignments),
        db.select().from(schema.vendors),
        db.select().from(schema.materialStockPositions),
      ]);
      const vName = (id: number | null) => vends.find((v) => v.id === id)?.name ?? "";
      const mName = (id: number) => mats.find((m) => m.id === id)?.name ?? "";
      return {
        materials: mats.map((m) => ({ id: m.id, sku: m.sku, name: m.name, unit: m.unit, qtyOnHand: m.qtyOnHand, avgCost: m.avgCost, totalValue: m.totalValue })),
        movements: movs.map((m) => ({
          materialSku: mats.find((x) => x.id === m.materialId)?.sku ?? "",
          material: mName(m.materialId),
          type: m.type as "masuk" | "pakai" | "pindah",
          qty: m.qty,
          unitCost: m.unitCost,
          avgBefore: m.avgBefore,
          avgAfter: m.avgAfter,
          qtyBefore: m.qtyBefore,
          qtyAfter: m.qtyAfter,
          poId: m.poId ?? "",
          date: m.createdAt.toISOString().slice(0, 10),
          note: m.note,
        })),
        positions: posRows.map((r) => {
          const m = mats.find((x) => x.id === r.materialId);
          const vendor = r.vendorId ? vName(r.vendorId) : "";
          return {
            materialId: r.materialId,
            material: m?.name ?? "",
            sku: m?.sku ?? "",
            unit: m?.unit ?? "",
            vendorId: r.vendorId,
            vendor,
            positionLabel: vendor ? `Di Vendor ${vendor}` : "Gudang",
            qty: r.qty,
          };
        }),
        consignments: cons.map((c) => {
          const m = mats.find((x) => x.id === c.materialId);
          return { material: m?.name ?? "", unit: m?.unit ?? "", vendor: vName(c.vendorId), qtyTitip: c.qtyTitip, qtyTerpakai: c.qtyTerpakai, sisa: c.qtyTitip - c.qtyTerpakai, date: c.date, note: c.note };
        }),
      };
    } catch {
      // jatuh ke data contoh
    }
  }
  return {
    materials: seed.MATERIALS.map((m, i) => ({ id: i + 1, sku: m.sku, name: m.name, unit: m.unit, qtyOnHand: m.qtyOnHand, avgCost: m.avgCost, totalValue: m.totalValue })),
    movements: seed.MOVEMENTS.map((m) => ({
      materialSku: m.materialSku,
      material: seed.MATERIALS.find((x) => x.sku === m.materialSku)?.name ?? m.materialSku,
      type: m.type,
      qty: m.qty,
      unitCost: m.unitCost,
      avgBefore: m.avgBefore,
      avgAfter: m.avgAfter,
      qtyBefore: m.qtyBefore,
      qtyAfter: m.qtyAfter,
      poId: m.poId,
      date: m.date,
      note: m.note,
    })),
    positions: seed.MATERIALS.flatMap((m, i) => {
      const cons = seed.CONSIGNMENTS.filter((c) => c.materialSku === m.sku);
      const sisaVendor = cons.reduce((sum, c) => sum + (c.qtyTitip - c.qtyTerpakai), 0);
      return [
        { materialId: i + 1, material: m.name, sku: m.sku, unit: m.unit, vendorId: null, vendor: "", positionLabel: "Gudang", qty: Math.max(m.qtyOnHand - sisaVendor, 0) },
        ...cons.map((c) => ({ materialId: i + 1, material: m.name, sku: m.sku, unit: m.unit, vendorId: 0, vendor: c.vendor, positionLabel: `Di Vendor ${c.vendor}`, qty: c.qtyTitip - c.qtyTerpakai })),
      ];
    }),
    consignments: seed.CONSIGNMENTS.map((c) => ({
      material: seed.MATERIALS.find((x) => x.sku === c.materialSku)?.name ?? c.materialSku,
      unit: seed.MATERIALS.find((x) => x.sku === c.materialSku)?.unit ?? "",
      vendor: c.vendor,
      qtyTitip: c.qtyTitip,
      qtyTerpakai: c.qtyTerpakai,
      sisa: c.qtyTitip - c.qtyTerpakai,
      date: c.date,
      note: c.note,
    })),
  };
}

export async function loadInvoices(): Promise<
  { id: number; invoiceNo: string; vendor: string; vendorId: number; poId: string; kledoNo: string; product: string; process: string; date: string; amount: number; status: string; note: string; source: string }[]
> {
  const productOf = (list: PoView[], id: string) => list.find((p) => p.id === id)?.product ?? "";
  if (db) {
    try {
      const [pos, rows, vends, stages, procs] = await Promise.all([
        loadPos(),
        db.select().from(schema.vendorInvoices).orderBy(asc(schema.vendorInvoices.date)),
        db.select().from(schema.vendors),
        db.select().from(schema.poStages),
        db.select().from(schema.processes),
      ]);
      return rows.map((r) => {
        const st = stages.find((s) => s.id === r.stageId);
        return {
          id: r.id,
          invoiceNo: r.invoiceNo,
          vendor: vends.find((v) => v.id === r.vendorId)?.name ?? "",
          vendorId: r.vendorId,
          poId: r.poId,
          kledoNo: pos.find((p) => p.id === r.poId)?.kledoNo ?? "",
          product: productOf(pos, r.poId),
          process: st ? (procs.find((p) => p.id === st.processId)?.name ?? "") : r.processName,
          date: r.date,
          amount: r.amount,
          status: r.status,
          note: r.note,
          source: r.source,
        };
      });
    } catch {
      // jatuh ke data contoh
    }
  }
  return seed.INVOICES.map((i, idx) => {
    const st = seed.STAGES.find((s) => s.poId === i.poId && s.seq === i.stageSeq);
    return { id: idx + 1, invoiceNo: i.invoiceNo, vendor: i.vendor, vendorId: 0, poId: i.poId, kledoNo: seedPos().find((p) => p.id === i.poId)?.kledoNo ?? "", product: productOf(seedPos(), i.poId), process: st?.process ?? "", date: i.date, amount: i.amount, status: i.status, note: i.note, source: "manual" };
  });
}

export async function loadHppList(): Promise<{ po: PoView; hpp: HppResult }[]> {
  const pos = await loadPos();
  const details = await Promise.all(pos.map((p) => loadPoDetail(p.id)));
  return pos
    .map((p, i) => (details[i] ? { po: p, hpp: details[i]!.hpp } : null))
    .filter((x): x is { po: PoView; hpp: HppResult } => x !== null);
}

export async function loadProcesses(): Promise<{ id: number; name: string; active: boolean; vendorCount: number }[]> {
  if (db) {
    try {
      const [procs, links] = await Promise.all([
        db.select().from(schema.processes).orderBy(asc(schema.processes.name)),
        db.select().from(schema.vendorProcesses),
      ]);
      return procs.map((p) => ({ id: p.id, name: p.name, active: p.active, vendorCount: links.filter((l) => l.processId === p.id).length }));
    } catch {
      // jatuh ke data contoh
    }
  }
  return PROCESSES.map((name, i) => ({
    id: i + 1,
    name,
    active: true,
    vendorCount: VENDOR_PROCESS_MAP.find(([p]) => p === name)?.[1].length ?? 0,
  }));
}

export async function loadSettings(): Promise<Record<string, string>> {
  if (db) {
    try {
      const rows = await db.select().from(schema.settings);
      const out: Record<string, string> = { ...seed.SETTINGS };
      for (const r of rows) out[r.key] = r.value;
      return out;
    } catch {
      // jatuh ke data contoh
    }
  }
  return { ...seed.SETTINGS };
}

/** Rekomendasi vendor untuk satu proses: urut rata-rata tercepat, lalu antrean paling sedikit. */
export function recommendVendors(vendors: VendorView[], processName: string): VendorView[] {
  const able = vendors.filter((v) => v.active && v.processes.some((p) => p.name === processName));
  const avgOf = (v: VendorView) => v.avgDaysByProcess.find((a) => a.process === processName)?.avgDays;
  return [...able].sort((a, b) => {
    const aa = avgOf(a);
    const bb = avgOf(b);
    if (aa !== undefined && bb !== undefined && aa !== bb) return aa - bb;
    if (aa !== undefined && bb === undefined) return -1;
    if (aa === undefined && bb !== undefined) return 1;
    return a.queue.length - b.queue.length;
  });
}
