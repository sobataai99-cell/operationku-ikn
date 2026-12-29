"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getSessionUser, type SessionUser, hasRole } from "@/lib/auth";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";
import { nowStampIso } from "@/lib/format";
import { applyUsage } from "@/lib/average";
import { isCetakProcess, materialReady, stageSelected } from "@/lib/pipeline";
import { checkOnePo } from "@/lib/bom-stock";
import { loadMaterials, loadPos } from "@/lib/data";
import { refreshPipelineStage } from "@/app/actions-pipeline";

/**
 * Aksi BOM dan Stock (Amir 2026-12-24): BOM diinput/diubah Purchasing di
 * menu BOM dan Stock (bukan Input PO), Purchasing pesan bahan, dan
 * ACC naik ke Desain mengurangi stok universal otomatis sejumlah BOM
 * (urutan: Di Vendor cetak dulu, Gudang, Di Vendor lain).
 * Status purchasing satu data di pos — dibaca BOM dan Stock dan
 * sub-menu Menunggu Bahan, tidak dobel.
 */

export type BomResult = { ok: boolean; error?: string; message?: string };

function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

async function guardPurchasing(): Promise<{ user: SessionUser } | { error: BomResult }> {
  if (!db) return { error: { ok: false, error: "Database belum terhubung." } };
  const user = await getSessionUser();
  if (!user) return { error: { ok: false, error: "Kamu belum login." } };
  if (!hasFullAccess(user) && !hasRole(user, "Purchasing")) {
    return { error: { ok: false, error: "BOM dan konfirmasi bahan hanya bisa diubah Purchasing atau Admin/Konsultan Sistem." } };
  }
  return { user: hasRole(user, "Purchasing") ? { ...user, role: "Purchasing" } : user };
}

function revalidateBom(poId: string) {
  for (const p of ["/", "/po", "/bahan", "/bahan/daftar", "/antrean/menunggu-bahan", "/antrean/desain", "/hpp", "/laporan"]) {
    revalidatePath(p);
  }
  revalidatePath(`/po/${poId}`);
}

async function recordEvent(poId: string, event: string, user: SessionUser, note = "") {
  await db!.insert(schema.poStageEvents).values({
    poId,
    stage: 2,
    stageKey: "cek-bahan",
    event,
    actorName: user.name,
    actorRole: user.role,
    note,
  });
}

/** Simpan BOM satu PO (ganti seluruh baris; bahan sama digabung). */
export async function saveBom(formData: FormData): Promise<BomResult> {
  const g = await guardPurchasing();
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const materialIds = formData.getAll("materialId").map((v) => Number(v));
  const qtys = formData.getAll("qty").map((v) => Number(v));
  const units = formData.getAll("unit").map((v) => str(v));
  const poRows = await db!.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  const po = poRows[0];
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — BOM tidak bisa diubah/di-ACC lagi." };
  if (materialReady(po.materialStatus)) {
    return { ok: false, error: "BOM PO ini sudah di-ACC dan stok sudah berkurang — BOM tidak bisa diubah lagi dari sini." };
  }
  const merged = new Map<number, { qty: number; unit: string }>();
  for (let i = 0; i < materialIds.length; i++) {
    const mid = materialIds[i];
    const qty = Math.round(qtys[i] ?? 0);
    if (!mid && !qty) continue;
    if (!mid) return { ok: false, error: "Pilih bahan terdaftar dari daftar (ketik untuk mencari)." };
    if (qty <= 0) return { ok: false, error: "Jumlah kebutuhan BOM wajib lebih dari 0." };
    const prev = merged.get(mid);
    merged.set(mid, { qty: (prev?.qty ?? 0) + qty, unit: units[i] || prev?.unit || "lembar" });
  }
  if (merged.size === 0) return { ok: false, error: "Isi minimal satu baris bahan BOM." };
  const mats = await db!.select().from(schema.materials);
  for (const mid of merged.keys()) {
    const m = mats.find((x) => x.id === mid);
    if (!m || !m.active) return { ok: false, error: "Ada bahan yang tidak terdaftar — BOM hanya bahan kertas terdaftar yang dibeli sendiri." };
  }
  await db!.delete(schema.poBomItems).where(eq(schema.poBomItems.poId, poId));
  await db!.insert(schema.poBomItems).values(
    [...merged.entries()].map(([materialId, v]) => ({
      poId,
      materialId,
      qty: v.qty,
      unit: v.unit || mats.find((m) => m.id === materialId)?.unit || "lembar",
      updatedAt: new Date(),
    })),
  );
  const ringkas = [...merged.entries()]
    .map(([mid, v]) => `${mats.find((m) => m.id === mid)?.name ?? mid} ${v.qty.toLocaleString("id-ID")} ${v.unit}`)
    .join(", ");
  await recordEvent(poId, `BOM diperbarui: ${ringkas}`, g.user);
  await refreshPipelineStage(poId);
  revalidateBom(poId);
  return { ok: true, message: `BOM ${poId} tersimpan.` };
}

