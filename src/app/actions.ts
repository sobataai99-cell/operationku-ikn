"use server";

import { revalidatePath } from "next/cache";
import { eq, and, asc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { applyReceipt, applyUsage } from "@/lib/average";
import { nowStampIso, todayIso } from "@/lib/format";
import { can, isFullAccessRole, moduleLevel, hasFullAccess } from "@/lib/rbac";
import { getSessionUser } from "@/lib/auth";
import { refreshPipelineStage } from "@/app/actions-pipeline";
import { ensurePlannedStages } from "@/lib/planned-stages";
import { SKU_PREFIX_BAHAN, resolveSku } from "@/lib/sku";
import {
  ALL_SELECTABLE_KEYS,
  computePipelineStage,
  isFinishingProcess,
  isPerakitanProcess,
  parseFinishingPlan,
  parsePerakitanPlan,
  parseSelectedStages,
  processStageKey,
  processStageNumber,
  PROCESS_GROUPS,
  defaultProcessGroup,
  stageSelected,
  serializeFinishingPlan,
  serializeSelectedStages,
} from "@/lib/pipeline";

export type ActionResult = { ok: boolean; error?: string; message?: string; poId?: string };

function noDb(): ActionResult {
  return { ok: false, error: "Database belum terhubung — isi DATABASE_URL di .env.local dulu, lalu migrasi + seed." };
}

function num(v: FormDataEntryValue | null, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

async function roleAllowed(roles: string[]): Promise<boolean> {
  const u = await getSessionUser();
  return !!u && (hasFullAccess(u) || roles.some((r) => u.roles.includes(r)));
}

function revalidateAll(poId?: string) {
  for (const path of [
    "/", "/po", "/vendor", "/vendor/aktif", "/vendor/history", "/bahan", "/bahan/daftar",
    "/invoice", "/hpp", "/laporan", "/master",
    "/antrean/menunggu-bahan", "/antrean/desain", "/antrean/cetak",
    "/antrean/finishing", "/antrean/pond", "/antrean/perakitan", "/antrean/qc-packing", "/antrean/pengiriman",
  ]) revalidatePath(path);
  if (poId) revalidatePath(`/po/${poId}`);
}

/** Tambah/kurang saldo satu posisi stok (Gudang bila vendorId kosong). */
async function adjustPosition(materialId: number, vendorId: number | null, delta: number): Promise<boolean> {
  if (!db) return false;
  const key = vendorId ? `vendor:${vendorId}` : "gudang";
  const rows = await db
    .select()
    .from(schema.materialStockPositions)
    .where(and(eq(schema.materialStockPositions.materialId, materialId), eq(schema.materialStockPositions.positionKey, key)))
    .limit(1);
  const current = rows[0]?.qty ?? 0;
  if (current + delta < 0) return false;
  if (rows[0]) {
    await db
      .update(schema.materialStockPositions)
      .set({ qty: current + delta, updatedAt: new Date() })
      .where(eq(schema.materialStockPositions.id, rows[0].id));
  } else {
    await db.insert(schema.materialStockPositions).values({ materialId, vendorId, positionKey: key, qty: delta });
  }
  return true;
}

/* ------------------------- PO & tahap ------------------------- */

export async function addPo(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!can(await moduleLevel("Pesanan (PO)"), "kelola")) {
    return { ok: false, error: "Hak aksesmu tidak bisa menambah PO." };
  }
  const kledoNo = str(formData.get("kledoNo"));
  const customer = str(formData.get("customer"));
  const product = str(formData.get("product"));
  const qty = num(formData.get("qty"));
  const poDate = str(formData.get("poDate")) || todayIso();
  const dueDate = str(formData.get("dueDate"));
  if (!customer || !product || qty <= 0) return { ok: false, error: "Pelanggan, produk, dan jumlah wajib diisi." };
  // Tahapan yang dilalui sejak PO (centangan tahapan + centangan
  // proses finishing cetak + proses perakitan terpisah; Amir
  // 2026-12-26: mencentang proses otomatis mencentang tahapannya,
  // mengosongkan tahapan Perakitan mengosongkan kepingannya).
  const tahapanKeys = formData.getAll("selectedStages").map((v) => str(v)).filter(Boolean);
  const finishingPilih = formData.getAll("finishingProcesses").map((v) => str(v)).filter(Boolean);
  const perakitanPilih = formData.getAll("perakitanProcesses").map((v) => str(v)).filter(Boolean);
  const adaCentangan =
    formData.has("tahapanDitandai") || tahapanKeys.length > 0 || finishingPilih.length > 0 || perakitanPilih.length > 0;
  let selectedStages = "";
  let finishingPlan: string[] = [];
  let perakitanPlan: string[] = [];
  if (adaCentangan) {
    const tidakDikenal = tahapanKeys.filter((k) => !ALL_SELECTABLE_KEYS.includes(k));
    if (tidakDikenal.length > 0) return { ok: false, error: `Tahapan tidak dikenal: ${tidakDikenal.join(", ")}.` };
    const keys = new Set(tahapanKeys);
    keys.delete("finishing");
    const procs = await db.select().from(schema.processes);
    const validasiKepingan = (
      pilih: string[],
      pred: (name: string, kelompok: string) => boolean,
      label: string,
    ): string[] | { error: string } => {
      if (pilih.length === 0) return [];
      if (pilih.length > 5) return { error: `Proses ${label} paling banyak 5 proses.` };
      const valid = procs.filter((x) => x.active && pred(x.name, x.kelompok)).map((x) => x.name);
      const urut = valid.filter((nama) => pilih.some((x) => x.toLowerCase() === nama.toLowerCase()));
      if (urut.length !== new Set(pilih.map((x) => x.toLowerCase())).size) {
        return {
          error:
            label === "perakitan"
              ? "Ada proses perakitan yang tidak terdaftar sebagai kelompok Perakitan di Jenis Proses."
              : "Ada proses finishing yang tidak terdaftar sebagai finishing cetak di Jenis Proses (pengeleman/pemasangan box masuk proses perakitan).",
        };
      }
      return urut;
    };
    const fin = validasiKepingan(finishingPilih, isFinishingProcess, "finishing");
    if (!Array.isArray(fin)) return { ok: false, error: fin.error };
    finishingPlan = fin;
    if (finishingPlan.length > 0) keys.add("finishing");
    // Tahapan Perakitan tidak dicentang = kepingannya dikosongkan,
    // kecuali proses perakitan dicentang (otomatis mencentang tahap).
    const rak = validasiKepingan(perakitanPilih, isPerakitanProcess, "perakitan");
    if (!Array.isArray(rak)) return { ok: false, error: rak.error };
    perakitanPlan = rak;
    if (perakitanPlan.length > 0) keys.add("perakitan");
    selectedStages = serializeSelectedStages([...keys]);
  }
  const existing = await db.select({ id: schema.pos.id }).from(schema.pos);
  const requestedId = str(formData.get("poNo"));
  if (requestedId && existing.some((x) => x.id.toLowerCase() === requestedId.toLowerCase())) {
    return { ok: false, error: `Nomor PO ${requestedId} sudah ada — tidak boleh dobel.` };
  }
  const maxSuffix = existing.reduce((mx, x) => {
    const m = x.id.match(/-(\d+)$/);
    return m ? Math.max(mx, Number(m[1])) : mx;
  }, 0);
  const id = requestedId || `PO-${new Date().getFullYear()}-${String(maxSuffix + 1).padStart(3, "0")}`;
  try {
    await db.insert(schema.pos).values({
      id,
      kledoNo: kledoNo || id,
      customer,
      product,
      qty,
      unit: str(formData.get("unit")) || "box",
      poDate,
      dueDate,
      status: "berjalan",
      notes: str(formData.get("notes")),
      isExample: false,
      selectedStages,
      finishingPlan: serializeFinishingPlan(finishingPlan),
      perakitanPlan: serializeFinishingPlan(perakitanPlan),
      pipelineStage: computePipelineStage(
        {
          spkNo: "", materialStatus: "cek_stok", qcStatus: "menunggu", qcRejectTarget: "",
          packingStatus: "belum", receivedAt: "", hppValidatedAt: "", invoiceStatus: "belum",
          selectedStages,
          finishingPlan: serializeFinishingPlan(finishingPlan),
          perakitanPlan: serializeFinishingPlan(perakitanPlan),
        },
        [],
      ),
    });
    await db.insert(schema.hppRegisters).values({ poId: id, shippingCost: 0, otherCost: 0 });
    const actor = await getSessionUser();
    await db.insert(schema.poStageEvents).values({
      poId: id, stage: 1, stageKey: "po",
      event: `PO tercatat — tahapan dilalui: ${parseSelectedStages(selectedStages).length === 8 ? "lengkap" : parseSelectedStages(selectedStages).length + " tahapan terpilih"}${finishingPlan.length ? ` • finishing ${finishingPlan.join(" → ")}` : selectedStages && !parseSelectedStages(selectedStages).includes(5) ? " • tanpa finishing" : ""}${perakitanPlan.length ? ` • perakitan ${perakitanPlan.join(" → ")}` : selectedStages && !parseSelectedStages(selectedStages).includes(7) ? " • tanpa perakitan" : ""}`,
      actorName: actor?.name ?? "", actorRole: actor?.roles.join(" + ") ?? "",
    });
    // Baris tahap vendor rencana (belum_vendor) sejak PO.
    await ensurePlannedStages(id).catch(() => undefined);
    revalidateAll(id);
    return { ok: true, poId: id, message: `PO ${kledoNo || id} tercatat.` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan PO" };
  }
}

/**
 * Pembungkus untuk komponen klien (StageForms): form di komponen klien
 * hanya menerima Server Action yang mengembalikan void. Hasil {ok,error}
 * tetap dicatat di server, tapi tidak ditampilkan ke pengguna untuk saat ini.
 */
export async function addStageAction(formData: FormData): Promise<void> {
  await addStage(formData);
}

export async function addStage(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!(await roleAllowed(["Koordinator Vendor"]))) {
    return { ok: false, error: "Tahapan pengerjaan hanya bisa ditentukan Koordinator Vendor atau Admin/Konsultan Sistem." };
  }
  const poId = str(formData.get("poId"));
  const processId = num(formData.get("processId"));
  const vendorId = num(formData.get("vendorId"));
  if (!poId || !processId || !vendorId) return { ok: false, error: "PO, proses, dan vendor wajib dipilih." };
  try {
    const [poRows, procRows, vendRows] = await Promise.all([
      db.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1),
      db.select().from(schema.processes).where(eq(schema.processes.id, processId)).limit(1),
      db.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1),
    ]);
    const po = poRows[0];
    if (po?.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tahap vendor tidak bisa ditambah." };
    const processName = procRows[0]?.name ?? "";
    const kelompokProses = procRows[0]?.kelompok ?? "";
    if (po) {
      const tahapProses = processStageNumber(processName, kelompokProses);
      if (!stageSelected(po.selectedStages, tahapProses)) {
        return { ok: false, error: `Tahap ${processName} tidak dilalui PO ini (tidak dicentang sejak PO).` };
      }
      const plan =
        tahapProses === 7 ? parsePerakitanPlan(po.perakitanPlan) : parseFinishingPlan(po.finishingPlan);
      if ((tahapProses === 5 || tahapProses === 7) && plan.length > 0 && !plan.some((x) => x.toLowerCase() === processName.toLowerCase())) {
        return { ok: false, error: `Proses ${processName} tidak ada di kepingan ${tahapProses === 7 ? "perakitan" : "finishing"} PO ini (${plan.join(" → ")}).` };
      }
    }
    if (po && processName.toLowerCase() === "cetak") {
      if (stageSelected(po.selectedStages, 3) && !po.spkNo) return { ok: false, error: "Cetak belum bisa dimulai — SPK belum terbit (ACC desain + SPK Admin SPK dulu)." };
      if (stageSelected(po.selectedStages, 2) && po.materialStatus !== "siap" && po.materialStatus !== "dititipkan") {
        return { ok: false, error: "Cetak belum bisa dimulai — bahan belum siap/dititipkan (Purchasing menyiapkan bahan dulu)." };
      }
    }
    const existing = await db.select().from(schema.poStages).where(eq(schema.poStages.poId, poId));
    if (po) {
      const tahapProses = processStageNumber(processName, kelompokProses);
      const plan =
        tahapProses === 7 ? parsePerakitanPlan(po.perakitanPlan) : parseFinishingPlan(po.finishingPlan);
      const sudahAda = existing.some((x) => x.processId === processId && x.status !== "reject");
      const kepinganRencana = (tahapProses === 5 || tahapProses === 7) && plan.some((x) => x.toLowerCase() === processName.toLowerCase());
      if (sudahAda && kepinganRencana) {
        return { ok: false, error: `Tahap ${processName} sudah ada untuk PO ini — ubah tahap yang ada, jangan dobel.` };
      }
    }
    const seq = existing.reduce((m, s) => Math.max(m, s.seq), 0) + 1;
    await db.insert(schema.poStages).values({ poId, seq, processId, vendorId, status: "dikirim", dateIn: nowStampIso(), qtyIn: 0 });
    const actor = await getSessionUser();
    await db.insert(schema.poStageEvents).values({
      poId, stage: processStageNumber(processName, kelompokProses),
      stageKey: processStageKey(processName, kelompokProses),
      event: `Tahap ${processName} ditambahkan — vendor ${vendRows[0]?.name ?? ""} (SPK didistribusikan)`,
      actorName: actor?.name ?? "", actorRole: actor?.roles.join(" + ") ?? "",
    });
    await refreshPipelineStage(poId);
    revalidateAll(poId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menambah tahap" };
  }
}

export async function updateStage(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!(await roleAllowed(["Koordinator Vendor", "Admin Produksi"]))) {
    return { ok: false, error: "Tahap vendor hanya bisa diupdate Koordinator Vendor, Admin Produksi, atau Admin/Konsultan Sistem." };
  }
  const stageId = num(formData.get("stageId"));
  const poId = str(formData.get("poId"));
  const status = str(formData.get("status"));
  const dateOut = str(formData.get("dateOut"));
  const qtyDone = num(formData.get("qtyDone"));
  const qtyReject = num(formData.get("qtyReject"));
  if (!stageId || !poId || !status) return { ok: false, error: "Data tahap tidak lengkap." };
  try {
    const [stageRows, poRows] = await Promise.all([
      db.select().from(schema.poStages).where(eq(schema.poStages.id, stageId)).limit(1),
      db.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1),
    ]);
    const stageRow = stageRows[0];
    const po = poRows[0];
    if (po?.status === "batal" || stageRow?.status === "batal") {
      return { ok: false, error: "PO/tahap ini sudah BATAL — tidak bisa diubah lagi." };
    }
    if (stageRow && po && (status === "dikerjakan" || status === "selesai" || status === "lanjut")) {
      const procRows = await db.select().from(schema.processes).where(eq(schema.processes.id, stageRow.processId)).limit(1);
      if ((procRows[0]?.name ?? "").toLowerCase() === "cetak") {
        if (stageSelected(po.selectedStages, 3) && !po.spkNo) return { ok: false, error: "Cetak belum bisa dimulai — SPK belum terbit." };
        if (stageSelected(po.selectedStages, 2) && po.materialStatus !== "siap" && po.materialStatus !== "dititipkan") {
          return { ok: false, error: "Cetak belum bisa dimulai — bahan belum siap/dititipkan." };
        }
      }
    }
    await db
      .update(schema.poStages)
      .set({
        status,
        // Tanggal selesai: kosong = stamp sekarang (dengan jam). Bila form
        // mengirim tanggal yang sama dengan stamp lama, stamp dipertahankan
        // supaya jam selesainya tidak hilang saat edit lain.
        dateOut:
          (status === "selesai" || status === "lanjut") && !dateOut
            ? nowStampIso()
            : dateOut && stageRow?.dateOut.includes("T") && dateOut === stageRow.dateOut.slice(0, 10)
              ? stageRow.dateOut
              : dateOut,
        qtyDone,
        qtyReject,
        note: str(formData.get("note")),
        vendorNote: str(formData.get("vendorNote")),
        updatedAt: new Date(),
      })
      .where(eq(schema.poStages.id, stageId));
    const actor = await getSessionUser();
    await db.insert(schema.activityLog).values({
      poId,
      actor: actor ? `${actor.name} (${actor.role})` : "Koordinator",
      action: `Tahap ${stageId} diubah ke status ${status}`,
      note: str(formData.get("note")),
    });
    if (stageRow) {
      const procRows = await db.select().from(schema.processes).where(eq(schema.processes.id, stageRow.processId)).limit(1);
      const processName = procRows[0]?.name ?? "Proses";
      await db.insert(schema.poStageEvents).values({
        poId, stage: processStageNumber(processName, procRows[0]?.kelompok),
        stageKey: processStageKey(processName, procRows[0]?.kelompok),
        event: `Tahap ${processName} → ${status}`,
        fromValue: stageRow.status, toValue: status,
        actorName: actor?.name ?? "", actorRole: actor?.roles.join(" + ") ?? "",
        note: str(formData.get("note")),
      });
    }
    // Semua tahap vendor selesai = lanjut QC, bukan PO selesai (pipeline 10 tahap).
    await refreshPipelineStage(poId);
    revalidateAll(poId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan tahap" };
  }
}

