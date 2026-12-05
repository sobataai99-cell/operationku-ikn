import { loadPos } from "@/lib/data";

/** Unduh laporan PO sebagai CSV (dibuka di Excel / Spreadsheet). */
export async function GET() {
  const pos = await loadPos();
  const header = "No PO,No Kledo,Pelanggan,Produk,Jumlah,Satuan,Tanggal PO,Tanggal Harus Selesai,Tanggal Kirim,Total Hari,Reject,Status,Tahap Sekarang,Vendor Sekarang";
  const rows = pos.map((p) =>
    [
      p.id,
      p.kledoNo,
      `"${p.customer}"`,
      `"${p.product}"`,
      p.qty,
      p.unit,
      p.poDate,
      p.dueDate,
      p.shipDate,
      p.totalDays ?? "",
      p.totalReject,
      p.status,
      `"${p.currentStage}"`,
      `"${p.currentVendor}"`,
    ].join(","),
  );
  const csv = [header, ...rows].join("\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="laporan-po-operationku.csv"',
    },
  });
}
