/**
 * Standar Pembalikan Transaksi (Amir 2026-12-29) — wilayah OperationKu.
 *
 * Batal = dokumen pembalik, bukan hapus. Di OperationKu dokumen
 * pembaliknya berupa baris bernilai negatif yang terhubung ke dokumen
 * asal, bertanggal baru, beralasan + pelaku tercatat di log:
 * - Invoice vendor: baris pembalik/koreksi amount negatif
 *   (invoiceNo "<asal>-BATAL" / "<asal>-KOREKSI-n", source
 *   "pembalik"/"koreksi"). Register HPP menjumlah semua baris, jadi
 *   HPP berkurang persis nilai yang dibalik; dokumen asal tetap
 *   terbaca berlabel BATAL/KOREKSI.
 * - Pemakaian bahan: baris pemakaian qty negatif dengan snapshot
 *   unitCost asal; stok fisik kembali sejumlah qty yang dibalik.
 * Tagihan pelanggan + invoice vendor resmi tetap di Kledo —
 * pembalikan di sini hanya catatan status pantau/Register HPP
 * OperationKu, tidak mengarang jurnal pelanggan.
 *
 * File ini hitungan murni (tanpa database) supaya bisa diuji angka
 * persis tanpa menyentuh data live.
 */

export type InvoiceLike = {
  invoiceNo: string;
  amount: number;
  status: string;
  source: string;
};

export const isPembalikInvoice = (i: InvoiceLike): boolean =>
  i.amount < 0 && (i.source === "pembalik" || i.source === "koreksi");

/** Baris pembalik/koreksi yang terhubung ke invoice asal ini. */
export function pembalikOf<T extends InvoiceLike>(invoices: T[], asalNo: string): T[] {
  return invoices.filter(
    (i) =>
      isPembalikInvoice(i) &&
      (i.invoiceNo === `${asalNo}-BATAL` || i.invoiceNo.startsWith(`${asalNo}-KOREKSI-`)),
  );
}

/**
 * Sisa nilai invoice asal sesudah pembalikan/koreksi kumulatif.
 * Tidak pernah negatif: koreksi melebihi asal ditolak sebelum disimpan.
 */
export function sisaInvoice(invoices: InvoiceLike[], asal: InvoiceLike): number {
  const dibalik = pembalikOf(invoices, asal.invoiceNo).reduce((s, i) => s - i.amount, 0);
  return Math.max(asal.amount - dibalik, 0);
}

export type KoreksiCheck =
  | { ok: true; pengurangan: number }
  | { ok: false; error: string };

/**
 * Batas kumulatif koreksi invoice: nilai benar tidak boleh melebihi
 * sisa nilai asal (koreksi hanya mengurangi; nilai yang kurang catat
 * ditambah lewat invoice baru, bukan menaikkan dokumen lama).
 */
export function cekKoreksiInvoice(sisa: number, nilaiBaru: number): KoreksiCheck {
  if (!Number.isFinite(nilaiBaru) || nilaiBaru < 0) {
    return { ok: false, error: "Nilai benar wajib diisi 0 atau lebih." };
  }
  if (nilaiBaru > sisa) {
    return {
      ok: false,
      error: `Koreksi ditolak — nilai benar melebihi sisa nilai invoice asal (${sisa.toLocaleString("id-ID")}). Total koreksi kumulatif tidak boleh melebihi dokumen asal.`,
    };
  }
  const pengurangan = sisa - nilaiBaru;
  if (pengurangan <= 0) {
    return { ok: false, error: "Nilai benar sama dengan sisa nilai sekarang — tidak ada yang dikoreksi." };
  }
  return { ok: true, pengurangan };
}

export type UsageLike = {
  materialId: number;
  vendorId: number | null;
  qty: number;
  unitCost: number;
  totalCost: number;
};

export type NetUsageGroup = {
  materialId: number;
  vendorId: number | null;
  unitCost: number;
  qty: number;
  totalCost: number;
};

/**
 * Pemakaian bersih per bahan+posisi+snapshot harga: baris asal
 * dikurangi baris pembaliknya. Inilah yang kembali ke stok dan
 * keluar dari Register HPP saat PO/ACC BOM dibatalkan — persis,
 * tidak dobel, snapshot nilai asal dipertahankan.
 */
export function netUsageGroups(usages: UsageLike[]): NetUsageGroup[] {
  const map = new Map<string, NetUsageGroup>();
  for (const u of usages) {
    const key = `${u.materialId}|${u.vendorId ?? 0}|${u.unitCost}`;
    const g = map.get(key) ?? {
      materialId: u.materialId,
      vendorId: u.vendorId,
      unitCost: u.unitCost,
      qty: 0,
      totalCost: 0,
    };
    g.qty += u.qty;
    g.totalCost += u.totalCost;
    map.set(key, g);
  }
  return [...map.values()].filter((g) => g.qty > 0);
}

/** Qty pemakaian bersih satu bahan pada satu PO (batas koreksi). */
export function netUsageQty(usages: UsageLike[], materialId: number): number {
  return usages
    .filter((u) => u.materialId === materialId)
    .reduce((s, u) => s + u.qty, 0);
}

/** Batas kumulatif koreksi pemakaian bahan. */
export function cekKoreksiPemakaian(sisaQty: number, qtyKoreksi: number): KoreksiCheck {
  if (!Number.isFinite(qtyKoreksi) || qtyKoreksi <= 0) {
    return { ok: false, error: "Qty koreksi wajib lebih dari 0." };
  }
  if (qtyKoreksi > sisaQty) {
    return {
      ok: false,
      error: `Koreksi ditolak — qty koreksi melebihi sisa pemakaian asal (${sisaQty.toLocaleString("id-ID")}). Total koreksi kumulatif tidak boleh melebihi dokumen asal.`,
    };
  }
  return { ok: true, pengurangan: qtyKoreksi };
}

/**
 * Qty jadi efektif untuk HPP per box sesudah QC: reject mengurangi
 * qty jadi, jadi HPP per box naik menyesuaikan — biaya bahan/vendor
 * tidak dihitung dobel dan tidak dihapus. Rework yang lolos QC lagi
 * memperbarui qcPassQty, HPP per box mengikuti hasil akhir.
 */
export function qtyJadiEfektif(qtyPo: number, qcStatus: string, qcPassQty: number): number {
  if (
    (qcStatus === "lolos" || qcStatus === "reject" || qcStatus === "perbaikan") &&
    qcPassQty > 0 &&
    qcPassQty < qtyPo
  ) {
    return qcPassQty;
  }
  return qtyPo;
}