export async function markPoShipped(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!(await roleAllowed(["Admin Produksi", "Koordinator Vendor"]))) {
    return { ok: false, error: "Pengiriman hanya bisa dicatat Admin Produksi, Koordinator Vendor, atau Admin/Konsultan Sistem." };
  }
  const poId = str(formData.get("poId"));
  const shipDate = str(formData.get("shipDate")) || nowStampIso();
  if (!poId) return { ok: false, error: "PO tidak ditemukan." };
  try {
    const poRows = await db.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
    const po = poRows[0];
    if (!po) return { ok: false, error: "PO tidak ditemukan." };
    if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — tidak bisa dikirim." };
    if (!stageSelected(po.selectedStages, 9)) return { ok: false, error: "PO ini tidak melalui tahapan Pengiriman (tidak dicentang sejak PO)." };
    if (stageSelected(po.selectedStages, 8) && po.qcStatus !== "lolos") return { ok: false, error: "Belum bisa terkirim — QC belum lolos." };
    if (!po.deliveryNoteNo) return { ok: false, error: "Belum bisa terkirim — surat jalan belum diterbitkan." };
    const actor = await getSessionUser();
    await db.update(schema.pos).set({ status: "terkirim", shipDate, packingStatus: "terkirim", shippedBy: actor?.name ?? "" }).where(eq(schema.pos.id, poId));
    await db.insert(schema.poStageEvents).values({
      poId, stage: 9, stageKey: "pengiriman",
      event: `Terkirim ke pelanggan (surat jalan ${po.deliveryNoteNo})`,
      actorName: actor?.name ?? "", actorRole: actor?.roles.join(" + ") ?? "",
    });
    await refreshPipelineStage(poId);
    revalidateAll(poId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menandai terkirim" };
  }
}

