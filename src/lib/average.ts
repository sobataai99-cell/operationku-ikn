/**
 * Sistem AVERAGE (rata-rata tertimbang) untuk harga bahan baku, per SKU.
 *
 * Aturan dari Amir (2026-12-05):
 * - Bahan masuk: rata-rata baru =
 *     (qty_lama x avg_lama + qty_masuk x harga_masuk) / (qty_lama + qty_masuk)
 * - Bahan dipakai: stok berkurang, avg_cost TIDAK berubah,
 *   total_value = qty_sisa x avg_cost.
 * - Biaya bahan di Register HPP = qty terpakai x avg_cost saat dipakai
 *   (snapshot, supaya HPP PO lama tidak ikut berubah kalau harga naik).
 *
 * Contoh yang harus benar:
 *   Duplek 350gr masuk 1000 lembar @ Rp100  -> stok 1000, rata-rata Rp100
 *   Duplek 350gr masuk 1000 lembar @ Rp200  -> stok 2000, rata-rata Rp150
 *   Dipakai 500 lembar -> stok 1500, rata-rata tetap Rp150, nilai Rp225.000
 *
 * Semua uang dalam integer rupiah; rata-rata dibulatkan ke rupiah terdekat.
 */

export type AverageState = {
  qty: number;
  avgCost: number;
  totalValue: number;
};

export type AverageResult = AverageState & {
  avgBefore: number;
  qtyBefore: number;
  avgAfter: number;
  qtyAfter: number;
};

/** Hitung rata-rata baru saat bahan masuk (pembelian / pengadaan). */
export function applyReceipt(
  state: AverageState,
  qtyIn: number,
  costPerUnit: number,
): AverageResult {
  if (qtyIn <= 0) throw new Error("Jumlah masuk harus lebih dari 0");
  if (costPerUnit < 0) throw new Error("Harga masuk tidak boleh negatif");
  const qtyBefore = state.qty;
  const avgBefore = state.avgCost;
  const qty = qtyBefore + qtyIn;
  const total = qtyBefore * avgBefore + qtyIn * costPerUnit;
  const avgCost = Math.round(total / qty);
  return { qty, avgCost, totalValue: qty * avgCost, avgBefore, qtyBefore, avgAfter: avgCost, qtyAfter: qty };
}

/** Hitung stok baru saat bahan dipakai. Rata-rata TIDAK berubah. */
export function applyUsage(state: AverageState, qtyUsed: number): AverageResult {
  if (qtyUsed <= 0) throw new Error("Jumlah pakai harus lebih dari 0");
  if (qtyUsed > state.qty) {
    throw new Error(`Stok tidak cukup: sisa ${state.qty}, mau dipakai ${qtyUsed}`);
  }
  const qty = state.qty - qtyUsed;
  return {
    qty,
    avgCost: state.avgCost,
    totalValue: qty * state.avgCost,
    avgBefore: state.avgCost,
    qtyBefore: state.qty,
    avgAfter: state.avgCost,
    qtyAfter: qty,
  };
}

/** Biaya bahan untuk Register HPP: qty terpakai x avg_cost saat dipakai. */
export function materialCost(qtyUsed: number, avgCostAtUse: number): number {
  return qtyUsed * avgCostAtUse;
}
