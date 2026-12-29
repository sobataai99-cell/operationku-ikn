import { rupiah } from "./format";

/**
 * Register HPP per PO.
 *   Total HPP = Bahan (qty terpakai x avg_cost saat dipakai, snapshot)
 *             + Proses 1, 2, 3, ... (dari invoice vendor per tahap)
 *             + Ongkir (kolom sendiri, opsional)
 *             + Biaya Lain (kolom sendiri, opsional)
 *   HPP per box = Total HPP / jumlah box yang jadi (qty PO).
 */

export type ProcessRow = { label: string; amount: number; invoiceNo: string; status: string };

export type HppResult = {
  materialCost: number;
  materialRows: { label: string; qty: number; unit: string; unitCost: number; amount: number }[];
  processRows: ProcessRow[];
  processCost: number;
  shippingCost: number;
  otherCost: number;
  total: number;
  perBox: number;
  qty: number;
};

export type HppInput = {
  qty: number;
  /** Qty jadi efektif sesudah QC reject (pembalikan 2026-12-29):
   * HPP per box dibagi qty jadi, biaya tidak dobel/tidak dihapus. */
  qtyJadi?: number;
  usages: { materialName: string; unit: string; qty: number; unitCost: number }[];
  invoices: { label: string; amount: number; invoiceNo: string; status: string }[];
  shippingCost: number;
  otherCost: number;
};

export function computeHpp(input: HppInput): HppResult {
  const materialRows = input.usages.map((u) => ({
    label: u.materialName,
    qty: u.qty,
    unit: u.unit,
    unitCost: u.unitCost,
    amount: u.qty * u.unitCost,
  }));
  const materialCost = materialRows.reduce((s, r) => s + r.amount, 0);
  const processRows: ProcessRow[] = input.invoices.map((i) => ({
    label: i.label,
    amount: i.amount,
    invoiceNo: i.invoiceNo,
    status: i.status,
  }));
  const processCost = processRows.reduce((s, r) => s + r.amount, 0);
  const total = materialCost + processCost + input.shippingCost + input.otherCost;
  const qtyJadi = input.qtyJadi && input.qtyJadi > 0 ? input.qtyJadi : input.qty;
  const perBox = qtyJadi > 0 ? Math.round(total / qtyJadi) : 0;
  return {
    materialCost,
    materialRows,
    processRows,
    processCost,
    shippingCost: input.shippingCost,
    otherCost: input.otherCost,
    total,
    perBox,
    qty: qtyJadi,
  };
}

export function hppSummaryText(h: HppResult): string {
  return `Bahan ${rupiah(h.materialCost)} + Proses ${rupiah(h.processCost)} + Ongkir ${rupiah(h.shippingCost)} + Biaya lain ${rupiah(h.otherCost)} = ${rupiah(h.total)} (${rupiah(h.perBox)}/box)`;
}
