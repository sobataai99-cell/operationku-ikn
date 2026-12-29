"use server";

import { revalidatePath } from "next/cache";
import { eq, like } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { formatDateTimeWib, nowStampIso } from "@/lib/format";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";
import { computePipelineStage, materialReady, parseFinishingPlan, parsePerakitanPlan, stageLabel, stageSelected } from "@/lib/pipeline";

/**
 * Aksi pipeline 10 tahap PO (Perakitan sesudah Pond, 2026-12-26).
 * Gerbang titik kontrol + hak ubah per tahap ditegakkan di server;
 * pesan penolakan bahasa awam. Semua perubahan masuk po_stage_events.
 */

export type PipelineResult = { ok: boolean; error?: string; message?: string };

function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}
function num(v: FormDataEntryValue | null): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

const isAdmin = (u: SessionUser) => hasFullAccess(u);
const roleIn = (u: SessionUser, roles: string[]) => isAdmin(u) || roles.some((r) => u.roles.includes(r));

type PoRow = typeof schema.pos.$inferSelect;

async function loadPo(poId: string): Promise<PoRow | null> {
  if (!db || !poId) return null;
  const rows = await db.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  return rows[0] ?? null;
}

async function vendorStages(poId: string): Promise<{ process: string; status: string; kelompok: string }[]> {
  if (!db) return [];
  const [stages, procs] = await Promise.all([
    db.select().from(schema.poStages).where(eq(schema.poStages.poId, poId)),
    db.select().from(schema.processes),
  ]);
  return stages.map((s) => {
    const proc = procs.find((p) => p.id === s.processId);
    return { process: proc?.name ?? "", status: s.status, kelompok: proc?.kelompok ?? "" };
  });
}

/** Hitung ulang tahap aktif dari keadaan terbaru lalu simpan. */
export async function refreshPipelineStage(poId: string): Promise<number> {
  if (!db) return 0;
  const po = await loadPo(poId);
  if (!po) return 0;
  const stage = computePipelineStage(po, await vendorStages(poId));
  if (stage !== po.pipelineStage) {
    await db.update(schema.pos).set({ pipelineStage: stage }).where(eq(schema.pos.id, poId));
  }
  return stage;
}

async function recordEvent(
  poId: string,
  stage: number,
  stageKey: string,
  event: string,
  user: SessionUser,
  opts: { fromValue?: string; toValue?: string; note?: string } = {},
) {
  if (!db) return;
  await db.insert(schema.poStageEvents).values({
    poId,
    stage,
    stageKey,
    event,
    fromValue: opts.fromValue ?? "",
    toValue: opts.toValue ?? "",
    actorName: user.name,
    actorRole: user.role,
    note: opts.note ?? "",
  });
}

function revalidatePo(poId: string) {
  for (const path of [
    "/", "/po", "/bahan", "/bahan/daftar", "/hpp", "/vendor/aktif", "/vendor/history",
    "/antrean/menunggu-bahan", "/antrean/desain", "/antrean/cetak",
    "/antrean/finishing", "/antrean/pond", "/antrean/perakitan", "/antrean/qc-packing", "/antrean/pengiriman",
  ]) revalidatePath(path);
  revalidatePath(`/po/${poId}`);
  revalidatePath(`/po/${poId}/surat-jalan`);
}

async function finish(poId: string, message: string): Promise<PipelineResult> {
  await refreshPipelineStage(poId);
  revalidatePo(poId);
  return { ok: true, message };
}

async function guard(roles: string[], pesanHak: string): Promise<{ user: SessionUser } | { error: PipelineResult }> {
  if (!db) return { error: { ok: false, error: "Database belum terhubung." } };
  const user = await getSessionUser();
  if (!user) return { error: { ok: false, error: "Kamu belum login." } };
  if (!roleIn(user, roles)) return { error: { ok: false, error: pesanHak } };
  // Log mencatat jabatan yang dipakai untuk aksi ini.
  const asRole = roles.find((r) => user.roles.includes(r));
  return { user: asRole ? { ...user, role: asRole } : user };
}

