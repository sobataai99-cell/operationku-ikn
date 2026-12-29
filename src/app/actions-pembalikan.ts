"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, ne } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { actorRoleFor, getSessionUser, hasRole, type SessionUser } from "@/lib/auth";
import { hasFullAccess } from "@/lib/rbac";
import { rupiah, todayIso } from "@/lib/format";
import { materialReady } from "@/lib/pipeline";
import {
  cekKoreksiInvoice,
  cekKoreksiPemakaian,
  netUsageGroups,
  netUsageQty,
  pembalikOf,
  sisaInvoice,
} from "@/lib/pembalikan";

/**
 * Standar Pembalikan Transaksi (Amir 2026-12-29) — OperationKu IKN.
 * Batal = dokumen pembalik bernilai negatif terhubung dokumen asal,
 * bukan hapus. Satu aksi membalik semua rantai wilayah OperationKu:
 * antrean tahap vendor dibersihkan, stok BOM kembali, invoice vendor
 * dibalik dari Register HPP, status+sisa ikut, history tetap terbaca.
 * Tagihan pelanggan + invoice vendor resmi di Kledo — di sini hanya
 * status pantau/Register HPP, tidak mengarang jurnal pelanggan.
 * Semua pembalikan: alasan wajib, pelaku + jabatan masuk log
 * perpindahan tahap PO + activity log, batas kumulatif dijaga
 * (src/lib/pembalikan.ts), snapshot nilai asal dipakai, dan seluruh
 * tulisan dikirim satu batch Neon (satu transaksi — gagal di tengah
 * tidak ada yang setengah berbalik).
 */

export type PembalikanResult = { ok: boolean; error?: string; message?: string };

type Q = BatchItem<"pg">;