/* ------------------------- Bahan (sistem average) ------------------------- */


/**
 * Bahan masuk menutup kekurangan BOM yang sudah ACC (bahan menyusul):
 * alokasikan dari posisi masuk yang sama, urut deadline PO. Kekurangan
 * terbaca dari baris BOM yang sama (qty - deductedQty) — tidak dobel.
 */
async function allocateBomShortages(
  materialId: number,
  vendorId: number | null,
  incomingQty: number,
  state: { qty: number; avgCost: number; totalValue: number },
): Promise<{ poId: string; take: number }[]> {
  const alokasi: { poId: string; take: number }[] = [];
  if (!db || incomingQty <= 0) return alokasi;
  const [bomRows, poRows] = await Promise.all([
    db.select().from(schema.poBomItems).where(eq(schema.poBomItems.materialId, materialId)),
    db.select().from(schema.pos),
  ]);
  const antre = bomRows
    .map((b) => ({ b, po: poRows.find((x) => x.id === b.poId) }))
    .filter(
      (x): x is { b: typeof bomRows[number]; po: typeof poRows[number] } =>
        !!x.po &&
        (x.po.materialStatus === "siap" || x.po.materialStatus === "dititipkan") &&
        x.b.qty > x.b.deductedQty,
    )
    .sort(
      (a, b2) =>
        (a.po.dueDate || "9999-12-31").localeCompare(b2.po.dueDate || "9999-12-31") ||
        a.po.id.localeCompare(b2.po.id),
    );
  let sisaMasuk = incomingQty;
  const actor = await getSessionUser();
  for (const { b, po } of antre) {
    if (sisaMasuk <= 0) break;
    const take = Math.min(b.qty - b.deductedQty, sisaMasuk);
    if (take <= 0) continue;
    if (!(await adjustPosition(materialId, vendorId, -take))) break;
    const r = applyUsage(state, take);
    state.qty = r.qty; state.avgCost = r.avgCost; state.totalValue = r.totalValue;
    await db.update(schema.materials)
      .set({ qtyOnHand: r.qty, avgCost: r.avgCost, totalValue: r.totalValue })
      .where(eq(schema.materials.id, materialId));
    await db.update(schema.poBomItems)
      .set({ deductedQty: b.deductedQty + take, updatedAt: new Date() })
      .where(eq(schema.poBomItems.id, b.id));
    await db.insert(schema.materialMovements).values({
      materialId, type: "pakai", qty: take, unitCost: r.avgBefore,
      avgBefore: r.avgBefore, avgAfter: r.avgAfter,
      qtyBefore: r.qtyBefore, qtyAfter: r.qtyAfter,
      poId: po.id, vendorId, note: "Bahan menyusul datang — menutup kekurangan BOM",
    });
    await db.insert(schema.materialUsages).values({
      poId: po.id, materialId, vendorId, qty: take,
      unitCost: r.avgBefore, totalCost: take * r.avgBefore,
      note: "BOM menyusul — bahan datang",
    });
    if (vendorId) {
      const cons = await db.select().from(schema.consignments)
        .where(and(eq(schema.consignments.materialId, materialId), eq(schema.consignments.vendorId, vendorId)))
        .orderBy(asc(schema.consignments.id));
      let rem = take;
      for (const c of cons) {
        if (rem <= 0) break;
        const sisa = c.qtyTitip - c.qtyTerpakai;
        if (sisa <= 0) continue;
        const t = Math.min(sisa, rem);
        await db.update(schema.consignments).set({ qtyTerpakai: c.qtyTerpakai + t })
          .where(eq(schema.consignments.id, c.id));
        rem -= t;
      }
    }
    const semuaBom = await db.select().from(schema.poBomItems)
      .where(eq(schema.poBomItems.poId, po.id));
    const lengkap = semuaBom.every((x) =>
      x.id === b.id ? b.deductedQty + take >= x.qty : x.deductedQty >= x.qty,
    );
    if (lengkap) {
      await db.update(schema.pos).set({ purchasingStatus: "siap" }).where(eq(schema.pos.id, po.id));
    }
    await db.insert(schema.poStageEvents).values({
      poId: po.id, stage: 2, stageKey: "cek-bahan",
      event: lengkap
        ? "Bahan menyusul datang — kekurangan BOM tertutup, bahan lengkap"
        : `Bahan menyusul datang ${take.toLocaleString("id-ID")} — kekurangan BOM berkurang`,
      actorName: actor?.name ?? "", actorRole: actor?.roles.join(" + ") ?? "",
    });
    sisaMasuk -= take;
    alokasi.push({ poId: po.id, take });
  }
  return alokasi;
}