async function nextNumber(prefix: "SPK" | "SJ"): Promise<string> {
  const now = new Date();
  const base = `${prefix}/IKN/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/`;
  if (!db) return `${base}001`;
  const col = prefix === "SPK" ? schema.pos.spkNo : schema.pos.deliveryNoteNo;
  const rows = await db.select().from(schema.pos).where(like(col, `${base}%`));
  const used = new Set(rows.map((r) => (prefix === "SPK" ? r.spkNo : r.deliveryNoteNo)));
  // Nomor dokumen yang dibatalkan tetap terpakai di history — jangan
  // dipakai ulang untuk PO lain (pembalikan 2026-12-29).
  const events = await db.select({ event: schema.poStageEvents.event, fromValue: schema.poStageEvents.fromValue })
    .from(schema.poStageEvents).where(like(schema.poStageEvents.event, `%${base}%`));
  for (const e of events) {
    for (const m of `${e.event} ${e.fromValue}`.matchAll(new RegExp(base.replace(/\//g, "\\/") + "\\d+", "g"))) {
      used.add(m[0]);
    }
  }
  let n = used.size + 1;
  let candidate = `${base}${String(n).padStart(3, "0")}`;
  while (used.has(candidate)) {
    n++;
    candidate = `${base}${String(n).padStart(3, "0")}`;
  }
  return candidate;
}

/* ── Desain & SPK (sesudah Cek Bahan ACC) ─────────────────────────────────────────── */

export async function accDesign(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Desain"], "ACC desain hanya bisa dicatat Desain atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const kind = str(formData.get("kind")); // pelanggan | percetakan
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  if (kind !== "pelanggan" && kind !== "percetakan") return { ok: false, error: "Jenis ACC tidak dikenal." };
  if (!stageSelected(po.selectedStages, 3)) return { ok: false, error: "PO ini tidak melalui tahapan Desain & SPK (tidak dicentang sejak PO)." };
  if (stageSelected(po.selectedStages, 2) && !materialReady(po.materialStatus)) {
    return { ok: false, error: "Desain belum bisa di-ACC — bahan belum di-ACC Purchasing di menu BOM dan Stock (Cek Bahan dulu)." };
  }
  const today = nowStampIso();
  if (kind === "pelanggan") {
    if (po.designAccCustomerAt) return { ok: false, error: `ACC pelanggan sudah tercatat ${formatDateTimeWib(po.designAccCustomerAt)} oleh ${po.designAccCustomerBy}.` };
    await db!.update(schema.pos).set({ designAccCustomerAt: today, designAccCustomerBy: g.user.name }).where(eq(schema.pos.id, poId));
    await recordEvent(poId, 3, "desain", "Desain di-ACC pelanggan", g.user, { toValue: today });
    return finish(poId, "ACC pelanggan tercatat.");
  }
  if (po.designAccPrintAt) return { ok: false, error: `ACC percetakan sudah tercatat ${formatDateTimeWib(po.designAccPrintAt)} oleh ${po.designAccPrintBy}.` };
  await db!.update(schema.pos).set({ designAccPrintAt: today, designAccPrintBy: g.user.name }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 3, "desain", "Desain di-ACC percetakan", g.user, { toValue: today });
  return finish(poId, "ACC percetakan tercatat.");
}

export async function issueSpk(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Admin SPK & Tagih"], "SPK hanya bisa diterbitkan Admin SPK atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  if (po.spkNo) return { ok: false, error: `SPK sudah terbit: ${po.spkNo}.` };
  if (!stageSelected(po.selectedStages, 3)) return { ok: false, error: "PO ini tidak melalui tahapan Desain & SPK (tidak dicentang sejak PO)." };
  if (stageSelected(po.selectedStages, 2) && !materialReady(po.materialStatus)) {
    return { ok: false, error: "SPK belum bisa terbit — bahan belum di-ACC Purchasing di menu BOM dan Stock." };
  }
  if (!po.designAccCustomerAt || !po.designAccPrintAt) {
    const kurang = [
      !po.designAccCustomerAt ? "ACC pelanggan" : "",
      !po.designAccPrintAt ? "ACC percetakan" : "",
    ].filter(Boolean).join(" dan ");
    return { ok: false, error: `SPK belum bisa terbit — ${kurang} belum tercatat. Minta Desain mencatat ACC desain dulu.` };
  }
  const spkNo = await nextNumber("SPK");
  await db!.update(schema.pos).set({ spkNo, spkIssuedAt: nowStampIso(), spkIssuedBy: g.user.name }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 3, "desain", `SPK terbit: ${spkNo}`, g.user, { toValue: spkNo });
  return finish(poId, `SPK terbit: ${spkNo}. Koordinator Vendor bisa mendistribusikannya ke vendor.`);
}

/* ── Cek Bahan (status; ACC lewat BOM dan Stock) ───────────────────────────────────────── */

export async function setMaterialStatus(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Purchasing"], "Kesiapan bahan hanya bisa diubah Purchasing atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const status = str(formData.get("materialStatus"));
  const note = str(formData.get("materialNote"));
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  const allowed = ["cek_stok", "perlu_pesan", "stok_cukup"];
  if (!allowed.includes(status)) {
    return { ok: false, error: "Bahan siap hanya lewat ACC di menu BOM dan Stock (stok berkurang otomatis sejumlah BOM)." };
  }
  if (!stageSelected(po.selectedStages, 2)) return { ok: false, error: "PO ini tidak melalui tahapan Cek Bahan (tidak dicentang sejak PO)." };
  if (materialReady(po.materialStatus)) return { ok: false, error: "Bahan PO ini sudah di-ACC." };
  await db!.update(schema.pos).set({ materialStatus: status, materialNote: note || po.materialNote }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 2, "cek-bahan", `Cek bahan: ${status.replace(/_/g, " ")}`, g.user, {
    fromValue: po.materialStatus, toValue: status, note,
  });
  return finish(poId, "Status kesiapan bahan tersimpan.");
}

/* ── QC & Packing ───────────────────────────────────────────────────── */

export async function assignQc(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Koordinator Vendor"], "Petugas QC hanya bisa ditunjuk Koordinator Vendor atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const username = str(formData.get("qcOfficerUsername")).toLowerCase();
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  const rows = await db!.select().from(schema.users).where(eq(schema.users.username, username)).limit(1);
  if (rows.length === 0 || !rows[0].active) return { ok: false, error: "Pengguna petugas QC tidak ditemukan / tidak aktif." };
  await db!.update(schema.pos).set({ qcOfficerUsername: username, qcOfficerName: rows[0].name }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 8, "qc-packing", `Petugas QC ditunjuk: ${rows[0].name}`, g.user, {
    fromValue: po.qcOfficerName, toValue: rows[0].name,
  });
  return finish(poId, `Petugas QC sekarang ${rows[0].name}.`);
}

export async function submitQc(formData: FormData): Promise<PipelineResult> {
  if (!db) return { ok: false, error: "Database belum terhubung." };
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Kamu belum login." };
  const poId = str(formData.get("poId"));
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  if (!isAdmin(user) && user.username !== po.qcOfficerUsername) {
    return { ok: false, error: `QC PO ini ditunjuk ke ${po.qcOfficerName} — hanya petugas yang ditunjuk (atau Admin/Konsultan Sistem) yang bisa meloloskan/mereject.` };
  }
  const result = str(formData.get("qcResult")); // lolos | reject
  const passQty = num(formData.get("qcPassQty"));
  const rejectQty = num(formData.get("qcRejectQty"));
  const reason = str(formData.get("qcReason"));
  if (result !== "lolos" && result !== "reject") return { ok: false, error: "Hasil QC harus Lolos atau Reject." };
  if (!stageSelected(po.selectedStages, 8)) return { ok: false, error: "PO ini tidak melalui tahapan QC & Packing (tidak dicentang sejak PO)." };
  if (po.qcStatus === "perbaikan") return { ok: false, error: "Barang masih perbaikan sesudah reject — Koordinator Vendor menandai perbaikan selesai dulu, baru QC lagi." };
  if (po.qcStatus === "reject") return { ok: false, error: "QC reject menunggu keputusan Koordinator Vendor dulu." };
  const stages = await vendorStages(poId);
  const plan = [...parseFinishingPlan(po.finishingPlan), ...parsePerakitanPlan(po.perakitanPlan)];
  const planBelum = plan.filter(
    (proc) => !stages.some((x) => x.process.toLowerCase() === proc.toLowerCase() && (x.status === "selesai" || x.status === "lanjut")),
  );
  const vendorBelum =
    stages.some((s) => s.status !== "selesai" && s.status !== "lanjut") || planBelum.length > 0;
  const adaTahapVendor = [4, 5, 6, 7].some((n) => stageSelected(po.selectedStages, n));
  // Perakitan dicentang tanpa kepingan pun menahan QC: kepingannya
  // ditambah Koordinator Vendor di antrean Perakitan dulu.
  const perakitanTanpaKepingan =
    stageSelected(po.selectedStages, 7) &&
    parsePerakitanPlan(po.perakitanPlan).length === 0 &&
    !stages.some((x) => x.kelompok === "perakitan" || ["lem box", "lem samping", "lem hangtag", "lem manual", "vendor packing"].includes(x.process.toLowerCase()));
  if ((adaTahapVendor && stages.length === 0 && plan.length === 0) || vendorBelum || perakitanTanpaKepingan) {
    return { ok: false, error: "QC belum bisa dilakukan — tahap cetak/finishing/pond/perakitan vendor belum semua selesai." };
  }
  if (result === "reject" && !reason) return { ok: false, error: "Alasan reject wajib diisi." };
  if (rejectQty > po.qty || passQty > po.qty) {
    return { ok: false, error: `Qty lolos/reject tidak boleh melebihi qty PO (${po.qty} ${po.unit}).` };
  }
  // Reject mengurangi qty jadi: HPP per box menyesuaikan dari qty
  // lolos (biaya bahan/vendor tidak dobel, tidak dihapus). Biaya
  // rework dicatat invoice vendor terpisah bila ada tagihannya.
  const passEfektif =
    result === "reject" && rejectQty > 0 && passQty + rejectQty > po.qty
      ? po.qty - rejectQty
      : passQty;
  await db.update(schema.pos).set({
    qcStatus: result,
    qcPassQty: passEfektif || (result === "lolos" ? po.qty : 0),
    qcRejectQty: rejectQty,
    qcReason: reason,
    qcAt: nowStampIso(),
    qcBy: user.name,
    qcRejectDecision: result === "lolos" ? po.qcRejectDecision : "",
    qcRejectTarget: result === "lolos" ? po.qcRejectTarget : "",
  }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 8, "qc-packing",
    result === "lolos" ? `QC lolos (${passEfektif || po.qty} ${po.unit})` : `QC reject (${rejectQty} ${po.unit}, lolos ${passEfektif} ${po.unit}) — HPP per box menyesuaikan qty jadi, biaya tidak dobel. ${reason}`,
    user, { fromValue: po.qcStatus, toValue: result, note: reason });
  return finish(poId, result === "lolos" ? "QC lolos. Lanjut packing & kirim." : "QC reject tercatat. Menunggu keputusan Koordinator Vendor.");
}

export async function qcRejectDecision(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Koordinator Vendor"], "Keputusan reject QC hanya Koordinator Vendor atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const target = str(formData.get("qcRejectTarget")); // cetak | finishing | pond | perakitan | qc
  const decision = str(formData.get("qcRejectDecision"));
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  if (po.qcStatus !== "reject") return { ok: false, error: "PO ini tidak sedang QC reject." };
  if (!["cetak", "finishing", "pond", "perakitan", "qc"].includes(target)) return { ok: false, error: "Pilih barang balik ke mana: cetak, finishing, pond, perakitan (lem lepas/pemasangan), atau QC ulang." };
  const targetStage = target === "cetak" ? 4 : target === "finishing" ? 5 : target === "pond" ? 6 : target === "perakitan" ? 7 : 8;
  if (!stageSelected(po.selectedStages, targetStage)) {
    return { ok: false, error: "Barang tidak bisa balik ke tahapan yang tidak dilalui PO ini (tidak dicentang sejak PO)." };
  }
  if (!decision) return { ok: false, error: "Keputusan Koordinator Vendor wajib ditulis (mis. cetak ulang sebagian, sortir, dll)." };
  const nextStatus = target === "qc" ? "menunggu" : "perbaikan";
  await db!.update(schema.pos).set({ qcStatus: nextStatus, qcRejectTarget: target, qcRejectDecision: decision }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 8, "qc-packing",
    `Keputusan reject QC: balik ke ${target === "qc" ? "QC ulang" : target} — ${decision}`,
    g.user, { fromValue: "reject", toValue: nextStatus, note: decision });
  return finish(poId, target === "qc" ? "Keputusan tercatat. Barang masuk QC ulang." : `Keputusan tercatat. Barang balik ke ${target} untuk perbaikan.`);
}

export async function reworkDone(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Koordinator Vendor"], "Perbaikan sesudah reject hanya bisa ditandai selesai Koordinator Vendor atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  if (po.qcStatus !== "perbaikan") return { ok: false, error: "PO ini tidak sedang perbaikan." };
  await db!.update(schema.pos).set({ qcStatus: "menunggu" }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 8, "qc-packing", "Perbaikan selesai — masuk QC lagi", g.user, { fromValue: "perbaikan", toValue: "menunggu" });
  return finish(poId, "Perbaikan selesai. Petugas QC bisa memeriksa lagi.");
}

/* ── Packing, Pengiriman & surat jalan ────────────────────────── */

export async function packingAction(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Admin Produksi", "Koordinator Vendor"], "Packing/kirim/surat jalan hanya Admin Produksi, Koordinator Vendor, atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const action = str(formData.get("packingAction")); // packing | terjadwal | surat_jalan | terkirim | diterima
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  const today = nowStampIso();

  if (
    ["packing", "terjadwal", "surat_jalan", "terkirim"].includes(action) &&
    stageSelected(po.selectedStages, 8) &&
    po.qcStatus !== "lolos"
  ) {
    return { ok: false, error: "Belum bisa packing/kirim — QC belum lolos." };
  }
  if (["surat_jalan", "terkirim", "diterima"].includes(action) && !stageSelected(po.selectedStages, 9)) {
    return { ok: false, error: "PO ini tidak melalui tahapan Pengiriman (tidak dicentang sejak PO) — Selesai sesudah packing." };
  }
  if (action === "packing" || action === "terjadwal") {
    await db!.update(schema.pos).set({ packingStatus: action }).where(eq(schema.pos.id, poId));
    await recordEvent(poId, action === "packing" ? 8 : 9, action === "packing" ? "qc-packing" : "pengiriman", action === "packing" ? "Mulai packing" : "Packing selesai — siap kirim", g.user, { fromValue: po.packingStatus, toValue: action });
    return finish(poId, action === "packing" ? "Status packing tercatat." : "Pengiriman terjadwal.");
  }
  if (action === "surat_jalan") {
    if (po.deliveryNoteNo) return { ok: false, error: `Surat jalan sudah terbit: ${po.deliveryNoteNo}.` };
    const no = await nextNumber("SJ");
    await db!.update(schema.pos).set({ packingStatus: "surat_jalan", deliveryNoteNo: no, deliveryNoteAt: today }).where(eq(schema.pos.id, poId));
    await recordEvent(poId, 9, "pengiriman", `Surat jalan terbit: ${no}`, g.user, { toValue: no });
    return finish(poId, `Surat jalan terbit: ${no}. Bisa dicetak dari halaman surat jalan.`);
  }
  if (action === "terkirim") {
    if (!po.deliveryNoteNo) return { ok: false, error: "Belum bisa ditandai terkirim — surat jalan belum diterbitkan. Terbitkan surat jalan dulu." };
    const shipDate = str(formData.get("shipDate")) || today;
    await db!.update(schema.pos).set({ packingStatus: "terkirim", status: "terkirim", shipDate, shippedBy: g.user.name }).where(eq(schema.pos.id, poId));
    await recordEvent(poId, 9, "pengiriman", `Terkirim ke pelanggan (surat jalan ${po.deliveryNoteNo})`, g.user, { fromValue: po.packingStatus, toValue: "terkirim" });
    return finish(poId, "PO ditandai terkirim.");
  }
  if (action === "diterima") {
    if (po.packingStatus !== "terkirim") return { ok: false, error: "Bukti terima hanya bisa dicatat sesudah PO terkirim." };
    const receiver = str(formData.get("receiverName")) || po.customer;
    const receivedAt = str(formData.get("receivedAt")) || today;
    await db!.update(schema.pos).set({
      packingStatus: "diterima", status: "selesai", receivedAt, receivedBy: g.user.name, receiverName: receiver,
    }).where(eq(schema.pos.id, poId));
    await recordEvent(poId, 10, "selesai", `Diterima pelanggan — Selesai — bukti terima oleh ${receiver}`, g.user, { fromValue: "terkirim", toValue: "diterima" });
    return finish(poId, "Bukti terima tercatat — PO Selesai. Register HPP menunggu validasi Finance.");
  }
  return { ok: false, error: "Aksi packing/kirim tidak dikenal." };
}

/* ── Validasi Register HPP (bukan tahapan rangkaian) ─────────────────────────────────────────── */

export async function validateHpp(formData: FormData): Promise<PipelineResult> {
  const g = await guard(["Finance"], "Validasi HPP hanya bisa dilakukan Finance atau Admin/Konsultan Sistem.");
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  if (po.hppValidatedAt) return { ok: false, error: `HPP sudah divalidasi ${formatDateTimeWib(po.hppValidatedAt)} oleh ${po.hppValidatedBy}.` };
  if (computePipelineStage(po, await vendorStages(poId)) < 10) {
    return { ok: false, error: "Validasi HPP menunggu PO Selesai dulu, sesuai urutan tahapan yang dilalui." };
  }
  await db!.update(schema.pos).set({
    hppValidatedAt: nowStampIso(),
    hppValidatedBy: g.user.name,
  }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 10, "selesai", "Register HPP divalidasi Finance", g.user, { toValue: "validasi-hpp" });
  return finish(poId, "Register HPP tervalidasi Finance.");
}

/* ── Keluhan pelanggan (tagihan pelanggan wilayah Kledo/keuangan) ─── */

export async function invoiceAction(formData: FormData): Promise<PipelineResult> {
  const action = str(formData.get("invoiceAction"));
  const g = await guard(
    ["Admin SPK & Tagih", "Finance", "Admin Produksi", "Koordinator Vendor"],
    "Keluhan hanya bisa dicatat petugas terkait atau Admin/Konsultan Sistem.",
  );
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahapan tidak bisa dilanjutkan." };
  if (action !== "keluhan") {
    return { ok: false, error: "Tagihan pelanggan tidak diurus di OperationKu — faktur dan piutang resmi di Kledo/keuangan." };
  }
  const text = str(formData.get("complaint"));
  if (!text) return { ok: false, error: "Isi keluhan wajib ditulis." };
  const today = nowStampIso();
  const entry = `[${formatDateTimeWib(today)} — ${g.user.name}] ${text}`;
  await db!.update(schema.pos).set({ complaint: po.complaint ? `${po.complaint}\n${entry}` : entry }).where(eq(schema.pos.id, poId));
  await recordEvent(poId, 10, "selesai", `Keluhan pelanggan dicatat: ${text}`, g.user, { note: text });
  return finish(poId, "Keluhan tercatat menempel di PO.");
}

/** Label tahap aktif untuk pesan (dipakai halaman bila perlu). */
export async function currentStageLabel(poId: string): Promise<string> {
  const po = await loadPo(poId);
  return po ? stageLabel(po.pipelineStage) : "";
}
