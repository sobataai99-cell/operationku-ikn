/**
 * Seed OperationKu IKN ke Neon.
 * Jalankan:  npx drizzle-kit migrate && npm run db:seed
 * Membutuhkan DATABASE_URL di .env.local. TIDAK memakai drizzle-kit push --force.
 * Catatan: drizzle-kit migrate kadang keluar kode 0 tanpa membuat tabel
 * (driver HTTP). Setelah migrate, periksa tabel benar-benar ada di Neon;
 * kalau belum, terapkan migrasi manual lewat HTTP driver + baris jurnal.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "./index";
import * as schema from "./schema";
import * as seed from "@/lib/seed-data";
import { PROCESSES, VENDOR_PROCESS_MAP, vendorName, isStarred } from "@/lib/vendors";
import { applyReceipt, applyUsage } from "@/lib/average";
import { defaultProcessGroup, isFinishingProcess, isPerakitanProcess, serializeFinishingPlan } from "@/lib/pipeline";

async function main() {
  if (!db) throw new Error("DATABASE_URL belum diisi di .env.local");

  await db.insert(schema.companies).values({ id: seed.COMPANY.id, name: seed.COMPANY.name, domain: seed.COMPANY.domain }).onConflictDoNothing();

  // Proses (19) — simpan id-nya untuk dipakai di bawah.
  const processIds = new Map<string, number>();
  for (const name of PROCESSES) {
    const rows = await db.insert(schema.processes).values({ name, kelompok: defaultProcessGroup(name) }).onConflictDoNothing().returning({ id: schema.processes.id });
    if (rows.length > 0) {
      processIds.set(name, rows[0].id);
    } else {
      const found = await db.select().from(schema.processes).where(eq(schema.processes.name, name));
      if (found.length > 0) processIds.set(name, found[0].id);
    }
  }

  // Vendor (34) + hubungan proses-vendor (66).
  const vendorIds = new Map<string, number>();
  const vendorNames = new Set<string>();
  for (const [, list] of VENDOR_PROCESS_MAP) for (const v of list) vendorNames.add(vendorName(v));
  for (const name of vendorNames) {
    const rows = await db.insert(schema.vendors).values({ name }).onConflictDoNothing().returning({ id: schema.vendors.id });
    if (rows.length > 0) {
      vendorIds.set(name, rows[0].id);
    } else {
      const found = await db.select().from(schema.vendors).where(eq(schema.vendors.name, name));
      if (found.length > 0) vendorIds.set(name, found[0].id);
    }
  }
  let links = 0;
  for (const [processName, list] of VENDOR_PROCESS_MAP) {
    for (const entry of list) {
      const vid = vendorIds.get(vendorName(entry));
      const pid = processIds.get(processName);
      if (!vid || !pid) continue;
      await db.insert(schema.vendorProcesses).values({ vendorId: vid, processId: pid, starred: isStarred(entry) }).onConflictDoNothing();
      links++;
    }
  }

  // Bahan — hitung ulang dengan fungsi average yang sama seperti aplikasi,
  // supaya seed membuktikan logikanya (Duplek 350gr -> rata-rata Rp150).
  const materialIds = new Map<string, number>();
  for (const m of seed.MATERIALS) {
    const rows = await db
      .insert(schema.materials)
      .values({ sku: m.sku, name: m.name, unit: m.unit, qtyOnHand: 0, avgCost: 0, totalValue: 0 })
      .onConflictDoNothing()
      .returning({ id: schema.materials.id });
    let id = rows[0]?.id;
    if (!id) {
      const found = await db.select().from(schema.materials).where(eq(schema.materials.sku, m.sku));
      id = found[0]?.id;
    }
    if (id) materialIds.set(m.sku, id);
  }
  // Terapkan riwayat masuk/pakai berurutan dengan applyReceipt/applyUsage.
  const state = new Map<string, { qty: number; avgCost: number; totalValue: number }>();
  for (const mv of seed.MOVEMENTS) {
    const id = materialIds.get(mv.materialSku);
    if (!id) continue;
    const cur = state.get(mv.materialSku) ?? { qty: 0, avgCost: 0, totalValue: 0 };
    const next = mv.type === "masuk" ? applyReceipt(cur, mv.qty, mv.unitCost) : applyUsage(cur, mv.qty);
    state.set(mv.materialSku, { qty: next.qty, avgCost: next.avgCost, totalValue: next.totalValue });
    await db.insert(schema.materialMovements).values({
      materialId: id,
      type: mv.type,
      qty: mv.qty,
      unitCost: mv.unitCost,
      avgBefore: next.avgBefore,
      avgAfter: next.avgAfter,
      qtyBefore: next.qtyBefore,
      qtyAfter: next.qtyAfter,
      poId: mv.poId || null,
      note: mv.note,
    });
  }
  for (const [sku, s] of state) {
    const id = materialIds.get(sku);
    if (id) await db.update(schema.materials).set({ qtyOnHand: s.qty, avgCost: s.avgCost, totalValue: s.totalValue }).where(eq(schema.materials.id, id));
  }

  // Titipan bahan ke vendor.
  for (const c of seed.CONSIGNMENTS) {
    const mid = materialIds.get(c.materialSku);
    const vid = vendorIds.get(c.vendor);
    if (!mid || !vid) continue;
    await db.insert(schema.consignments).values({ materialId: mid, vendorId: vid, qtyTitip: c.qtyTitip, qtyTerpakai: c.qtyTerpakai, date: c.date, note: c.note });
  }

  // PO + tahap + pemakaian bahan + invoice + Register HPP.
  const stageIds = new Map<string, number>(); // "PO-...:seq" -> id
  for (const p of seed.POS) {
    // Rencana kepingan contoh mengikuti tahap contohnya: finishing
    // cetak sebelum Pond, perakitan (lem/packing) sesudah Pond.
    const tahapPo = seed.STAGES.filter((s) => s.poId === p.id);
    const finishingPlan = tahapPo.filter((s) => isFinishingProcess(s.process)).map((s) => s.process);
    const perakitanPlan = tahapPo.filter((s) => isPerakitanProcess(s.process)).map((s) => s.process);
    await db
      .insert(schema.pos)
      .values({ id: p.id, kledoNo: p.kledoNo, customer: p.customer, product: p.product, qty: p.qty, unit: p.unit, poDate: p.poDate, dueDate: p.dueDate, shipDate: p.shipDate, status: p.status, notes: p.notes, isExample: true, finishingPlan: serializeFinishingPlan(finishingPlan), perakitanPlan: serializeFinishingPlan(perakitanPlan) })
      .onConflictDoNothing();
    await db.insert(schema.hppRegisters).values({ poId: p.id, shippingCost: 0, otherCost: 0 }).onConflictDoNothing();
  }
  for (const s of seed.STAGES) {
    const pid = processIds.get(s.process);
    const vid = vendorIds.get(s.vendor);
    if (!pid || !vid) continue;
    const rows = await db
      .insert(schema.poStages)
      .values({
        poId: s.poId,
        seq: s.seq,
        processId: pid,
        vendorId: vid,
        status: s.status,
        dateIn: s.dateIn,
        dateOut: s.dateOut,
        qtyIn: s.qtyIn,
        qtyDone: s.qtyDone,
        qtyReject: s.qtyReject,
        note: s.note,
        vendorNote: s.vendorNote,
      })
      .returning({ id: schema.poStages.id });
    if (rows.length > 0) stageIds.set(`${s.poId}:${s.seq}`, rows[0].id);
  }
  for (const u of seed.USAGES) {
    const mid = materialIds.get(u.materialSku);
    const vid = vendorIds.get(u.vendor);
    if (!mid) continue;
    await db.insert(schema.materialUsages).values({
      poId: u.poId,
      materialId: mid,
      vendorId: vid ?? null,
      qty: u.qty,
      unitCost: u.unitCost,
      totalCost: u.qty * u.unitCost,
      note: u.note,
    });
  }
  for (const inv of seed.INVOICES) {
    const vid = vendorIds.get(inv.vendor);
    if (!vid) continue;
    await db.insert(schema.vendorInvoices).values({
      invoiceNo: inv.invoiceNo,
      vendorId: vid,
      poId: inv.poId,
      stageId: stageIds.get(`${inv.poId}:${inv.stageSeq}`) ?? null,
      date: inv.date,
      amount: inv.amount,
      status: inv.status,
      note: inv.note,
    });
  }
  for (const h of seed.HPP) {
    await db.update(schema.hppRegisters).set({ shippingCost: h.shippingCost, otherCost: h.otherCost, note: h.note }).where(eq(schema.hppRegisters.poId, h.poId));
  }
  for (const [key, value] of Object.entries(seed.SETTINGS)) {
    await db.insert(schema.settings).values({ key, value }).onConflictDoNothing();
  }

  const duplek = state.get("DUPLEK-350");
  console.log(
    `Seed selesai: ${PROCESSES.length} proses, ${vendorNames.size} vendor, ${links} hubungan proses-vendor, ` +
      `${seed.MATERIALS.length} bahan, ${seed.POS.length} PO contoh, ${seed.STAGES.length} tahap, ${seed.INVOICES.length} invoice.`,
  );
  console.log(`Duplek 350gr: stok ${duplek?.qty} lembar, rata-rata Rp${duplek?.avgCost}, nilai Rp${duplek?.totalValue}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
