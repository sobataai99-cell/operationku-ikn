import Link from "next/link";
import { loadVendors } from "@/lib/data";
import { Card, CardHeader, Field, StatCard, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { formatDate, rupiah } from "@/lib/format";

/**
 * Vendor History (Amir 2026-12-24): laporan pekerjaan selesai per
 * vendor, bisa dilihat kapan saja, filter waktu semua waktu/bulan.
 * Klik vendor untuk rincian riwayat PO, durasi, dan nilai invoice.
 * Nilai invoice dari catatan Invoice Vendor yang sama dengan Register.
 */

type Row = {
  vendorId: number;
  vendor: string;
  poId: string;
  kledoNo: string;
  product: string;
  process: string;
  dateIn: string;
  dateOut: string;
  days: number | null;
  qty: number;
  unit: string;
  invoiceAmount: number;
};

export default async function VendorHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vendor?: string; bulan?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const vendors = await loadVendors();
  const q = (params.q ?? "").trim().toLowerCase();
  const sort = params.sort ?? "selesai";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const bulan = /^\d{4}-\d{2}$/.test(params.bulan ?? "") ? params.bulan! : "";

  const allRows: Row[] = vendors.flatMap((v) =>
    v.history.map((h) => ({
      vendorId: v.id,
      vendor: v.name,
      poId: h.poId,
      kledoNo: h.kledoNo,
      product: h.product,
      process: h.process,
      dateIn: h.dateIn,
      dateOut: h.dateOut,
      days: h.days,
      qty: h.qty,
      unit: h.unit,
      invoiceAmount: h.invoiceAmount,
    })),
  );
  const vendorOptions = [...new Set(allRows.map((r) => r.vendor))].sort();
  const vendor = vendorOptions.includes(params.vendor ?? "") ? params.vendor! : "";

  const rows = sortRows(
    allRows.filter((r) => {
      if (vendor && r.vendor !== vendor) return false;
      if (bulan && !r.dateOut.startsWith(bulan)) return false;
      if (q && !(r.vendor + " " + r.poId + " " + r.kledoNo + " " + r.product + " " + r.process).toLowerCase().includes(q)) return false;
      return true;
    }),
    sort,
    dir,
    (r, k) =>
      k === "vendor" ? r.vendor.toLowerCase()
      : k === "po" ? (r.kledoNo || r.poId).toLowerCase()
      : k === "proses" ? r.process.toLowerCase()
      : k === "pcs" ? r.qty
      : k === "durasi" ? (r.days ?? -1)
      : k === "invoice" ? r.invoiceAmount
      : r.dateOut,
  );

  const perVendor = new Map<string, { id: number; po: Set<string>; pcs: number; invoice: number; count: number }>();
  for (const r of rows) {
    const cur = perVendor.get(r.vendor) ?? { id: r.vendorId, po: new Set<string>(), pcs: 0, invoice: 0, count: 0 };
    cur.po.add(r.poId);
    cur.pcs += r.qty;
    cur.invoice += r.invoiceAmount;
    cur.count += 1;
    perVendor.set(r.vendor, cur);
  }
  const ringkas = [...perVendor.entries()].sort((a, b) => b[1].invoice - a[1].invoice);
  const totalInvoice = rows.reduce((s, r) => s + r.invoiceAmount, 0);
  const totalPcs = rows.reduce((s, r) => s + r.qty, 0);

  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/vendor/history" params={params} className={className} />
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Vendor — History</h1>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
            Laporan pekerjaan vendor yang sudah selesai, bisa dilihat kapan saja. Klik nama vendor untuk rincian
            riwayatnya.
          </p>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari vendor, SO, PO, produk…" className={inputCls} />
          </Field>
          <Field label="Vendor">
            <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
              <option value="">Semua vendor</option>
              {vendorOptions.map((x) => <option key={x} value={x}>{x}</option>)}
            </AutoSelect>
          </Field>
          <Field label="Bulan selesai">
            <input type="month" name="bulan" defaultValue={bulan} className={inputCls} />
          </Field>
          <button type="submit" className={resetBtnCls}>Terapkan bulan</button>
          <Link href="/vendor/history" className={resetBtnCls}>Semua waktu</Link>
        </form>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Pekerjaan selesai" value={`${rows.length} pekerjaan`} sub={bulan ? `bulan ${bulan}` : "semua waktu"} tone="blue" />
        <StatCard label="Vendor" value={`${perVendor.size} vendor`} sub="pernah mengerjakan" tone="purple" />
        <StatCard label="Total pcs" value={totalPcs.toLocaleString("id-ID")} sub="pekerjaan selesai" tone="green" />
        <StatCard label="Nilai invoice tercatat" value={rupiah(totalInvoice)} sub="dari Invoice Vendor" tone="orange" />
      </div>

      <Card className="mt-4">
        <CardHeader title="Ringkasan per Vendor" sub="Klik vendor untuk rincian riwayat PO, durasi, dan nilai invoice." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                <th className="px-3 py-2 font-semibold">Vendor</th>
                <th className="px-3 py-2 text-right font-semibold">Pekerjaan</th>
                <th className="px-3 py-2 text-right font-semibold">PO</th>
                <th className="px-3 py-2 text-right font-semibold">Pcs</th>
                <th className="px-3 py-2 text-right font-semibold">Nilai invoice</th>
              </tr>
            </thead>
            <tbody>
              {ringkas.map(([name, v]) => (
                <tr key={name} className="border-b border-slate-100 hover:bg-blue-50/60">
                  <td className="px-3 py-2">
                    <Link href={`/vendor/${v.id}`} className="font-bold text-blue-800 hover:underline">{name}</Link>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{v.count}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{v.po.size}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{v.pcs.toLocaleString("id-ID")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{v.invoice > 0 ? rupiah(v.invoice) : "—"}</td>
                </tr>
              ))}
              {ringkas.length === 0 && (
                <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-500">Belum ada pekerjaan selesai sesuai saringan.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Rincian Pekerjaan Selesai" sub="Kepala kolom bisa diklik untuk menyortir." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                {head("Vendor", "vendor")}
                {head("No. SO / PO", "po")}
                <th className="px-3 py-2 font-semibold whitespace-nowrap">Produk</th>
                {head("Pekerjaan", "proses")}
                {head("Jumlah", "pcs", "text-right")}
                <th className="px-3 py-2 font-semibold whitespace-nowrap">Masuk</th>
                {head("Selesai", "selesai")}
                {head("Durasi", "durasi", "text-right")}
                {head("Nilai invoice", "invoice", "text-right")}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.vendorId}-${r.poId}-${r.process}-${r.dateOut}`} className="border-b border-slate-100 hover:bg-blue-50/60">
                  <td className="px-3 py-2">
                    <Link href={`/vendor/${r.vendorId}`} className="font-bold text-blue-800 hover:underline">{r.vendor}</Link>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={`/po/${encodeURIComponent(r.poId)}`} className="font-bold text-blue-800 hover:underline">
                      {r.kledoNo && r.kledoNo !== r.poId ? r.kledoNo : r.poId}
                    </Link>
                    {r.kledoNo && r.kledoNo !== r.poId && <span className="block text-xs text-slate-500">PO: {r.poId}</span>}
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{r.product}</td>
                  <td className="px-3 py-2">{r.process}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.qty.toLocaleString("id-ID")} {r.unit}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-700">{r.dateIn ? formatDate(r.dateIn) : "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-700">{r.dateOut ? formatDate(r.dateOut) : "—"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.days !== null ? `${r.days} hari` : "—"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.invoiceAmount > 0 ? rupiah(r.invoiceAmount) : "—"}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={9} className="px-3 py-6 text-center text-sm text-slate-500">Belum ada riwayat sesuai saringan.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