/** Purchasing pesan bahan (status satu data dengan Menunggu Bahan). */
export async function orderMaterial(formData: FormData): Promise<BomResult> {
  const g = await guardPurchasing();
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const poRows = await db!.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  const po = poRows[0];
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — BOM tidak bisa diubah/di-ACC lagi." };
  if (!stageSelected(po.selectedStages, 2)) return { ok: false, error: "PO ini tidak melalui tahapan Cek Bahan (tidak dicentang sejak PO)." };
  const bom = await db!.select().from(schema.poBomItems).where(eq(schema.poBomItems.poId, poId));
  if (bom.length === 0) return { ok: false, error: "BOM belum diisi — input BOM dulu, baru pesan bahan." };
  // Paralel dengan ACC: sesudah ACC pun boleh pesan selama masih kurang.
  if (materialReady(po.materialStatus) && bom.every((b) => b.deductedQty >= b.qty)) {
    return { ok: false, error: "Bahan PO ini sudah lengkap (sudah ACC dan tidak ada kekurangan)." };
  }
  if (po.purchasingStatus === "dipesan") return { ok: false, error: "Bahan PO ini sudah dipesan — menunggu bahan datang." };
  await db!
    .update(schema.pos)
    .set({
      purchasingStatus: "dipesan",
      purchasingAt: nowStampIso(),
      purchasingBy: g.user.name,
      // Sudah ACC: tahapan tidak mundur; belum ACC: tandai perlu pesan.
      ...(materialReady(po.materialStatus) ? {} : { materialStatus: "perlu_pesan" }),
    })
    .where(eq(schema.pos.id, poId));
  await recordEvent(poId, "Purchasing pesan bahan — menunggu bahan datang", g.user);
  await refreshPipelineStage(poId);
  revalidateBom(poId);
  return { ok: true, message: `Bahan ${poId} dipesan — menunggu bahan datang.` };
}

/**
 * ACC bahan naik ke Desain: stok universal berkurang otomatis sejumlah
 * BOM. Urutan posisi: Di Vendor cetak PO ini dulu, lalu Gudang, lalu
 * Di Vendor lain. Pemakaian tercatat snapshot rata-rata untuk Register.
 */