/** Bahan masuk: rata-rata tertimbang dihitung di src/lib/average.ts. */
export async function receiveMaterial(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const sku = str(formData.get("sku"));
  const qty = num(formData.get("qty"));
  const unitCost = num(formData.get("unitCost"));
  const note = str(formData.get("note"));
  const vendorId = num(formData.get("vendorId"));
  if (!sku || qty <= 0 || unitCost < 0) return { ok: false, error: "SKU, jumlah, dan harga per satuan wajib diisi." };
  try {
    const rows = await db.select().from(schema.materials).where(eq(schema.materials.sku, sku)).limit(1);
    if (rows.length === 0) return { ok: false, error: `Bahan ${sku} tidak ditemukan di Data Master.` };
    const m = rows[0];
    const r = applyReceipt({ qty: m.qtyOnHand, avgCost: m.avgCost, totalValue: m.totalValue }, qty, unitCost);
    await db.update(schema.materials).set({ qtyOnHand: r.qty, avgCost: r.avgCost, totalValue: r.totalValue }).where(eq(schema.materials.id, m.id));
    await adjustPosition(m.id, vendorId || null, qty);
    if (vendorId) {
      await db.insert(schema.consignments).values({
        materialId: m.id, vendorId, qtyTitip: qty, qtyTerpakai: 0,
        date: todayIso(), note: note || "Bahan masuk langsung Di Vendor",
      });
    }
    await db.insert(schema.materialMovements).values({
      materialId: m.id,
      type: "masuk",
      qty,
      unitCost,
      avgBefore: r.avgBefore,
      avgAfter: r.avgAfter,
      qtyBefore: r.qtyBefore,
      qtyAfter: r.qtyAfter,
      vendorId: vendorId || null,
      note,
    });
    const alokasi = await allocateBomShortages(m.id, vendorId || null, qty, {
      qty: r.qty, avgCost: r.avgCost, totalValue: r.totalValue,
    });
    const posisiNama = vendorId
      ? `Di Vendor ${(await db.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1))[0]?.name ?? ""}`.trim()
      : "Gudang";
    const sisaPosisi = (await db.select().from(schema.materialStockPositions)
      .where(and(eq(schema.materialStockPositions.materialId, m.id),
        eq(schema.materialStockPositions.positionKey, vendorId ? `vendor:${vendorId}` : "gudang"))).limit(1))[0]?.qty ?? 0;
    const fmt = (n: number) => n.toLocaleString("id-ID");
    const pesanAlokasi = alokasi.length
      ? ` ${fmt(alokasi.reduce((a, x) => a + x.take, 0))} langsung menutup kekurangan BOM ${alokasi.map((x) => `PO ${x.poId} (${fmt(x.take)})`).join(", ")} yang sudah ACC — karena itu stok tidak bertambah sebanyak yang masuk.`
      : "";
    const message = `Bahan masuk ${fmt(qty)} ${m.unit} ${m.name} ke ${posisiNama} tercatat.${pesanAlokasi} Stok tersisa di ${posisiNama}: ${fmt(sisaPosisi)} ${m.unit}.`;
    revalidatePath("/bahan");
  revalidatePath("/bahan/daftar");
    revalidatePath("/antrean/menunggu-bahan");
    revalidatePath("/");
    revalidatePath("/po");
    revalidatePath("/hpp");
    return { ok: true, message };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mencatat bahan masuk" };
  }
}