function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}
function num(v: FormDataEntryValue | null): number {
  const n = Number(String(v ?? "").replace(/[^\d-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}
const fmt = (n: number) => n.toLocaleString("id-ID");

async function guard(
  roles: string[],
  pesanHak: string,
): Promise<{ user: SessionUser } | { error: PembalikanResult }> {
  if (!db) return { error: { ok: false, error: "Database belum terhubung." } };
  const user = await getSessionUser();
  if (!user) return { error: { ok: false, error: "Kamu belum login." } };
  if (!hasFullAccess(user) && !hasRole(user, ...roles)) {
    return { error: { ok: false, error: pesanHak } };
  }
  return { user: { ...user, role: actorRoleFor(user, ...roles) } };
}

function revalidateAll(poId?: string) {
  for (const path of [
    "/", "/po", "/vendor", "/vendor/aktif", "/vendor/history", "/bahan", "/bahan/daftar",
    "/invoice", "/hpp", "/laporan",
    "/antrean/menunggu-bahan", "/antrean/desain", "/antrean/cetak",
    "/antrean/finishing", "/antrean/pond", "/antrean/perakitan", "/antrean/qc-packing", "/antrean/pengiriman",
  ]) revalidatePath(path);
  if (poId) {
    revalidatePath(`/po/${poId}`);
    revalidatePath(`/po/${poId}/surat-jalan`);
  }
}

function eventQ(
  poId: string,
  stage: number,
  stageKey: string,
  event: string,
  user: SessionUser,
  note: string,
  fromValue = "",
  toValue = "",
): Q {
  return db!.insert(schema.poStageEvents).values({
    poId, stage, stageKey, event, fromValue, toValue,
    actorName: user.name, actorRole: user.role, note,
  });
}

function activityQ(poId: string, user: SessionUser, action: string, note: string): Q {
  return db!.insert(schema.activityLog).values({
    poId, actor: `${user.name} (${user.role})`, action, note,
  });
}

type PoRow = typeof schema.pos.$inferSelect;

async function loadPo(poId: string): Promise<PoRow | null> {
  if (!poId) return null;
  const rows = await db!.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  return rows[0] ?? null;
}

/**
 * Query mengembalikan stok pemakaian bersih satu PO: posisi stok
 * bertambah di posisi asal pemakaian, total stok universal bertambah,
 * pergerakan "masuk" + baris pemakaian negatif (snapshot harga asal)
 * tercatat sebagai dokumen pembalik. Mengembalikan ringkasan untuk
 * pesan/log. Dipakai batal PO dan batal ACC BOM.
 */
async function stockReturnQueries(
  poId: string,
  usages: (typeof schema.materialUsages.$inferSelect)[],
  notePrefix: string,
): Promise<{ queries: Q[]; ringkas: string; totalNilai: number }> {
  const groups = netUsageGroups(usages);
  const queries: Q[] = [];
  if (groups.length === 0) return { queries, ringkas: "tidak ada pemakaian bahan tercatat", totalNilai: 0 };
  const [mats, positions] = await Promise.all([
    db!.select().from(schema.materials),
    db!.select().from(schema.materialStockPositions),
  ]);
  const posQty = new Map(positions.map((p) => [`${p.materialId}|${p.positionKey}`, p]));
  const matState = new Map(mats.map((m) => [m.id, { ...m }]));
  const parts: string[] = [];
  let totalNilai = 0;
  for (const g of groups) {
    const m = matState.get(g.materialId);
    if (!m) continue;
    const key = g.vendorId ? `vendor:${g.vendorId}` : "gudang";
    const pos = posQty.get(`${g.materialId}|${key}`);
    if (pos) {
      queries.push(
        db!.update(schema.materialStockPositions)
          .set({ qty: pos.qty + g.qty, updatedAt: new Date() })
          .where(eq(schema.materialStockPositions.id, pos.id)),
      );
      pos.qty += g.qty;
    } else {
      queries.push(
        db!.insert(schema.materialStockPositions).values({
          materialId: g.materialId, vendorId: g.vendorId, positionKey: key, qty: g.qty,
        }),
      );
      posQty.set(`${g.materialId}|${key}`, {
        id: 0, materialId: g.materialId, vendorId: g.vendorId, positionKey: key,
        qty: g.qty, updatedAt: new Date(),
      });
    }
    const qtyBefore = m.qtyOnHand;
    m.qtyOnHand += g.qty;
    m.totalValue = m.qtyOnHand * m.avgCost;
    queries.push(
      db!.update(schema.materials)
        .set({ qtyOnHand: m.qtyOnHand, totalValue: m.totalValue })
        .where(eq(schema.materials.id, m.id)),
    );
    queries.push(
      db!.insert(schema.materialMovements).values({
        materialId: g.materialId, type: "masuk", qty: g.qty, unitCost: g.unitCost,
        avgBefore: m.avgCost, avgAfter: m.avgCost,
        qtyBefore, qtyAfter: m.qtyOnHand, poId, vendorId: g.vendorId,
        note: `${notePrefix} — stok kembali ${fmt(g.qty)} ${m.unit} (snapshot ${rupiah(g.unitCost)}/${m.unit})`,
      }),
    );
    queries.push(
      db!.insert(schema.materialUsages).values({
        poId, materialId: g.materialId, vendorId: g.vendorId,
        qty: -g.qty, unitCost: g.unitCost, totalCost: -g.totalCost,
        note: `${notePrefix} — dokumen pembalik pemakaian bahan`,
      }),
    );
    totalNilai += g.totalCost;
    parts.push(`${m.name} ${fmt(g.qty)} ${m.unit} (${rupiah(g.totalCost)})`);
  }
  return { queries, ringkas: parts.join(", "), totalNilai };
}

/** Query membalik sisa satu invoice vendor (baris negatif + label BATAL). */
function invoiceReversalQueries(
  invoices: (typeof schema.vendorInvoices.$inferSelect)[],
  asal: typeof schema.vendorInvoices.$inferSelect,
  sisa: number,
  alasan: string,
  jenis: "batal" | "koreksi",
  pengurangan: number,
): Q[] {
  const sudahKoreksi = pembalikOf(invoices, asal.invoiceNo).filter((i) => i.source === "koreksi").length;
  const noPembalik =
    jenis === "batal" ? `${asal.invoiceNo}-BATAL` : `${asal.invoiceNo}-KOREKSI-${sudahKoreksi + 1}`;
  const queries: Q[] = [
    db!.insert(schema.vendorInvoices).values({
      invoiceNo: noPembalik,
      vendorId: asal.vendorId,
      poId: asal.poId,
      stageId: asal.stageId,
      date: todayIso(),
      amount: -pengurangan,
      status: "batal",
      note:
        jenis === "batal"
          ? `Dokumen pembalik invoice ${asal.invoiceNo} — BATAL. Alasan: ${alasan}`
          : `Dokumen koreksi invoice ${asal.invoiceNo} — nilai berkurang ${rupiah(pengurangan)}, sisa ${rupiah(sisa - pengurangan)}. Alasan: ${alasan}`,
      processName: asal.processName,
      source: jenis === "batal" ? "pembalik" : "koreksi",
    }),
  ];
  if (jenis === "batal" || sisa - pengurangan <= 0) {
    queries.push(
      db!.update(schema.vendorInvoices).set({ status: "batal" }).where(eq(schema.vendorInvoices.id, asal.id)),
    );
  }
  return queries;
}

/* ── Batal PO: satu aksi membalik semua rantai ─────────────────── */

export async function batalPo(formData: FormData): Promise<PembalikanResult> {
  const g = await guard(
    ["Koordinator Vendor", "Admin Produksi"],
    "Batal PO hanya bisa dilakukan Koordinator Vendor, Admin Produksi, atau Admin/Konsultan Sistem.",
  );
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const alasan = str(formData.get("alasan"));
  if (!alasan) return { ok: false, error: "Alasan pembatalan PO wajib diisi." };
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL sebelumnya — pembalikan tidak diulang." };
  if (po.status === "selesai" || po.packingStatus === "diterima" || po.receivedAt) {
    return {
      ok: false,
      error: "PO sudah diterima pelanggan (Selesai) — tidak bisa dibatalkan sepihak di OperationKu. Retur/tagihan pelanggan wilayah Kledo/keuangan.",
    };
  }
  const [stages, usages, invoices, bomItems] = await Promise.all([
    db!.select().from(schema.poStages).where(eq(schema.poStages.poId, poId)),
    db!.select().from(schema.materialUsages).where(eq(schema.materialUsages.poId, poId)),
    db!.select().from(schema.vendorInvoices).where(eq(schema.vendorInvoices.poId, poId)),
    db!.select().from(schema.poBomItems).where(eq(schema.poBomItems.poId, poId)),
  ]);
  const queries: Q[] = [];
  // 1) Stok BOM/pemakaian kembali persis (snapshot nilai asal).
  const stok = await stockReturnQueries(poId, usages, `Pembatalan PO ${poId}`);
  queries.push(...stok.queries);
  for (const b of bomItems) {
    if (b.deductedQty > 0) {
      queries.push(
        db!.update(schema.poBomItems).set({ deductedQty: 0, updatedAt: new Date() })
          .where(eq(schema.poBomItems.id, b.id)),
      );
    }
  }
  // 2) Invoice vendor terkait dibalik dari Register HPP (sisa saja,
  //    koreksi sebelumnya tidak dobel).
  let totalInvoiceDibalik = 0;
  const invoiceDibalik: string[] = [];
  for (const inv of invoices) {
    if (inv.amount <= 0 || inv.status === "batal") continue;
    const sisa = sisaInvoice(invoices, inv);
    if (sisa <= 0) continue;
    queries.push(...invoiceReversalQueries(invoices, inv, sisa, alasan, "batal", sisa));
    totalInvoiceDibalik += sisa;
    invoiceDibalik.push(`${inv.invoiceNo} ${rupiah(sisa)}`);
  }
  // 3) Antrean tahap vendor dibersihkan; tahap selesai tetap history.
  const openStages = stages.filter((s) =>
    ["belum_vendor", "dikirim", "diterima", "dikerjakan"].includes(s.status),
  );
  for (const s of openStages) {
    queries.push(
      db!.update(schema.poStages).set({ status: "batal", updatedAt: new Date() })
        .where(eq(schema.poStages.id, s.id)),
    );
  }
  // 4) Status + sisa dokumen ikut: PO BATAL, surat jalan ikut batal.
  const sjBatal = po.deliveryNoteNo && ["surat_jalan", "terkirim"].includes(po.packingStatus)
    ? po.deliveryNoteNo
    : "";
  queries.push(
    db!.update(schema.pos).set({
      status: "batal",
      materialStatus: "cek_stok",
      purchasingStatus: "belum_dipesan",
      ...(sjBatal
        ? { packingStatus: "batal", shipDate: "", shippedBy: "" }
        : {}),
    }).where(and(eq(schema.pos.id, poId), ne(schema.pos.status, "batal"))),
  );
  const ringkas =
    `PO BATAL — antrean ${openStages.length} tahap vendor dibersihkan; stok kembali: ${stok.ringkas}; ` +
    `invoice vendor dibalik dari Register HPP: ${invoiceDibalik.length ? invoiceDibalik.join(", ") : "tidak ada"}` +
    (sjBatal ? `; surat jalan ${sjBatal} ikut BATAL` : "") +
    `. Alasan: ${alasan}`;
  queries.push(eventQ(poId, 1, "po", ringkas, g.user, alasan, po.status, "batal"));
  queries.push(activityQ(poId, g.user, `Batal PO ${poId}`, ringkas));
  await db!.batch(queries as [Q, ...Q[]]);
  revalidateAll(poId);
  return {
    ok: true,
    message: `PO ${po.kledoNo || poId} BATAL. Stok kembali (${stok.ringkas}), invoice vendor dibalik ${rupiah(totalInvoiceDibalik)} dari Register HPP, antrean vendor bersih. History asal + pembalik tetap terbaca.`,
  };
}

/* ── Batal / koreksi invoice vendor ────────────────────────────── */

async function loadInvoice(id: number) {
  if (!id) return null;
  const rows = await db!.select().from(schema.vendorInvoices)
    .where(eq(schema.vendorInvoices.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function batalInvoice(formData: FormData): Promise<PembalikanResult> {
  const g = await guard(
    ["Finance", "Koordinator Vendor"],
    "Batal invoice vendor hanya bisa dilakukan Finance, Koordinator Vendor, atau Admin/Konsultan Sistem.",
  );
  if ("error" in g) return g.error;
  const alasan = str(formData.get("alasan"));
  if (!alasan) return { ok: false, error: "Alasan pembatalan invoice wajib diisi." };
  const inv = await loadInvoice(num(formData.get("invoiceId") || formData.get("id")));
  if (!inv) return { ok: false, error: "Invoice vendor tidak ditemukan." };
  if (inv.amount <= 0) return { ok: false, error: "Baris pembalik/koreksi tidak bisa dibatalkan lagi." };
  if (inv.status === "batal") return { ok: false, error: `Invoice ${inv.invoiceNo} sudah BATAL sebelumnya.` };
  const po = await loadPo(inv.poId);
  if (po?.status === "batal") return { ok: false, error: "PO invoice ini sudah BATAL — invoice-nya sudah ikut dibalik." };
  const invoices = await db!.select().from(schema.vendorInvoices)
    .where(eq(schema.vendorInvoices.poId, inv.poId));
  const sisa = sisaInvoice(invoices, inv);
  if (sisa <= 0) return { ok: false, error: `Invoice ${inv.invoiceNo} sudah habis dibalik/dikoreksi.` };
  const queries = invoiceReversalQueries(invoices, inv, sisa, alasan, "batal", sisa);
  const ringkas = `Invoice vendor ${inv.invoiceNo} BATAL — dokumen pembalik ${inv.invoiceNo}-BATAL ${rupiah(-sisa)}, Register HPP berkurang ${rupiah(sisa)}. Alasan: ${alasan}`;
  queries.push(eventQ(inv.poId, 10, "selesai", ringkas, g.user, alasan, inv.status, "batal"));
  queries.push(activityQ(inv.poId, g.user, `Batal invoice vendor ${inv.invoiceNo}`, ringkas));
  await db!.batch(queries as [Q, ...Q[]]);
  revalidateAll(inv.poId);
  return { ok: true, message: `Invoice ${inv.invoiceNo} BATAL — Register HPP berkurang persis ${rupiah(sisa)}. Invoice resmi di Kledo disesuaikan keuangan di Kledo.` };
}

export async function koreksiInvoice(formData: FormData): Promise<PembalikanResult> {
  const g = await guard(
    ["Finance", "Koordinator Vendor"],
    "Koreksi invoice vendor hanya bisa dilakukan Finance, Koordinator Vendor, atau Admin/Konsultan Sistem.",
  );
  if ("error" in g) return g.error;
  const alasan = str(formData.get("alasan"));
  if (!alasan) return { ok: false, error: "Alasan koreksi invoice wajib diisi." };
  const inv = await loadInvoice(num(formData.get("invoiceId") || formData.get("id")));
  if (!inv) return { ok: false, error: "Invoice vendor tidak ditemukan." };
  if (inv.amount <= 0) return { ok: false, error: "Baris pembalik/koreksi tidak bisa dikoreksi lagi." };
  if (inv.status === "batal") return { ok: false, error: `Invoice ${inv.invoiceNo} sudah BATAL — tidak bisa dikoreksi.` };
  const invoices = await db!.select().from(schema.vendorInvoices)
    .where(eq(schema.vendorInvoices.poId, inv.poId));
  const sisa = sisaInvoice(invoices, inv);
  const nilaiBaru = num(formData.get("nilaiBaru"));
  const cek = cekKoreksiInvoice(sisa, nilaiBaru);
  if (!cek.ok) return { ok: false, error: cek.error };
  const queries = invoiceReversalQueries(invoices, inv, sisa, alasan, "koreksi", cek.pengurangan);
  const ringkas = `Koreksi invoice vendor ${inv.invoiceNo}: ${rupiah(sisa)} → ${rupiah(nilaiBaru)} (dokumen koreksi ${rupiah(-cek.pengurangan)}), Register HPP berkurang persis ${rupiah(cek.pengurangan)}. Alasan: ${alasan}`;
  queries.push(eventQ(inv.poId, 10, "selesai", ringkas, g.user, alasan, String(sisa), String(nilaiBaru)));
  queries.push(activityQ(inv.poId, g.user, `Koreksi invoice vendor ${inv.invoiceNo}`, ringkas));
  await db!.batch(queries as [Q, ...Q[]]);
  revalidateAll(inv.poId);
  return { ok: true, message: `Invoice ${inv.invoiceNo} terkoreksi jadi ${rupiah(nilaiBaru)} — Register HPP berkurang ${rupiah(cek.pengurangan)}.` };
}

/* ── Batal ACC BOM / koreksi pemakaian bahan ───────────────────── */

export async function batalAccBom(formData: FormData): Promise<PembalikanResult> {
  const g = await guard(
    ["Purchasing"],
    "Batal ACC BOM hanya bisa dilakukan Purchasing atau Admin/Konsultan Sistem.",
  );
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const alasan = str(formData.get("alasan"));
  if (!alasan) return { ok: false, error: "Alasan batal ACC BOM wajib diisi." };
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL." };
  if (!materialReady(po.materialStatus)) {
    return { ok: false, error: "Bahan PO ini belum di-ACC — tidak ada ACC yang dibatalkan." };
  }
  const [stages, usages, bomItems] = await Promise.all([
    db!.select().from(schema.poStages).where(eq(schema.poStages.poId, poId)),
    db!.select().from(schema.materialUsages).where(eq(schema.materialUsages.poId, poId)),
    db!.select().from(schema.poBomItems).where(eq(schema.poBomItems.poId, poId)),
  ]);
  if (stages.some((s) => s.status === "selesai" || s.status === "lanjut")) {
    return {
      ok: false,
      error: "Tahap vendor sudah ada yang selesai — bahan sudah terpakai fisik, ACC tidak bisa dibalik sepihak. Pakai Koreksi Pemakaian Bahan untuk qty yang memang tidak terpakai.",
    };
  }
  const queries: Q[] = [];
  const stok = await stockReturnQueries(poId, usages, `Batal ACC BOM PO ${poId}`);
  queries.push(...stok.queries);
  for (const b of bomItems) {
    if (b.deductedQty > 0) {
      queries.push(
        db!.update(schema.poBomItems).set({ deductedQty: 0, updatedAt: new Date() })
          .where(eq(schema.poBomItems.id, b.id)),
      );
    }
  }
  queries.push(
    db!.update(schema.pos).set({
      materialStatus: "cek_stok",
      purchasingStatus: "belum_dipesan",
      bomAccAt: "",
      bomAccBy: "",
    }).where(eq(schema.pos.id, poId)),
  );
  const ringkas = `ACC BOM DIBATALKAN — stok kembali: ${stok.ringkas}; Register HPP bahan berkurang ${rupiah(stok.totalNilai)}; PO kembali menunggu ACC Purchasing. Alasan: ${alasan}`;
  queries.push(eventQ(poId, 2, "cek-bahan", ringkas, g.user, alasan, po.materialStatus, "cek_stok"));
  queries.push(activityQ(poId, g.user, `Batal ACC BOM ${poId}`, ringkas));
  await db!.batch(queries as [Q, ...Q[]]);
  revalidateAll(poId);
  return { ok: true, message: `ACC BOM ${po.kledoNo || poId} dibatalkan — stok kembali (${stok.ringkas}), HPP bahan berkurang ${rupiah(stok.totalNilai)}.` };
}

export async function koreksiPemakaian(formData: FormData): Promise<PembalikanResult> {
  const g = await guard(
    ["Purchasing", "Koordinator Vendor"],
    "Koreksi pemakaian bahan hanya bisa dilakukan Purchasing, Koordinator Vendor, atau Admin/Konsultan Sistem.",
  );
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const materialId = num(formData.get("materialId"));
  const qtyKoreksi = num(formData.get("qtyKoreksi"));
  const alasan = str(formData.get("alasan"));
  if (!alasan) return { ok: false, error: "Alasan koreksi pemakaian wajib diisi." };
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — pemakaiannya sudah ikut dibalik." };
  const usages = await db!.select().from(schema.materialUsages)
    .where(eq(schema.materialUsages.poId, poId)).orderBy(asc(schema.materialUsages.id));
  const sisaQty = netUsageQty(usages, materialId);
  const cek = cekKoreksiPemakaian(sisaQty, qtyKoreksi);
  if (!cek.ok) return { ok: false, error: cek.error };
  // Snapshot harga + posisi dari pemakaian asal terakhir bahan ini.
  const asal = [...usages].reverse().find((u) => u.materialId === materialId && u.qty > 0);
  if (!asal) return { ok: false, error: "Pemakaian asal bahan ini tidak ditemukan." };
  const matRows = await db!.select().from(schema.materials)
    .where(eq(schema.materials.id, materialId)).limit(1);
  const m = matRows[0];
  if (!m) return { ok: false, error: "Bahan tidak ditemukan." };
  const vendorId = asal.vendorId;
  const key = vendorId ? `vendor:${vendorId}` : "gudang";
  const posRows = await db!.select().from(schema.materialStockPositions)
    .where(and(
      eq(schema.materialStockPositions.materialId, materialId),
      eq(schema.materialStockPositions.positionKey, key),
    )).limit(1);
  const nilai = qtyKoreksi * asal.unitCost;
  const queries: Q[] = [];
  if (posRows[0]) {
    queries.push(
      db!.update(schema.materialStockPositions)
        .set({ qty: posRows[0].qty + qtyKoreksi, updatedAt: new Date() })
        .where(eq(schema.materialStockPositions.id, posRows[0].id)),
    );
  } else {
    queries.push(
      db!.insert(schema.materialStockPositions).values({
        materialId, vendorId, positionKey: key, qty: qtyKoreksi,
      }),
    );
  }
  queries.push(
    db!.update(schema.materials)
      .set({ qtyOnHand: m.qtyOnHand + qtyKoreksi, totalValue: (m.qtyOnHand + qtyKoreksi) * m.avgCost })
      .where(eq(schema.materials.id, m.id)),
  );
  queries.push(
    db!.insert(schema.materialMovements).values({
      materialId, type: "masuk", qty: qtyKoreksi, unitCost: asal.unitCost,
      avgBefore: m.avgCost, avgAfter: m.avgCost,
      qtyBefore: m.qtyOnHand, qtyAfter: m.qtyOnHand + qtyKoreksi,
      poId, vendorId,
      note: `Koreksi pemakaian PO ${poId} — stok kembali ${fmt(qtyKoreksi)} ${m.unit} (snapshot ${rupiah(asal.unitCost)}/${m.unit}). Alasan: ${alasan}`,
    }),
  );
  queries.push(
    db!.insert(schema.materialUsages).values({
      poId, materialId, vendorId, qty: -qtyKoreksi,
      unitCost: asal.unitCost, totalCost: -nilai,
      note: `Koreksi pemakaian bahan — dokumen pembalik. Alasan: ${alasan}`,
    }),
  );
  const ringkas = `Koreksi pemakaian ${m.name}: ${fmt(qtyKoreksi)} ${m.unit} kembali ke stok, Register HPP berkurang ${rupiah(nilai)} (snapshot ${rupiah(asal.unitCost)}/${m.unit}), sisa pemakaian ${fmt(sisaQty - qtyKoreksi)} ${m.unit}. Alasan: ${alasan}`;
  queries.push(eventQ(poId, 2, "cek-bahan", ringkas, g.user, alasan, String(sisaQty), String(sisaQty - qtyKoreksi)));
  queries.push(activityQ(poId, g.user, `Koreksi pemakaian bahan ${poId}`, ringkas));
  await db!.batch(queries as [Q, ...Q[]]);
  revalidateAll(poId);
  return { ok: true, message: `Koreksi tercatat — stok ${m.name} kembali ${fmt(qtyKoreksi)} ${m.unit}, HPP berkurang ${rupiah(nilai)}.` };
}

/* ── Batal surat jalan / pengiriman ────────────────────────────── */

export async function batalSuratJalan(formData: FormData): Promise<PembalikanResult> {
  const g = await guard(
    ["Admin Produksi", "Koordinator Vendor"],
    "Batal surat jalan hanya bisa dilakukan Admin Produksi, Koordinator Vendor, atau Admin/Konsultan Sistem.",
  );
  if ("error" in g) return g.error;
  const poId = str(formData.get("poId"));
  const alasan = str(formData.get("alasan"));
  if (!alasan) return { ok: false, error: "Alasan batal surat jalan wajib diisi." };
  const po = await loadPo(poId);
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (po.status === "batal") return { ok: false, error: "PO ini sudah BATAL — surat jalannya sudah ikut batal." };
  if (!po.deliveryNoteNo || !["surat_jalan", "terkirim"].includes(po.packingStatus)) {
    return { ok: false, error: "Tidak ada surat jalan aktif yang bisa dibatalkan (belum terbit, atau sudah diterima pelanggan)." };
  }
  const noLama = po.deliveryNoteNo;
  const queries: Q[] = [
    db!.update(schema.pos).set({
      packingStatus: "terjadwal",
      deliveryNoteNo: "",
      deliveryNoteAt: "",
      shipDate: "",
      shippedBy: "",
      ...(po.status === "terkirim" ? { status: "berjalan" } : {}),
    }).where(eq(schema.pos.id, poId)),
  ];
  const ringkas = `Surat jalan ${noLama} BATAL — pengiriman dibatalkan, PO kembali siap kirim (surat jalan baru bisa diterbitkan, nomor lama tidak dipakai ulang). Alasan: ${alasan}`;
  queries.push(eventQ(poId, 9, "pengiriman", ringkas, g.user, alasan, noLama, "batal"));
  queries.push(activityQ(poId, g.user, `Batal surat jalan ${noLama}`, ringkas));
  await db!.batch(queries as [Q, ...Q[]]);
  revalidateAll(poId);
  return { ok: true, message: `Surat jalan ${noLama} BATAL — PO kembali siap kirim.` };
}