export async function accBom(formData: FormData): Promise<BomResult> {
  const g = await guardPurchasing();
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const poRows = await db!.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  const po = poRows[0];
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — BOM tidak bisa diubah/di-ACC lagi." };
  if (!stageSelected(po.selectedStages, 2)) return { ok: false, error: "PO ini tidak melalui tahapan Cek Bahan (tidak dicentang sejak PO)." };
  if (materialReady(po.materialStatus)) return { ok: false, error: "Bahan PO ini sudah di-ACC sebelumnya." };

  const [allPos, bahan] = await Promise.all([loadPos(), loadMaterials()]);
  const me = allPos.find((p) => p.id === poId);
  if (!me) return { ok: false, error: "PO tidak ditemukan." };
  if (me.bomItems.length === 0) return { ok: false, error: "BOM belum diisi — input BOM dulu, baru ACC." };
  // Paralel (Amir 2026-12-24): ACC hanya mensyaratkan BOM terisi.
  // Stok yang ada (bebas dari cadangan PO di atasnya) dipotong;
  // kekurangannya dicatat per baris BOM dan tetap terpantau.
  const check = checkOnePo(me, allPos, bahan.positions);
  const freeOf = new Map(check.lines.map((l) => [l.item.materialId, Math.max(l.free, 0)]));

  // Vendor cetak PO ini (bila tahapan cetak sudah ditentukan Koordinator Vendor).
  const [stageRows, procRows] = await Promise.all([
    db!.select().from(schema.poStages).where(eq(schema.poStages.poId, poId)).orderBy(asc(schema.poStages.seq)),
    db!.select().from(schema.processes),
  ]);
  const cetakVendorId =
    stageRows.find((s) => isCetakProcess(procRows.find((p) => p.id === s.processId)?.name ?? ""))?.vendorId ?? null;

  const mats = await db!.select().from(schema.materials);
  const positions = await db!.select().from(schema.materialStockPositions);

  const shortages: { material: string; qty: number; unit: string }[] = [];
  for (const item of me.bomItems) {
    const m = mats.find((x) => x.id === item.materialId);
    if (!m) return { ok: false, error: `Bahan ${item.material} tidak ditemukan.` };
    const mine = positions.filter((x) => x.materialId === item.materialId);
    const rank = (vendorId: number | null) =>
      vendorId !== null && vendorId === cetakVendorId ? 0 : vendorId === null ? 1 : 2;
    const ordered = [...mine].sort(
      (a, b) => rank(a.vendorId) - rank(b.vendorId) || (a.vendorId ?? 0) - (b.vendorId ?? 0),
    );
    const takeTotal = Math.min(item.qty, freeOf.get(item.materialId) ?? 0);
    let remaining = takeTotal;
    const deducted: { vendorId: number | null; qty: number }[] = [];
    for (const pos of ordered) {
      if (remaining <= 0) break;
      const take = Math.min(pos.qty, remaining);
      if (take <= 0) continue;
      await db!
        .update(schema.materialStockPositions)
        .set({ qty: pos.qty - take, updatedAt: new Date() })
        .where(eq(schema.materialStockPositions.id, pos.id));
      deducted.push({ vendorId: pos.vendorId, qty: take });
      remaining -= take;
    }
    if (remaining > 0) {
      return { ok: false, error: `Stok ${item.material} berubah saat ACC — muat ulang halaman lalu coba lagi.` };
    }
    const shortage = item.qty - takeTotal;
    shortages.push({ material: item.material, qty: shortage, unit: item.unit });
    await db!
      .update(schema.poBomItems)
      .set({ deductedQty: takeTotal, updatedAt: new Date() })
      .where(eq(schema.poBomItems.id, item.id));
    if (takeTotal === 0) continue;
    const r = applyUsage({ qty: m.qtyOnHand, avgCost: m.avgCost, totalValue: m.totalValue }, takeTotal);
    await db!
      .update(schema.materials)
      .set({ qtyOnHand: r.qty, avgCost: r.avgCost, totalValue: r.totalValue })
      .where(eq(schema.materials.id, m.id));
    await db!.insert(schema.materialMovements).values({
      materialId: m.id,
      type: "pakai",
      qty: takeTotal,
      unitCost: m.avgCost,
      avgBefore: r.avgBefore,
      avgAfter: r.avgAfter,
      qtyBefore: r.qtyBefore,
      qtyAfter: r.qtyAfter,
      poId,
      vendorId: cetakVendorId,
      note: "ACC BOM naik ke Desain",
    });
    await db!.insert(schema.materialUsages).values({
      poId,
      materialId: m.id,
      vendorId: cetakVendorId ?? deducted.find((d) => d.vendorId !== null)?.vendorId ?? null,
      qty: takeTotal,
      unitCost: m.avgCost,
      totalCost: takeTotal * m.avgCost,
      note: "BOM — ACC naik ke Desain",
    });
    // Sisa titipan lama ikut diselaraskan untuk posisi Di Vendor.
    for (const d of deducted) {
      if (d.vendorId === null) continue;
      const cons = await db!
        .select()
        .from(schema.consignments)
        .where(and(eq(schema.consignments.materialId, m.id), eq(schema.consignments.vendorId, d.vendorId)))
        .orderBy(asc(schema.consignments.id));
      let rem = d.qty;
      for (const c of cons) {
        if (rem <= 0) break;
        const sisa = c.qtyTitip - c.qtyTerpakai;
        if (sisa <= 0) continue;
        const take = Math.min(sisa, rem);
        await db!
          .update(schema.consignments)
          .set({ qtyTerpakai: c.qtyTerpakai + take })
          .where(eq(schema.consignments.id, c.id));
        rem -= take;
      }
    }
  }

  await db!
    .update(schema.pos)
    .set({
      materialStatus: "siap",
      // Masih kurang: status purchasing tetap berjalan (dipesan/belum),
      // kekurangan terpantau sampai bahan masuk menutupnya.
      purchasingStatus: shortages.some((x) => x.qty > 0)
        ? po.purchasingStatus === "dipesan"
          ? "dipesan"
          : "belum_dipesan"
        : "siap",
      bomAccAt: nowStampIso(),
      bomAccBy: g.user.name,
    })
    .where(eq(schema.pos.id, poId));
  const kurangTxt = shortages
    .filter((x) => x.qty > 0)
    .map((x) => `${x.material} kurang ${x.qty.toLocaleString("id-ID")} ${x.unit}`)
    .join(", ");
  await recordEvent(
    poId,
    kurangTxt
      ? `Bahan di-ACC Purchasing — PO naik ke Desain, bahan menyusul (${kurangTxt})`
      : "Bahan di-ACC Purchasing — stok berkurang sejumlah BOM, PO naik ke Desain",
    g.user,
  );
  await refreshPipelineStage(poId);
  revalidateBom(poId);
  return {
    ok: true,
    message: kurangTxt
      ? `Bahan ${poId} di-ACC — PO naik ke Desain, bahan menyusul: ${kurangTxt}.`
      : `Bahan ${poId} di-ACC — PO naik ke Desain, stok berkurang sejumlah BOM.`,
  };
}
