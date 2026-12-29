import { eq, asc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as seed from "./seed-data";
import { PROCESSES, VENDOR_PROCESS_MAP, vendorName, isStarred, uniqueVendors } from "./vendors";
import { daysBetween, daysSince } from "./format";
import { computeHpp, type HppResult } from "./hpp";
import { qtyJadiEfektif } from "./pembalikan";
import { computePipelineStage, materialReady, parseFinishingPlan, parsePerakitanPlan, parseSelectedStages, pipelineHolder, queueOf, stageLabel, EMPTY_PIPELINE, isCetakProcess, isFinishingProcess, isPerakitanProcess, isPondProcess, processGroupOf, processLabelWithGroup, type PipelineFields, type QueueInfo } from "./pipeline";
import { ensurePlannedStages } from "./planned-stages";

export const STAGE_LABEL: Record<seed.StageStatus, string> = {
  belum_vendor: "Belum ditentukan vendor",
  dikirim: "Dikirim",
  diterima: "Diterima vendor",
  dikerjakan: "Sedang dikerjakan",
  selesai: "Selesai",
  lanjut: "Dikirim ke tahap berikutnya",
  batal: "BATAL",
};

export const STAGE_STYLE: Record<seed.StageStatus, string> = {
  belum_vendor: "bg-orange-100 text-orange-900",
  dikirim: "bg-sky-200 text-sky-950",
  diterima: "bg-amber-100 text-amber-900",
  dikerjakan: "bg-violet-200 text-violet-950",
  selesai: "bg-emerald-100 text-emerald-900",
  lanjut: "bg-emerald-700 text-white",
  batal: "bg-rose-700 text-white",
};

export const PO_STATUS_LABEL: Record<seed.PoStatus, string> = {
  berjalan: "Berjalan",
  selesai: "Selesai",
  terkirim: "Terkirim",
  batal: "BATAL",
};

/** Perlengkapan cetak yang dipakai satu tahap vendor PO. */
export type StageEquipmentView = {
  /** Id baris stage_equipment (untuk aksi Sudah sampai). */
  id: number;
  equipmentId: number;
  sku: string;
  jenis: string;
  name: string;
  /** menunggu = badge Menunggu perlengkapan; sudah = sudah sampai. */
  status: "menunggu" | "sudah";
  /** "Gudang" | "Di Vendor X" — posisi asal sebelum ditentukan. */
  fromLabel: string;
  /** "Di Vendor X" — vendor tujuan tahap ini. */
  toLabel: string;
};

/** Metadata gambar kerja satu versi (tanpa data file ke client). */
export type GambarKerjaView = {
  version: number;
  filename: string;
  mime: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
  /** /po/<id>/gambar?v=<version> */
  url: string;
  /** Ukuran sebelum/sesudah kompresi server (0 = baris lama). */
  ukuranAsli: number;
  ukuranTersimpan: number;
  /** di-database | terarsip (ke Drive) | terhapus (permanen). */
  statusArsip: "di-database" | "terarsip" | "terhapus";
  arsipUrl: string;
  arsipPada: string;
  hapusPada: string;
  hapusOleh: string;
  hapusAlasan: string;
};

export type StageView = {
  id: number;
  poId: string;
  seq: number;
  process: string;
  /** Kelompok proses master: cetak/finishing/pond/perakitan/lainnya. */
  kelompok: string;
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
  /** Kendala di vendor + perkiraan kendala selesai (2026-12-26). */
  kendala: string;
  kendalaEta: string;
  /** Perlengkapan cetak tahap ini + status menunggunya. */
  equipment: StageEquipmentView[];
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
  /** Tahapan yang dilalui PO ini (nomor 2-9 terpilih sejak PO). */
  selectedStages: number[];
  /** Rencana kepingan finishing cetak sejak PO (nama proses berurutan). */
  finishingPlan: string[];
  /** Kepingan Finishing: rencana sejak PO digabung tahap vendor riil. */
  finishingChips: { process: string; vendor: string; status: string; stageId?: number }[];
  /** Rencana kepingan perakitan sejak PO (nama proses berurutan). */
  perakitanPlan: string[];
  /** Kepingan Perakitan: rencana sejak PO digabung tahap vendor riil. */
  perakitanChips: { process: string; vendor: string; status: string; stageId?: number }[];
  /**
   * Tahap vendor yang sedang berjalan sesuai pipeline (Cetak/
   * Finishing/Pond/Perakitan): kepingan pertama belum selesai urut seq,
   * termasuk belum_vendor (vendor "" = belum ditentukan).
   */
  currentVendorStage: {
    stageId: number;
    process: string;
    vendor: string;
    status: seed.StageStatus;
    equipment: StageEquipmentView[];
  } | null;
  /** Gambar kerja versi aktif (terbaru) + semua versi, terbaru dulu. */
  gambar: GambarKerjaView | null;
  gambarVersions: GambarKerjaView[];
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
  usages: { materialId: number; material: string; unit: string; vendor: string; qty: number; unitCost: number; amount: number; note: string }[];
  invoices: { id: number; invoiceNo: string; vendor: string; stageSeq: number; process: string; kelompok?: string; date: string; amount: number; status: string; note: string; source: string }[];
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
  processes: { name: string; starred: boolean; kelompok: string }[];
  active: boolean;
  queue: { poId: string; kledoNo: string; product: string; process: string; kelompok: string; status: seed.StageStatus; dateIn: string; daysRunning: number | null; qty: number; unit: string }[];
  history: { poId: string; kledoNo: string; product: string; process: string; kelompok: string; dateIn: string; dateOut: string; days: number | null; qtyDone: number; qtyReject: number; qty: number; unit: string; invoiceAmount: number }[];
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

type StageLike = seed.StageSeed & {
  kelompok?: string;
  id?: number;
  vendorId?: number | null;
  pisauPondId?: number | null;
  pisauSku?: string;
  kendala?: string;
  kendalaEta?: string;
  equipment?: StageEquipmentView[];
};

function stageView(s: StageLike, id: number): StageView {
  return {
    id,
    poId: s.poId,
    seq: s.seq,
    process: s.process,
    kelompok: processGroupOf(s.process, s.kelompok),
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
    kendala: s.kendala ?? "",
    kendalaEta: s.kendalaEta ?? "",
    equipment: s.equipment ?? [],
    vendorId: s.vendorId ?? null,
    pisauPondId: s.pisauPondId ?? null,
    pisauSku: s.pisauSku ?? "",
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
 * tahap vendor (4-7) dari tanggal masuk tahap vendor yang sedang jalan;
 * tahap lain dari kejadian riwayat paling awal di tahap itu, atau
 * kejadian terakhir tahap sebelumnya, atau tanggal PO.
 */
function stageSinceOf(stage: number, p: seed.PoSeed, stages: StageLike[], events: EventLite[], current?: StageLike | null): string {
  if (stage >= 4 && stage <= 7) {
    if (current?.dateIn) return current.dateIn;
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

/**
 * Tahap vendor yang sedang berjalan sesuai pipeline: pada tahapan
 * Cetak (4) / Finishing (5) / Pond (6) / Perakitan (7) ambil kepingan itu
 * pertama yang belum selesai urut seq — belum_vendor termasuk,
 * vendornya "" sampai Koordinator Vendor menentukan. Di luar
 * tahapan vendor tidak ada tahap vendor berjalan (rencana di muka
 * tidak ditampilkan sebagai yang sedang berjalan).
 */
function pickCurrentVendorStage(stage: number, stages: StageLike[]): StageLike | null {
  const pred =
    stage === 4 ? isCetakProcess
    : stage === 5 ? isFinishingProcess
    : stage === 6 ? isPondProcess
    : stage === 7 ? isPerakitanProcess
    : null;
  if (!pred) return null;
  return (
    [...stages]
      .sort((a, b) => a.seq - b.seq)
      .find((x) => pred(x.process, x.kelompok) && x.status !== "selesai" && x.status !== "lanjut") ?? null
  );
}

function poView(p: seed.PoSeed, stagesIn: StageLike[], pipeline?: PipelineDetail, events: EventLite[] = [], bomItems: BomItemView[] = [], purchasingStatus = "belum_dipesan", selectedStagesRaw = "", finishingPlanRaw = "", gambarVersions: GambarKerjaView[] = [], perakitanPlanRaw = ""): PoView {
  const stages = [...stagesIn].sort((a, b) => a.seq - b.seq);
  const pl = { ...(pipeline ?? seedPipeline(p)), selectedStages: selectedStagesRaw, finishingPlan: finishingPlanRaw, perakitanPlan: perakitanPlanRaw };
  const stage = computePipelineStage(pl, stages);
  const current = pickCurrentVendorStage(stage, stages);
  const firstIn = stages.map((s) => s.dateIn).filter(Boolean).sort()[0] ?? "";
  const end = p.shipDate || stages.map((s) => s.dateOut).filter(Boolean).sort().pop() || "";
  const stageSince = stage >= 10 ? "" : stageSinceOf(stage, p, stages, events, current);
  const last = [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).pop();
  const versions = [...gambarVersions].sort((a, b) => b.version - a.version);
  const chipsOf = (
    stageNo: number,
    planRaw: string,
    pred: (x: StageLike) => boolean,
  ): { process: string; vendor: string; status: string; stageId?: number }[] => {
    if (!parseSelectedStages(selectedStagesRaw).includes(stageNo)) return [];
    const actual = stages.filter(pred).map((x) => ({
      process: x.process,
      vendor: x.vendor,
      status: x.status as string,
      ...(x.id ? { stageId: x.id } : {}),
    }));
    const plan = parseFinishingPlan(planRaw);
    if (plan.length === 0) return actual;
    const pool = [...actual];
    const chips = plan.map((proc) => {
      const i = pool.findIndex((x) => x.process.toLowerCase() === proc.toLowerCase());
      if (i < 0) return { process: proc, vendor: "", status: "rencana" };
      return pool.splice(i, 1)[0];
    });
    return [...chips, ...pool];
  };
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
    currentStage: current ? current.process : stageLabel(stage),
    currentVendor: current ? current.vendor : "",
    totalDays: daysBetween(firstIn, end),
    totalReject: stages.reduce((s, x) => s + x.qtyReject, 0),
    stageCount: stages.length,
    doneCount: stages.filter((s) => s.status === "selesai" || s.status === "lanjut").length,
    pipelineStage: stage,
    pipelineHolder: pipelineHolder(stage, pl.qcOfficerName, current ? current.vendor : ""),
    queue: queueOf(stage, pl),
    stageSince,
    agingDays: stageSince ? daysSince(stageSince) : null,
    lastLog: last
      ? { actorName: last.actorName ?? "", actorRole: last.actorRole ?? "", event: last.event ?? "", createdAt: last.createdAt }
      : null,
    spkNo: pl.spkNo,
    materialStatus: pl.materialStatus,
    purchasingStatus,
    bomItems,
    bomShortages: materialReady(pl.materialStatus)
      ? bomItems.filter((b) => b.qty > b.deductedQty).map((b) => ({ materialId: b.materialId, material: b.material, qty: b.qty - b.deductedQty, unit: b.unit }))
      : [],
    selectedStages: parseSelectedStages(selectedStagesRaw),
    finishingPlan: parseFinishingPlan(finishingPlanRaw),
    finishingChips: chipsOf(5, finishingPlanRaw, (x) => isFinishingProcess(x.process, x.kelompok)),
    perakitanPlan: parsePerakitanPlan(perakitanPlanRaw),
    perakitanChips: chipsOf(7, perakitanPlanRaw, (x) => isPerakitanProcess(x.process, x.kelompok)),
    currentVendorStage: current
      ? {
          stageId: current.id ?? 0,
          process: current.process,
          vendor: current.vendor,
          status: current.status,
          equipment: current.equipment ?? [],
        }
      : null,
    gambar: versions[0] ?? null,
    gambarVersions: versions,
    qcOfficerName: pl.qcOfficerName,
    qcStatus: pl.qcStatus,
    packingStatus: pl.packingStatus,
    deliveryNoteNo: pl.deliveryNoteNo,
    invoiceStatus: pl.invoiceStatus,
    hppValidatedAt: pl.hppValidatedAt,
    hppValidatedBy: (pl as { hppValidatedBy?: string }).hppValidatedBy ?? "",
  };
}

function buildDetail(p: seed.PoSeed): PoDetail {
  const stages = seed.STAGES.filter((s) => s.poId === p.id).sort((a, b) => a.seq - b.seq);
  const usages = seed.USAGES.filter((u) => u.poId === p.id).map((u) => {
    const m = seed.MATERIALS.find((x) => x.sku === u.materialSku);
    return {
      materialId: 0,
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
      id: 0,
      invoiceNo: i.invoiceNo,
      vendor: i.vendor,
      stageSeq: i.stageSeq,
      process: st?.process ?? "",
      kelompok: processGroupOf(st?.process ?? ""),
      date: i.date,
      amount: i.amount,
      status: i.status,
      note: i.note,
      source: "manual",
    };
  });
  const hppRow = seed.HPP.find((h) => h.poId === p.id) ?? { shippingCost: 0, otherCost: 0, note: "" };
  const hpp = computeHpp({
    qty: p.qty,
    usages: usages.map((u) => ({ materialName: u.material, unit: u.unit, qty: u.qty, unitCost: u.unitCost })),
    invoices: invoices.map((i) => ({ label: `${processLabelWithGroup(i.process, (i as { kelompok?: string }).kelompok)} — ${i.vendor}`, amount: i.amount, invoiceNo: i.invoiceNo, status: i.status })),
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
      ([p, list]) => ({ name: p, starred: list.some((v) => vendorName(v) === name && isStarred(v)), kelompok: processGroupOf(p) }),
    );
    const all = seed.STAGES.filter((s) => s.vendor === name);
    const queue = all
      .filter((s) => s.status === "dikerjakan" || s.status === "diterima" || s.status === "dikirim")
      .map((s) => {
        const po = seed.POS.find((p) => p.id === s.poId);
        return { poId: s.poId, kledoNo: po?.kledoNo ?? "", product: po?.product ?? "", process: s.process, kelompok: processGroupOf(s.process), status: s.status, dateIn: s.dateIn, daysRunning: daysSince(s.dateIn), qty: po?.qty ?? 0, unit: po?.unit ?? "box" };
      });
    const history = all
      .filter((s) => s.status === "selesai" || s.status === "lanjut")
      .map((s) => {
        const po = seed.POS.find((p) => p.id === s.poId);
        return { poId: s.poId, kledoNo: po?.kledoNo ?? "", product: po?.product ?? "", process: s.process, kelompok: processGroupOf(s.process), dateIn: s.dateIn, dateOut: s.dateOut, days: daysBetween(s.dateIn, s.dateOut), qtyDone: s.qtyDone, qtyReject: s.qtyReject, qty: po?.qty ?? 0, unit: po?.unit ?? "box", invoiceAmount: 0 };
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
    selectedStages: r.selectedStages, finishingPlan: r.finishingPlan, perakitanPlan: r.perakitanPlan,
    customerInvoiceNo: r.customerInvoiceNo, invoiceIssuedAt: r.invoiceIssuedAt,
    paidAt: r.paidAt, complaint: r.complaint, closedAt: r.closedAt,
  };
}

type VendorLite = { id: number; name: string };
type EquipmentLite = { id: number; sku: string; jenis: string; name: string };

/** Peta stageId -> perlengkapan tahap itu (badge menunggu/sudah). */
async function loadEquipmentByStage(
  vends: VendorLite[],
  poId?: string,
): Promise<Map<number, StageEquipmentView[]>> {
  const out = new Map<number, StageEquipmentView[]>();
  if (!db) return out;
  try {
    const [rows, equipment] = await Promise.all([
      poId
        ? db.select().from(schema.stageEquipment).where(eq(schema.stageEquipment.poId, poId)).orderBy(asc(schema.stageEquipment.id))
        : db.select().from(schema.stageEquipment).orderBy(asc(schema.stageEquipment.id)),
      db.select({
        id: schema.pisauPond.id,
        sku: schema.pisauPond.sku,
        jenis: schema.pisauPond.jenis,
        name: schema.pisauPond.name,
      }).from(schema.pisauPond),
    ]);
    const label = (vendorId: number | null) =>
      vendorId ? `Di Vendor ${vends.find((v) => v.id === vendorId)?.name ?? ""}`.trim() : "Gudang";
    for (const r of rows) {
      const eqp: EquipmentLite | undefined = equipment.find((x) => x.id === r.equipmentId);
      const view: StageEquipmentView = {
        id: r.id,
        equipmentId: r.equipmentId,
        sku: eqp?.sku ?? "",
        jenis: eqp?.jenis ?? "Pisau Pond",
        name: eqp?.name ?? "",
        status: r.status === "sudah" ? "sudah" : "menunggu",
        fromLabel: label(r.fromVendorId),
        toLabel: label(r.toVendorId),
      };
      const arr = out.get(r.stageId) ?? [];
      arr.push(view);
      out.set(r.stageId, arr);
    }
  } catch {
    // Tabel perlengkapan belum termigrasi — tampil tanpa badge.
  }
  return out;
}

/** Metadata gambar kerja per PO (data_base64 tidak ikut ke client). */
async function loadGambarByPo(poId?: string): Promise<Map<string, GambarKerjaView[]>> {
  const out = new Map<string, GambarKerjaView[]>();
  if (!db) return out;
  try {
    const cols = {
      poId: schema.gambarKerja.poId,
      version: schema.gambarKerja.version,
      filename: schema.gambarKerja.filename,
      mime: schema.gambarKerja.mime,
      size: schema.gambarKerja.size,
      uploadedBy: schema.gambarKerja.uploadedBy,
      createdAt: schema.gambarKerja.createdAt,
      ukuranAsli: schema.gambarKerja.ukuranAsli,
      ukuranTersimpan: schema.gambarKerja.ukuranTersimpan,
      arsipUrl: schema.gambarKerja.arsipUrl,
      arsipPada: schema.gambarKerja.arsipPada,
      hapusPada: schema.gambarKerja.hapusPada,
      hapusOleh: schema.gambarKerja.hapusOleh,
      hapusAlasan: schema.gambarKerja.hapusAlasan,
    };
    const rows = poId
      ? await db.select(cols).from(schema.gambarKerja).where(eq(schema.gambarKerja.poId, poId))
      : await db.select(cols).from(schema.gambarKerja);
    for (const r of rows) {
      const view: GambarKerjaView = {
        version: r.version,
        filename: r.filename,
        mime: r.mime,
        size: r.size,
        uploadedBy: r.uploadedBy,
        createdAt: r.createdAt.toISOString(),
        url: `/po/${encodeURIComponent(r.poId)}/gambar?v=${r.version}`,
        ukuranAsli: r.ukuranAsli,
        ukuranTersimpan: r.ukuranTersimpan,
        statusArsip: r.hapusPada ? "terhapus" : r.arsipUrl ? "terarsip" : "di-database",
        arsipUrl: r.arsipUrl,
        arsipPada: r.arsipPada ? r.arsipPada.toISOString() : "",
        hapusPada: r.hapusPada ? r.hapusPada.toISOString() : "",
        hapusOleh: r.hapusOleh,
        hapusAlasan: r.hapusAlasan,
      };
      const arr = out.get(r.poId) ?? [];
      arr.push(view);
      out.set(r.poId, arr);
    }
    for (const arr of out.values()) arr.sort((a, b) => b.version - a.version);
  } catch {
    // Tabel gambar belum termigrasi — tampil tanpa gambar.
  }
  return out;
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
      const vName = (id: number | null) => vends.find((v) => v.id === id)?.name ?? "";
      const [equipmentByStage, gambarByPo] = await Promise.all([
        loadEquipmentByStage(vends),
        loadGambarByPo(),
      ]);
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
              id: s.id,
              poId: s.poId,
              seq: s.seq,
              process: pName(s.processId),
              kelompok: procs.find((x) => x.id === s.processId)?.kelompok ?? "",
              vendor: vName(s.vendorId),
              vendorId: s.vendorId,
              status: s.status as seed.StageStatus,
              dateIn: s.dateIn,
              dateOut: s.dateOut,
              qtyIn: s.qtyIn,
              qtyDone: s.qtyDone,
              qtyReject: s.qtyReject,
              note: s.note,
              vendorNote: s.vendorNote,
              kendala: s.kendala,
              kendalaEta: s.kendalaEta,
              equipment: equipmentByStage.get(s.id) ?? [],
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
          gambarByPo.get(r.id) ?? [],
          r.perakitanPlan,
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
      // Baris rencana vendor sejak PO dibuat di sini (idempoten,
      // hanya PO belum selesai) supaya Tentukan Vendor selalu punya
      // stageId. loadPos tidak ensure (banyak PO sekaligus).
      if (r.status !== "selesai" && r.packingStatus !== "diterima" && !r.receivedAt) {
        await ensurePlannedStages(id, r).catch(() => undefined);
      }
      const [stageRows, procs, vends, mats] = await Promise.all([
        db.select().from(schema.poStages).where(eq(schema.poStages.poId, id)).orderBy(asc(schema.poStages.seq)),
        db.select().from(schema.processes),
        db.select().from(schema.vendors),
        db.select().from(schema.materials),
      ]);
      const pName = (pid: number) => procs.find((p) => p.id === pid)?.name ?? "";
      const vName = (vid: number | null) => vends.find((v) => v.id === vid)?.name ?? "";
      const mOf = (mid: number) => mats.find((m) => m.id === mid);
      const [equipmentByStage, gambarByPo, pisauRows] = await Promise.all([
        loadEquipmentByStage(vends, id),
        loadGambarByPo(id),
        db.select({ id: schema.pisauPond.id, sku: schema.pisauPond.sku })
          .from(schema.pisauPond)
          .catch(() => [] as { id: number; sku: string }[]),
      ]);
      const stages: StageLike[] = stageRows.map((s) => ({
        id: s.id,
        poId: s.poId,
        seq: s.seq,
        process: pName(s.processId),
        kelompok: procs.find((x) => x.id === s.processId)?.kelompok ?? "",
        vendor: vName(s.vendorId),
        vendorId: s.vendorId,
        pisauPondId: s.pisauPondId,
        pisauSku: pisauRows.find((x) => x.id === s.pisauPondId)?.sku ?? "",
        status: s.status as seed.StageStatus,
        dateIn: s.dateIn,
        dateOut: s.dateOut,
        qtyIn: s.qtyIn,
        qtyDone: s.qtyDone,
        qtyReject: s.qtyReject,
        note: s.note,
        vendorNote: s.vendorNote,
        kendala: s.kendala,
        kendalaEta: s.kendalaEta,
        equipment: equipmentByStage.get(s.id) ?? [],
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
          return { materialId: u.materialId, material: m?.name ?? "", unit: m?.unit ?? "", vendor: vName(u.vendorId), qty: u.qty, unitCost: u.unitCost, amount: u.totalCost, note: u.note };
        }),
        invRows.map((i) => {
          const st = stageRows.find((s) => s.id === i.stageId);
          return {
            id: i.id,
            invoiceNo: i.invoiceNo,
            vendor: vName(i.vendorId),
            stageSeq: st?.seq ?? 0,
            process: st ? pName(st.processId) : i.processName,
            kelompok: st
              ? (procs.find((x) => x.id === st.processId)?.kelompok ?? "")
              : processGroupOf(i.processName),
            date: i.date,
            amount: i.amount,
            status: i.status,
            note: i.note,
            source: i.source,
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
        gambarByPo.get(id) ?? [],
        r.perakitanPlan,
      );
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
  stages: StageLike[],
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
  gambarVersions: GambarKerjaView[] = [],
  perakitanPlanRaw = "",
): PoDetail {
  const hpp = computeHpp({
    qty: p.qty,
    qtyJadi: qtyJadiEfektif(p.qty, pipeline.qcStatus, pipeline.qcPassQty),
    usages: usages.map((u) => ({ materialName: u.material, unit: u.unit, qty: u.qty, unitCost: u.unitCost })),
    invoices: invoices.map((i) => ({ label: `${processLabelWithGroup(i.process, (i as { kelompok?: string }).kelompok)} — ${i.vendor}`, amount: i.amount, invoiceNo: i.invoiceNo, status: i.status })),
    shippingCost: hppRow.shippingCost,
    otherCost: hppRow.otherCost,
  });
  return {
    ...poView(p, stages, pipeline, events, bomItems, purchasingStatus, selectedStagesRaw, finishingPlanRaw, gambarVersions, perakitanPlanRaw),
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
          .map((l) => ({ name: pName(l.processId), starred: l.starred, kelompok: processGroupOf(pName(l.processId), procs.find((x) => x.id === l.processId)?.kelompok) }));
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
              kelompok: processGroupOf(pName(s.processId), procs.find((x) => x.id === s.processId)?.kelompok),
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
              kelompok: processGroupOf(pName(s.processId), procs.find((x) => x.id === s.processId)?.kelompok),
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
  { id: number; invoiceNo: string; vendor: string; vendorId: number; poId: string; kledoNo: string; product: string; process: string; kelompok: string; date: string; amount: number; status: string; note: string; source: string }[]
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
          kelompok: st
            ? processGroupOf(procs.find((p) => p.id === st.processId)?.name ?? "", procs.find((p) => p.id === st.processId)?.kelompok)
            : processGroupOf(r.processName),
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
    return { id: idx + 1, invoiceNo: i.invoiceNo, vendor: i.vendor, vendorId: 0, poId: i.poId, kledoNo: seedPos().find((p) => p.id === i.poId)?.kledoNo ?? "", product: productOf(seedPos(), i.poId), process: st?.process ?? "", kelompok: processGroupOf(st?.process ?? ""), date: i.date, amount: i.amount, status: i.status, note: i.note, source: "manual" };
  });
}

export async function loadHppList(): Promise<{ po: PoView; hpp: HppResult }[]> {
  const pos = await loadPos();
  const details = await Promise.all(pos.map((p) => loadPoDetail(p.id)));
  return pos
    .map((p, i) => (details[i] ? { po: p, hpp: details[i]!.hpp } : null))
    .filter((x): x is { po: PoView; hpp: HppResult } => x !== null);
}

export async function loadProcesses(): Promise<{ id: number; name: string; active: boolean; vendorCount: number; kelompok: string }[]> {
  if (db) {
    try {
      const [procs, links] = await Promise.all([
        db.select().from(schema.processes).orderBy(asc(schema.processes.name)),
        db.select().from(schema.vendorProcesses),
      ]);
      const urutKelompok = ["cetak", "finishing", "pond", "perakitan", "lainnya"];
      return procs
        .map((p) => ({ id: p.id, name: p.name, active: p.active, vendorCount: links.filter((l) => l.processId === p.id).length, kelompok: processGroupOf(p.name, p.kelompok) }))
        .sort((a, b) => urutKelompok.indexOf(a.kelompok) - urutKelompok.indexOf(b.kelompok) || a.name.localeCompare(b.name, "id"));
    } catch {
      // jatuh ke data contoh
    }
  }
  const urutKelompok = ["cetak", "finishing", "pond", "perakitan", "lainnya"];
  return PROCESSES.map((name, i) => ({
    id: i + 1,
    name,
    active: true,
    vendorCount: VENDOR_PROCESS_MAP.find(([p]) => p === name)?.[1].length ?? 0,
    kelompok: processGroupOf(name),
  })).sort((a, b) => urutKelompok.indexOf(a.kelompok) - urutKelompok.indexOf(b.kelompok) || a.name.localeCompare(b.name, "id"));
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
