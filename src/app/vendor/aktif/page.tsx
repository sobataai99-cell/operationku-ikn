import Link from "next/link";
import { loadVendors } from "@/lib/data";
import { Card, CardHeader, Field, StatCard, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { formatDate } from "@/lib/format";

/**
 * Vendor Aktif (Amir 2026-12-24): pekerjaan vendor yang sedang
 * berjalan — berapa PO dan berapa pcs — tampil By Vendor / By
 * Pekerjaan. Diturunkan dari tahapan vendor PO yang sama dengan
 * antrean Cetak/Finishing/Pond, bukan tabel dobel.
 */

type Row = {
  vendorId: number;
  vendor: string;
  poId: string;
  kledoNo: string;
  product: string;
  process: string;
  status: string;
  dateIn: string;
  daysRunning: number | null;
  qty: number;
  unit: string;
};

const statusLabel: Record<string, string> = {
  dikirim: "Dikirim ke vendor",
  diterima: "Diterima vendor",
  dikerjakan: "Dikerjakan",
};

export default async function VendorAktifPage({
  searchParams,
}: {
  searchParams: Promise<{ tampil?: string; q?: string; proses?: string; vendor?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const vendors = await loadVendors();
  const tampil = params.tampil === "pekerjaan" ? "pekerjaan" : "vendor";
  const q = (params.q ?? "").trim().toLowerCase();
  const sort = params.sort ?? "vendor";
  const dir = params.dir === "desc" ? "desc" : "asc";

  const allRows: Row[] = vendors.flatMap((v) =>
    v.queue.map((x) => ({ vendorId: v.id, vendor: v.name, ...x })),
  );
  const prosesOptions = [...new Set(allRows.map((r) => r.process))].sort();
  const vendorOptions = [...new Set(allRows.map((r) => r.vendor))].sort();
  const proses = prosesOptions.includes(params.proses ?? "") ? params.proses! : "";
  const vendor = vendorOptions.includes(params.vendor ?? "") ? params.vendor! : "";

  const rows = sortRows(
    allRows.filter((r) => {
      if (proses && r.process !== proses) return false;
      if (vendor && r.vendor !== vendor) return false;
      if (q && !(r.vendor + " " + r.poId + " " + r.kledoNo + " " + r.product + " " + r.process).toLowerCase().includes(q)) return false;
      return true;
    }),
    sort,
    dir,
    (r, k) =>
      k === "po" ? (r.kledoNo || r.poId).toLowerCase()
      : k === "produk" ? r.product.toLowerCase()
      : k === "proses" ? r.process.toLowerCase()
      : k === "pcs" ? r.qty
      : k === "sejak" ? r.dateIn
      : r.vendor.toLowerCase(),
  );

  const vendorAktif = new Set(rows.map((r) => r.vendor)).size;
  const poAktif = new Set(rows.map((r) => r.poId)).size;
  const totalPcs = rows.reduce((s, r) => s + r.qty, 0);
  const pekerjaan = new Set(rows.map((r) => r.process)).size;

  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = tampil === "vendor" ? r.vendor : r.process;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const groupList = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "id"));

  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/vendor/aktif" params={params} className={className} />
  );
  const toggleCls = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-bold whitespace-nowrap shadow-[0_2px_8px_rgba(15,23,42,0.15)] ${
      active ? "bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
    }`;

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Vendor — Vendor Aktif</h1>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Pekerjaan yang sedang di tangan vendor: berapa PO dan berapa pcs. Data yang sama dengan antrean
              Cetak/Finishing/Pond.
            </p>
          </div>
          <div className="ml-auto flex shrink-0 gap-1.5">
            <Link href="/vendor/aktif?tampil=vendor" className={toggleCls(tampil === "vendor")}>By Vendor</Link>
            <Link href="/vendor/aktif?tampil=pekerjaan" className={toggleCls(tampil === "pekerjaan")}>By Pekerjaan</Link>
          </div>
        </div>
        <form method="get" className={filterBarCls}>
          <input type="hidden" name="tampil" value={tampil} />
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari vendor, SO, PO, produk…" className={inputCls} />
          </Field>
          <Field label="Pekerjaan">
            <AutoSelect name="proses" defaultValue={proses} className={inputCls}>
              <option value="">Semua pekerjaan</option>
              {prosesOptions.map((x) => <option key={x} value={x}>{x}</option>)}
            </AutoSelect>
          </Field>
          <Field label="Vendor">
            <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
              <option value="">Semua vendor</option>
              {vendorOptions.map((x) => <option key={x} value={x}>{x}</option>)}
            </AutoSelect>
          </Field>
          <Link href="/vendor/aktif" className={resetBtnCls}>Reset</Link>
        </form>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Vendor aktif" value={`${vendorAktif} vendor`} sub="sedang mengerjakan" tone="blue" />
        <StatCard label="PO berjalan di vendor" value={`${poAktif} PO`} sub="tahapan vendor terbuka" tone="orange" />
        <StatCard label="Total pcs" value={totalPcs.toLocaleString("id-ID")} sub="jumlah PO di vendor" tone="green" />
        <StatCard label="Jenis pekerjaan" value={`${pekerjaan} pekerjaan`} sub="cetak, finishing, pond, dst" tone="purple" />
      </div>

      {groupList.length === 0 ? (
        <Card className="mt-4">
          <CardHeader title="Tidak ada pekerjaan vendor berjalan" sub="Sesuai saringan yang dipilih." />
        </Card>
      ) : (
        groupList.map(([key, items]) => {
          const pcs = items.reduce((s, r) => s + r.qty, 0);
          const poCount = new Set(items.map((r) => r.poId)).size;
          return (
            <Card key={key} className="mt-4">
              <CardHeader
                title={tampil === "vendor" ? `Vendor ${key}` : key}
                sub={`${poCount} PO • ${pcs.toLocaleString("id-ID")} pcs${tampil === "pekerjaan" ? ` • ${new Set(items.map((r) => r.vendor)).size} vendor` : ""}`}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                      {tampil === "pekerjaan" && head("Vendor", "vendor")}
                      {head("No. SO / PO", "po")}
                      {head("Produk", "produk")}
                      {tampil === "vendor" && head("Pekerjaan", "proses")}
                      {head("Jumlah", "pcs", "text-right")}
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Status</th>
                      {head("Sejak", "sejak")}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((r) => (
                      <tr key={`${r.vendorId}-${r.poId}-${r.process}`} className="border-b border-slate-100 hover:bg-blue-50/60">
                        {tampil === "pekerjaan" && (
                          <td className="px-3 py-2">
                            <Link href={`/vendor/${r.vendorId}`} className="font-bold text-blue-800 hover:underline">{r.vendor}</Link>
                          </td>
                        )}
                        <td className="px-3 py-2 whitespace-nowrap">
                          <Link href={`/po/${encodeURIComponent(r.poId)}`} className="font-bold text-blue-800 hover:underline">
                            {r.kledoNo && r.kledoNo !== r.poId ? r.kledoNo : r.poId}
                          </Link>
                          {r.kledoNo && r.kledoNo !== r.poId && <span className="block text-xs text-slate-500">PO: {r.poId}</span>}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{r.product}</td>
                        {tampil === "vendor" && <td className="px-3 py-2">{r.process}</td>}
                        <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.qty.toLocaleString("id-ID")} {r.unit}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{statusLabel[r.status] ?? r.status}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                          {r.dateIn ? formatDate(r.dateIn) : "—"}
                          {r.daysRunning !== null && r.daysRunning > 0 ? ` • ${r.daysRunning} hari` : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}
