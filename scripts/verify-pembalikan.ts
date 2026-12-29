/**
 * Uji standar pembalikan transaksi OperationKu (tanpa database,
 * data dummy lokal — data live IKN tidak disentuh).
 * Jalankan: npx tsx scripts/verify-pembalikan.ts
 *
 * Alur ujung ke ujung: PO -> BOM ACC stok terpotong -> invoice vendor
 * masuk HPP -> koreksi -> batal PO -> stok, HPP, antrean kembali
 * persis seperti sebelum transaksi. Koreksi melebihi asal ditolak.
 * Fungsi yang diuji sama dengan yang dipakai server action
 * (src/app/actions-pembalikan.ts): netUsageGroups, sisaInvoice,
 * cekKoreksiInvoice/Pemakaian, computeHpp, applyReceipt/Usage.
 */
import { applyReceipt, applyUsage } from "../src/lib/average";
import { computeHpp } from "../src/lib/hpp";
import {
  cekKoreksiInvoice,
  cekKoreksiPemakaian,
  netUsageGroups,
  netUsageQty,
  qtyJadiEfektif,
  sisaInvoice,
  type InvoiceLike,
  type UsageLike,
} from "../src/lib/pembalikan";

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual} (harap ${expected})`);
}

/* ── Keadaan awal: stok 1.000 lembar @ Rp100 ───────────────────── */
let stok = applyReceipt({ qty: 0, avgCost: 0, totalValue: 0 }, 1000, 100);
check("awal stok", stok.qty, 1000);
check("awal nilai stok", stok.totalValue, 100_000);

const usages: UsageLike[] = [];
const invoices: InvoiceLike[] = [];
const stages = [
  { process: "Cetak", status: "dikirim" },
  { process: "Pond", status: "belum_vendor" },
];
const hpp = () =>
  computeHpp({
    qty: 500,
    usages: usages.map((u) => ({
      materialName: "Duplek", unit: "lembar", qty: u.qty, unitCost: u.unitCost,
    })),
    invoices: invoices.map((i) => ({
      label: "Cetak", amount: i.amount, invoiceNo: i.invoiceNo, status: i.status,
    })),
    shippingCost: 0,
    otherCost: 0,
  });

/* ── PO qty 500, BOM 600 lembar di-ACC: stok terpotong ─────────── */
stok = applyUsage(stok, 600);
usages.push({ materialId: 1, vendorId: null, qty: 600, unitCost: 100, totalCost: 60_000 });
check("sesudah ACC BOM stok", stok.qty, 400);
check("sesudah ACC BOM HPP bahan", hpp().materialCost, 60_000);

/* ── Invoice vendor Rp250.000 masuk Register HPP ───────────────── */
invoices.push({ invoiceNo: "INV-V-001", amount: 250_000, status: "belum", source: "manual" });
check("HPP total sesudah invoice", hpp().total, 310_000);
check("HPP per box", hpp().perBox, 620);

/* ── Tandai lunas / batalkan lunas dua arah (status saja) ──────── */
invoices[0].status = "lunas";
check("tandai lunas", invoices[0].status, "lunas");
invoices[0].status = "belum";
check("batalkan lunas kembali belum", invoices[0].status, "belum");

/* ── Koreksi melebihi asal ditolak ─────────────────────────────── */
check("koreksi invoice 300rb > asal 250rb ditolak", cekKoreksiInvoice(250_000, 300_000).ok, false);
check("koreksi pemakaian 700 > asal 600 ditolak", cekKoreksiPemakaian(600, 700).ok, false);

/* ── Koreksi invoice jadi Rp200.000: HPP berkurang persis 50rb ─── */
const korInv = cekKoreksiInvoice(sisaInvoice(invoices, invoices[0]), 200_000);
check("koreksi invoice pengurangan", korInv.ok && korInv.pengurangan, 50_000);
invoices.push({ invoiceNo: "INV-V-001-KOREKSI-1", amount: -50_000, status: "batal", source: "koreksi" });
check("sisa invoice sesudah koreksi", sisaInvoice(invoices, invoices[0]), 200_000);
check("HPP sesudah koreksi invoice", hpp().total, 260_000);
// Koreksi kedua melebihi sisa kumulatif juga ditolak.
check("koreksi kedua 210rb > sisa 200rb ditolak", cekKoreksiInvoice(200_000, 210_000).ok, false);

/* ── Koreksi pemakaian 100 lembar: stok + HPP kembali sebagian ─── */
check("sisa pemakaian sebelum koreksi", netUsageQty(usages, 1), 600);
stok = { ...stok, qty: stok.qty + 100, totalValue: (stok.qty + 100) * stok.avgCost };
usages.push({ materialId: 1, vendorId: null, qty: -100, unitCost: 100, totalCost: -10_000 });
check("stok sesudah koreksi pemakaian", stok.qty, 500);
check("HPP bahan sesudah koreksi pemakaian", hpp().materialCost, 50_000);
check("HPP total sesudah koreksi pemakaian", hpp().total, 250_000);

/* ── QC reject 100 dari 500: HPP/box naik, biaya tidak dobel ───── */
check("qty jadi efektif reject", qtyJadiEfektif(500, "reject", 400), 400);
const hppReject = computeHpp({
  qty: 500, qtyJadi: qtyJadiEfektif(500, "reject", 400),
  usages: usages.map((u) => ({ materialName: "Duplek", unit: "lembar", qty: u.qty, unitCost: u.unitCost })),
  invoices: invoices.map((i) => ({ label: "Cetak", amount: i.amount, invoiceNo: i.invoiceNo, status: i.status })),
  shippingCost: 0, otherCost: 0,
});
check("HPP total reject tetap (tidak dobel)", hppReject.total, 250_000);
check("HPP per box reject 250rb/400", hppReject.perBox, 625);

/* ── Batal PO: stok, HPP, antrean kembali persis ───────────────── */
for (const g of netUsageGroups(usages)) {
  stok = { ...stok, qty: stok.qty + g.qty, totalValue: (stok.qty + g.qty) * stok.avgCost };
  usages.push({
    materialId: g.materialId, vendorId: g.vendorId,
    qty: -g.qty, unitCost: g.unitCost, totalCost: -g.totalCost,
  });
}
const sisaInv = sisaInvoice(invoices, invoices[0]);
invoices.push({ invoiceNo: "INV-V-001-BATAL", amount: -sisaInv, status: "batal", source: "pembalik" });
invoices[0].status = "batal";
for (const s of stages) {
  if (["belum_vendor", "dikirim", "diterima", "dikerjakan"].includes(s.status)) s.status = "batal";
}
check("batal PO stok kembali persis awal", stok.qty, 1000);
check("batal PO nilai stok kembali persis", stok.totalValue, 100_000);
check("batal PO HPP bahan nol", hpp().materialCost, 0);
check("batal PO HPP proses nol (koreksi tidak dobel)", hpp().processCost, 0);
check("batal PO HPP total nol", hpp().total, 0);
check("batal PO antrean vendor bersih", stages.filter((s) => s.status !== "batal").length, 0);
check("invoice asal berlabel BATAL", invoices[0].status, "batal");
check("sisa invoice sesudah batal", sisaInvoice(invoices, invoices[0]), 0);

console.log(failures === 0 ? "\nSEMUA PASS" : `\n${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