/**
 * Bahan dipakai untuk satu PO: stok berkurang, avg_cost TIDAK berubah.
 * Biaya dicatat sebagai snapshot (qty x avg saat itu) untuk Register HPP,
 * dan titipan di vendor itu ikut berkurang.
 */
export async function useMaterial(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!(await roleAllowed(["Purchasing", "Koordinator Vendor"]))) {
    return { ok: false, error: "Pemakaian bahan hanya bisa dicatat Purchasing, Koordinator Vendor, atau Admin/Konsultan Sistem." };
  }
  const poId = str(formData.get("poId"));
  const sku = str(formData.get("sku"));
  const vendorId = num(formData.get("vendorId"));
  const qty = num(formData.get("qty"));
  const note = str(formData.get("note"));
  if (!poId || !sku || qty <= 0) return { ok: false, error: "PO, bahan, dan jumlah pakai wajib diisi." };
  try {
    const poCek = await db.select({ status: schema.pos.status }).from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
    if (poCek[0]?.status === "batal") return { ok: false, error: "PO ini sudah BATAL — pemakaian bahan tidak bisa dicatat lagi." };
    const rows = await db.select().from(schema.materials).where(eq(schema.materials.sku, sku)).limit(1);
    if (rows.length === 0) return { ok: false, error: `Bahan ${sku} tidak ditemukan.` };
    const m = rows[0];
    let r;
    try {
      r = applyUsage({ qty: m.qtyOnHand, avgCost: m.avgCost, totalValue: m.totalValue }, qty);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Stok tidak cukup" };
    }
    if (!(await adjustPosition(m.id, vendorId || null, -qty))) {
      return { ok: false, error: `Stok di posisi ${vendorId ? "vendor itu" : "Gudang"} tidak cukup untuk pemakaian ini.` };
    }
    await db.update(schema.materials).set({ qtyOnHand: r.qty, avgCost: r.avgCost, totalValue: r.totalValue }).where(eq(schema.materials.id, m.id));
    await db.insert(schema.materialMovements).values({
      materialId: m.id,
      type: "pakai",
      qty,
      unitCost: m.avgCost,
      avgBefore: r.avgBefore,
      avgAfter: r.avgAfter,
      qtyBefore: r.qtyBefore,
      qtyAfter: r.qtyAfter,
      poId,
      vendorId: vendorId || null,
      note,
    });
    await db.insert(schema.materialUsages).values({
      poId,
      materialId: m.id,
      vendorId: vendorId || null,
      qty,
      unitCost: m.avgCost,
      totalCost: qty * m.avgCost,
      note,
    });
    if (vendorId) {
      const cons = await db
        .select()
        .from(schema.consignments)
        .where(and(eq(schema.consignments.materialId, m.id), eq(schema.consignments.vendorId, vendorId)))
        .orderBy(asc(schema.consignments.id));
      let remaining = qty;
      for (const c of cons) {
        if (remaining <= 0) break;
        const sisa = c.qtyTitip - c.qtyTerpakai;
        if (sisa <= 0) continue;
        const take = Math.min(sisa, remaining);
        await db.update(schema.consignments).set({ qtyTerpakai: c.qtyTerpakai + take }).where(eq(schema.consignments.id, c.id));
        remaining -= take;
      }
    }
    revalidateAll(poId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mencatat pemakaian bahan" };
  }
}

/**
 * Pindah Lokasi (Amir 2026-12-25): memindah stok yang sudah ada antar
 * lokasi — Gudang <-> Di Vendor, atau antar vendor. Bahan Masuk sudah
 * langsung memilih tujuan; ini hanya perpindahan saldo posisi yang
 * sama, total stok tidak berubah, pergerakan + riwayat titipan
 * mengikuti. Server menolak asal = tujuan dan qty melebihi tersedia.
 */
export async function moveMaterialLocation(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const sku = str(formData.get("sku"));
  const fromVendorId = num(formData.get("fromVendorId")) || null;
  const toVendorId = num(formData.get("toVendorId")) || null;
  const qty = num(formData.get("qty"));
  const note = str(formData.get("note"));
  if (!sku || qty <= 0) return { ok: false, error: "Bahan dan qty dipindah wajib diisi." };
  if (fromVendorId === toVendorId) {
    return { ok: false, error: "Lokasi tujuan tidak boleh sama dengan lokasi asal." };
  }
  try {
    const rows = await db.select().from(schema.materials).where(eq(schema.materials.sku, sku)).limit(1);
    const m = rows[0];
    if (!m) return { ok: false, error: `Bahan ${sku} tidak ditemukan di master Bahan.` };
    const vendorName = async (id: number | null) => {
      if (!id) return "Gudang";
      const v = (await db!.select().from(schema.vendors).where(eq(schema.vendors.id, id)).limit(1))[0];
      if (!v || !v.active) throw new Error("Vendor lokasi tidak ditemukan / tidak aktif.");
      return `Di Vendor ${v.name}`;
    };
    const fromName = await vendorName(fromVendorId);
    const toName = await vendorName(toVendorId);
    const posRows = await db.select().from(schema.materialStockPositions)
      .where(and(eq(schema.materialStockPositions.materialId, m.id),
        eq(schema.materialStockPositions.positionKey, fromVendorId ? `vendor:${fromVendorId}` : "gudang"))).limit(1);
    const tersedia = posRows[0]?.qty ?? 0;
    if (qty > tersedia) {
      return { ok: false, error: `Qty dipindah melebihi stok tersedia di ${fromName}: tersedia ${tersedia.toLocaleString("id-ID")} ${m.unit}, diminta ${qty.toLocaleString("id-ID")} ${m.unit}.` };
    }
    if (!(await adjustPosition(m.id, fromVendorId, -qty))) {
      return { ok: false, error: `Stok di ${fromName} tidak cukup untuk dipindah sebanyak itu.` };
    }
    await adjustPosition(m.id, toVendorId, qty);
    // Riwayat titipan mengikuti saldo Di Vendor: tujuan vendor bertambah
    // catatan titipan; asal vendor sisa titipannya berkurang (FIFO).
    if (toVendorId) {
      await db.insert(schema.consignments).values({
        materialId: m.id, vendorId: toVendorId, qtyTitip: qty, qtyTerpakai: 0,
        date: todayIso(), note: note || `Pindah lokasi dari ${fromName}`,
      });
    }
    if (fromVendorId) {
      const cons = await db.select().from(schema.consignments)
        .where(and(eq(schema.consignments.materialId, m.id), eq(schema.consignments.vendorId, fromVendorId)))
        .orderBy(asc(schema.consignments.id));
      let remaining = qty;
      for (const c of cons) {
        if (remaining <= 0) break;
        const sisa = c.qtyTitip - c.qtyTerpakai;
        if (sisa <= 0) continue;
        const take = Math.min(sisa, remaining);
        await db.update(schema.consignments).set({ qtyTerpakai: c.qtyTerpakai + take }).where(eq(schema.consignments.id, c.id));
        remaining -= take;
      }
    }
    await db.insert(schema.materialMovements).values({
      materialId: m.id, type: "pindah", qty, unitCost: m.avgCost,
      avgBefore: m.avgCost, avgAfter: m.avgCost,
      qtyBefore: m.qtyOnHand, qtyAfter: m.qtyOnHand,
      vendorId: toVendorId,
      note: [`Pindah lokasi: ${fromName} → ${toName}`, note].filter(Boolean).join(" • "),
    });
    revalidatePath("/bahan");
    revalidatePath("/bahan/daftar");
    revalidatePath("/");
    const fmt = (n: number) => n.toLocaleString("id-ID");
    return {
      ok: true,
      message: `Pindah lokasi tercatat: ${fmt(qty)} ${m.unit} ${m.name} dari ${fromName} ke ${toName}. Sisa di ${fromName}: ${fmt(tersedia - qty)} ${m.unit}. Total stok tidak berubah.`,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mencatat pindah lokasi" };
  }
}

/* ------------------------- Invoice & HPP ------------------------- */

export async function addInvoice(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!(await roleAllowed(["Finance", "Koordinator Vendor"]))) {
    return { ok: false, error: "Invoice vendor hanya bisa dicatat Finance, Koordinator Vendor, atau Admin/Konsultan Sistem." };
  }
  const invoiceNo = str(formData.get("invoiceNo"));
  const vendorId = num(formData.get("vendorId"));
  const poId = str(formData.get("poId"));
  const stageId = num(formData.get("stageId"));
  const date = str(formData.get("date")) || todayIso();
  const amount = num(formData.get("amount"));
  if (!invoiceNo || !vendorId || !poId || amount <= 0) return { ok: false, error: "Nomor invoice, vendor, PO, dan jumlah wajib diisi." };
  try {
    const poCek = await db.select({ status: schema.pos.status }).from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
    if (poCek[0]?.status === "batal") return { ok: false, error: "PO ini sudah BATAL — invoice vendor tidak bisa dicatat lagi." };
    const dupe = await db
      .select({ id: schema.vendorInvoices.id })
      .from(schema.vendorInvoices)
      .where(eq(schema.vendorInvoices.invoiceNo, invoiceNo))
      .limit(1);
    if (dupe.length > 0) return { ok: false, error: `Invoice ${invoiceNo} sudah tercatat — tidak boleh dobel.` };
    let processName = str(formData.get("processName"));
    if (stageId && !processName) {
      const st = await db.select().from(schema.poStages).where(eq(schema.poStages.id, stageId)).limit(1);
      if (st[0]) {
        const pr = await db.select().from(schema.processes).where(eq(schema.processes.id, st[0].processId)).limit(1);
        processName = pr[0]?.name ?? "";
      }
    }
    await db.insert(schema.vendorInvoices).values({
      invoiceNo,
      vendorId,
      poId,
      stageId: stageId || null,
      date,
      amount,
      status: "belum",
      note: str(formData.get("note")),
      processName,
      source: "manual",
    });
    // Invoice vendor berlog (standar pembalikan 2026-12-29): pelaku +
    // nilai tercatat di log PO, sama seperti pembalikannya.
    const actor = await getSessionUser();
    if (actor) {
      await db.insert(schema.poStageEvents).values({
        poId, stage: 10, stageKey: "selesai",
        event: `Invoice vendor ${invoiceNo} tercatat ${amount.toLocaleString("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 })}${processName ? ` (${processName})` : ""} — masuk Register HPP`,
        actorName: actor.name, actorRole: actor.roles.join(" + "),
      });
      await db.insert(schema.activityLog).values({
        poId, actor: `${actor.name} (${actor.role})`,
        action: `Invoice vendor ${invoiceNo} tercatat`,
        note: `Nilai ${amount.toLocaleString("id-ID")}`,
      });
    }
    revalidateAll(poId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan invoice" };
  }
}

export async function setInvoiceStatus(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!(await roleAllowed(["Finance", "Koordinator Vendor"]))) {
    return { ok: false, error: "Status lunas invoice vendor hanya bisa diubah Finance, Koordinator Vendor, atau Admin/Konsultan Sistem." };
  }
  // Perbaikan 2026-12-29: form halaman Invoice mengirim invoiceNo
  // (server dulu hanya membaca id, jadi tombol Tandai/Batalkan lunas
  // tidak pernah bekerja). Sekarang id dan invoiceNo dua-duanya dibaca.
  const id = num(formData.get("id") || formData.get("invoiceId"));
  const invoiceNo = str(formData.get("invoiceNo"));
  const status = str(formData.get("status"));
  if ((!id && !invoiceNo) || (status !== "lunas" && status !== "belum")) {
    return { ok: false, error: "Data tidak lengkap." };
  }
  try {
    const rows = id
      ? await db.select().from(schema.vendorInvoices).where(eq(schema.vendorInvoices.id, id)).limit(1)
      : await db.select().from(schema.vendorInvoices).where(eq(schema.vendorInvoices.invoiceNo, invoiceNo)).limit(1);
    const inv = rows[0];
    if (!inv) return { ok: false, error: "Invoice vendor tidak ditemukan." };
    if (inv.amount <= 0 || inv.status === "batal") {
      return { ok: false, error: `Invoice ${inv.invoiceNo} sudah BATAL/baris pembalik — status lunas tidak bisa diubah.` };
    }
    if (inv.status === status) return { ok: true };
    await db.update(schema.vendorInvoices).set({ status }).where(eq(schema.vendorInvoices.id, inv.id));
    const actor = await getSessionUser();
    if (actor) {
      const label = status === "lunas" ? "ditandai LUNAS" : "lunasnya DIBATALKAN (kembali belum lunas)";
      await db.insert(schema.poStageEvents).values({
        poId: inv.poId, stage: 10, stageKey: "selesai",
        event: `Invoice vendor ${inv.invoiceNo} ${label}`,
        fromValue: inv.status, toValue: status,
        actorName: actor.name, actorRole: actor.roles.join(" + "),
      });
      await db.insert(schema.activityLog).values({
        poId: inv.poId, actor: `${actor.name} (${actor.role})`,
        action: `Invoice vendor ${inv.invoiceNo} ${label}`,
        note: `${inv.status} → ${status}`,
      });
    }
    revalidateAll(inv.poId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mengubah status invoice" };
  }
}

export async function saveHpp(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!(await roleAllowed(["Finance"]))) {
    return { ok: false, error: "Register HPP hanya bisa diubah Finance atau Admin/Konsultan Sistem." };
  }
  const poId = str(formData.get("poId"));
  const shippingCost = num(formData.get("shippingCost"));
  const otherCost = num(formData.get("otherCost"));
  if (!poId) return { ok: false, error: "PO tidak ditemukan." };
  try {
    const poCek = await db.select({ status: schema.pos.status }).from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
    if (poCek[0]?.status === "batal") return { ok: false, error: "PO ini sudah BATAL — Register HPP-nya sudah dibalik, ongkir/biaya lain tidak bisa diubah." };
    const existing = await db.select().from(schema.hppRegisters).where(eq(schema.hppRegisters.poId, poId)).limit(1);
    if (existing.length > 0) {
      await db
        .update(schema.hppRegisters)
        .set({ shippingCost, otherCost, note: str(formData.get("note")), updatedAt: new Date() })
        .where(eq(schema.hppRegisters.poId, poId));
    } else {
      await db.insert(schema.hppRegisters).values({ poId, shippingCost, otherCost, note: str(formData.get("note")) });
    }
    revalidateAll(poId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan Register HPP" };
  }
}

/* ------------------------- Data Master ------------------------- */

/** Id jenis pekerjaan yang ditandai ★ unggulan dari form vendor. */
function starredProcessIds(formData: FormData): Set<number> {
  return new Set(
    formData
      .getAll("starredProcessIds")
      .map((v) => num(v))
      .filter((id) => id > 0),
  );
}

export async function addVendor(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const name = str(formData.get("name"));
  if (!name) return { ok: false, error: "Nama vendor wajib diisi." };
  // Isian vendor (Amir 2026-12-23): nama, alamat, nama PIC, no PIC, dan
  // jenis pekerjaan (boleh lebih dari satu) yang langsung jadi hubungan
  // vendor–proses. Field lama "contact" tetap diterima sebagai no PIC.
  const address = str(formData.get("address"));
  const picName = str(formData.get("picName"));
  const picPhone = str(formData.get("picPhone")) || str(formData.get("contact"));
  const processIds = [
    ...new Set(
      formData
        .getAll("processIds")
        .map((v) => num(v))
        .filter((id) => id > 0),
    ),
  ];
  try {
    const [vendor] = await db
      .insert(schema.vendors)
      .values({ name, contact: picPhone, address, picName, picPhone })
      .returning({ id: schema.vendors.id });
    if (processIds.length > 0) {
      const valid = await db
        .select({ id: schema.processes.id })
        .from(schema.processes)
        .where(eq(schema.processes.active, true));
      const validIds = new Set(valid.map((p) => p.id));
      const starred = starredProcessIds(formData);
      const rows = processIds
        .filter((id) => validIds.has(id))
        .map((processId) => ({ vendorId: vendor.id, processId, starred: starred.has(processId) }));
      if (rows.length > 0) await db.insert(schema.vendorProcesses).values(rows);
    }
    revalidatePath("/master");
    revalidatePath("/master/vendor");
    revalidatePath("/master/proses");
    revalidatePath("/vendor");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menambah vendor (mungkin nama sudah ada)" };
  }
}

export async function updateVendor(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const id = num(formData.get("id"));
  const name = str(formData.get("name"));
  if (!id) return { ok: false, error: "Vendor tidak ditemukan." };
  if (!name) return { ok: false, error: "Nama vendor wajib diisi." };
  // Edit vendor (Amir 2026-12-23): isian sama dengan form tambah; jenis
  // pekerjaan diselaraskan — centang baru ditambah, yang dilepas dihapus,
  // tanda ★ unggulan mengikuti form (Amir 2026-12-24: unggulan diatur di
  // menu Vendor; sub-menu Hubungan dihapus).
  const address = str(formData.get("address"));
  const picName = str(formData.get("picName"));
  const picPhone = str(formData.get("picPhone")) || str(formData.get("contact"));
  const processIds = [
    ...new Set(
      formData
        .getAll("processIds")
        .map((v) => num(v))
        .filter((pid) => pid > 0),
    ),
  ];
  try {
    await db
      .update(schema.vendors)
      .set({ name, contact: picPhone, address, picName, picPhone })
      .where(eq(schema.vendors.id, id));
    const valid = await db
      .select({ id: schema.processes.id })
      .from(schema.processes)
      .where(eq(schema.processes.active, true));
    const validIds = new Set(valid.map((p) => p.id));
    const wanted = new Set(processIds.filter((pid) => validIds.has(pid)));
    const existing = await db
      .select()
      .from(schema.vendorProcesses)
      .where(eq(schema.vendorProcesses.vendorId, id));
    const starred = starredProcessIds(formData);
    for (const link of existing) {
      if (!wanted.has(link.processId)) {
        await db.delete(schema.vendorProcesses).where(eq(schema.vendorProcesses.id, link.id));
      } else if (link.starred !== starred.has(link.processId)) {
        await db
          .update(schema.vendorProcesses)
          .set({ starred: starred.has(link.processId) })
          .where(eq(schema.vendorProcesses.id, link.id));
      }
    }
    const existingIds = new Set(existing.map((l) => l.processId));
    const rows = [...wanted]
      .filter((pid) => !existingIds.has(pid))
      .map((processId) => ({ vendorId: id, processId, starred: starred.has(processId) }));
    if (rows.length > 0) await db.insert(schema.vendorProcesses).values(rows);
    revalidatePath("/master");
    revalidatePath("/master/vendor");
    revalidatePath("/master/proses");
    revalidatePath("/vendor");
    revalidatePath(`/vendor/${id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mengubah vendor (mungkin nama sudah ada)" };
  }
}

export async function toggleVendor(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const id = num(formData.get("id"));
  const active = str(formData.get("active")) === "true";
  try {
    await db.update(schema.vendors).set({ active }).where(eq(schema.vendors.id, id));
    revalidatePath("/master");
    revalidatePath("/vendor");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mengubah vendor" };
  }
}

export async function addProcess(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const name = str(formData.get("name"));
  if (!name) return { ok: false, error: "Nama proses wajib diisi." };
  const kelompokRaw = str(formData.get("kelompok")).toLowerCase();
  const kelompok = (PROCESS_GROUPS as readonly { key: string }[]).some((g) => g.key === kelompokRaw)
    ? kelompokRaw
    : defaultProcessGroup(name);
  try {
    await db.insert(schema.processes).values({ name, kelompok });
    revalidatePath("/master");
    revalidatePath("/master/proses");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menambah proses (mungkin nama sudah ada)" };
  }
}

/** Ubah kelompok Jenis Proses (mis. Steaching Finishing ↔ Perakitan). */
export async function updateProcessKelompok(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  if (!can(await moduleLevel("Data Master"), "kelola")) {
    return { ok: false, error: "Hak aksesmu tidak bisa mengubah Data Master." };
  }
  const id = num(formData.get("id"));
  const kelompok = str(formData.get("kelompok")).toLowerCase();
  if (!id || !(PROCESS_GROUPS as readonly { key: string }[]).some((g) => g.key === kelompok)) {
    return { ok: false, error: "Kelompok proses tidak dikenal." };
  }
  try {
    await db.update(schema.processes).set({ kelompok }).where(eq(schema.processes.id, id));
    revalidatePath("/master");
    revalidatePath("/master/proses");
    revalidatePath("/po");
    return { ok: true, message: "Kelompok proses tersimpan — kepingan PO mengikuti kelompok barunya." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mengubah kelompok proses" };
  }
}


export async function addMaterial(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const requestedSku = str(formData.get("sku")).toUpperCase();
  const name = str(formData.get("name"));
  const unit = str(formData.get("unit")) || "lembar";
  if (!name) return { ok: false, error: "Nama bahan wajib diisi." };
  // SKU otomatis BHN meneruskan nomor; kosong pun server mengisinya,
  // saran otomatis yang keburu dipakai lanjut nomor berikutnya.
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await db.select({ sku: schema.materials.sku }).from(schema.materials);
    const sku = resolveSku(SKU_PREFIX_BAHAN, attempt === 0 ? requestedSku : "", existing.map((x) => x.sku));
    if (!sku) return { ok: false, error: `SKU ${requestedSku} sudah dipakai bahan lain — kosongkan untuk SKU otomatis BHN berikutnya.` };
    try {
      await db.insert(schema.materials).values({ sku, name, unit, qtyOnHand: 0, avgCost: 0, totalValue: 0 });
      revalidatePath("/bahan");
      revalidatePath("/bahan/daftar");
      revalidatePath("/master");
      revalidatePath("/master/bahan");
      return { ok: true, message: `Bahan ${name} terdaftar dengan SKU ${sku}.` };
    } catch (e) {
      if (attempt === 4) {
        return { ok: false, error: e instanceof Error ? e.message : "Gagal menambah bahan (mungkin SKU sudah ada)" };
      }
    }
  }
  return { ok: false, error: "Gagal menambah bahan." };
}

/* ------------------------- Pengaturan Kledo ------------------------- */

/** Hanya menyimpan subdomain + status. Token API TIDAK pernah disimpan di sini. */
export async function saveKledoSettings(formData: FormData): Promise<ActionResult> {
  if (!db) return noDb();
  const subdomain = str(formData.get("subdomain"));
  try {
    const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, "kledo_subdomain")).limit(1);
    if (rows.length > 0) {
      await db.update(schema.settings).set({ value: subdomain, updatedAt: new Date() }).where(eq(schema.settings.key, "kledo_subdomain"));
    } else {
      await db.insert(schema.settings).values({ key: "kledo_subdomain", value: subdomain });
    }
    revalidatePath("/pengaturan");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan pengaturan" };
  }
}
