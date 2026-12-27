import Link from "next/link";
import { loadHppList, loadPos, loadVendors } from "@/lib/data";
import { Card, CardBody, CardHeader, Field, Money, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { HelpButton } from "@/components/HelpButton";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { PIPELINE_STAGES, processLabelWithGroup, stageLabel } from "@/lib/pipeline";
import { formatDate } from "@/lib/format";

export default async function LaporanPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tahapan?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const [pos, vendors, hppList] = await Promise.all([loadPos(), loadVendors(), loadHppList()]);
  const totalReject = pos.reduce((s, p) => s + p.totalReject, 0);
  const totalHpp = hppList.reduce((s, x) => s + x.hpp.total, 0);
  const rejectByProcess = new Map<string, number>();
  for (const v of vendors) {
    for (const h of v.history) {
      const label = processLabelWithGroup(h.process, h.kelompok);
      rejectByProcess.set(label, (rejectByProcess.get(label) ?? 0) + h.qtyReject);
    }
  }

  const q = (params.q ?? "").trim().toLowerCase();
  const tahapan = PIPELINE_STAGES.some((x) => String(x.n) === params.tahapan) ? params.tahapan! : "";
  const sort = params.sort ?? "po";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const rows = sortRows(
    pos.filter((p) => {
      if (tahapan && p.pipelineStage !== Number(tahapan)) return false;
      if (q && !(p.id + " " + p.kledoNo + " " + p.customer + " " + p.product).toLowerCase().includes(q)) return false;
      return true;
    }),
    sort,
    dir,
    (p, k) =>
      k === "produk" ? p.product.toLowerCase()
      : k === "pelanggan" ? p.customer.toLowerCase()
      : k === "tanggal" ? p.poDate
      : k === "kirim" ? p.shipDate
      : k === "hari" ? (p.totalDays ?? -1)
      : k === "reject" ? p.totalReject
      : k === "tahapan" ? p.pipelineStage
      : (p.kledoNo || p.id).toLowerCase(),
  );
  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/laporan" params={params} className={className} />
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-3">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Laporan</h1>
            <HelpButton title="Laporan">
              <p>
                Lama pengerjaan per PO, kemampuan vendor, jumlah reject, dan ringkasan Register HPP. Filter tahapan
                termasuk Perakitan sesudah Pond; proses vendor berlabel kelompoknya.
              </p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
            Lama pengerjaan per PO, kemampuan vendor, jumlah reject, dan ringkasan Register HPP.
          </p>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SO, PO, pelanggan, produk…" className={inputCls} />
          </Field>
          <Field label="Tahapan">
            <AutoSelect name="tahapan" defaultValue={tahapan} className={inputCls}>
              <option value="">Semua tahapan</option>
              {PIPELINE_STAGES.map((x) => <option key={x.key} value={String(x.n)}>{x.label}</option>)}
            </AutoSelect>
          </Field>
          <Link href="/laporan" className={resetBtnCls}>Reset</Link>
          <span className="self-center text-xs font-semibold text-blue-800">{rows.length} PO</span>
        </form>
      </div>
      <p className="mb-4">
        <Link href="/laporan/csv" className="rounded-xl bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">
          Unduh laporan PO (CSV)
        </Link>
      </p>

      <Card className="mb-4">
        <CardHeader color="blue" title="Lama pengerjaan per PO" />
        <CardBody>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[15px] font-bold text-black uppercase">
                {head("No. SO / PO", "po")}
                {head("Produk", "produk")}
                {head("Pelanggan", "pelanggan")}
                {head("Tanggal PO", "tanggal")}
                {head("Kirim", "kirim")}
                {head("Total hari", "hari", "text-right")}
                {head("Reject", "reject", "text-right")}
                {head("Tahapan", "tahapan")}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-2">
                    <Link href={`/po/${encodeURIComponent(p.id)}`} className="font-bold text-blue-800 hover:underline">
                      {p.kledoNo && p.kledoNo !== p.id ? p.kledoNo : p.id}
                    </Link>
                    {p.kledoNo && p.kledoNo !== p.id && <span className="block text-xs text-slate-500">PO: {p.id}</span>}
                  </td>
                  <td className="py-2 pr-2">{p.product}</td>
                  <td className="py-2 pr-2">{p.customer}</td>
                  <td className="py-2 pr-2">{formatDate(p.poDate)}</td>
                  <td className="py-2 pr-2">{formatDate(p.shipDate)}</td>
                  <td className="py-2 pr-2">{p.totalDays !== null ? `${p.totalDays} hari` : "—"}</td>
                  <td className="py-2 pr-2">{p.totalReject}</td>
                  <td className="py-2"><strong>{stageLabel(p.pipelineStage)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader color="blue" title="Kemampuan vendor" />
          <CardBody>
          <ul className="space-y-2 text-sm">
            {vendors
              .filter((v) => v.avgDaysByProcess.length > 0)
              .map((v) => (
                <li key={v.id} className="border-b border-slate-100 pb-2 last:border-0">
                  <Link href={`/vendor/${v.id}`} className="font-semibold text-blue-800 hover:underline">
                    {v.name}
                  </Link>{" "}
                  — {v.avgDaysByProcess.map((a) => `${processLabelWithGroup(a.process)}: ${a.avgDays} hari (${a.count}x)`).join(" • ")}
                </li>
              ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Rata-rata dihitung dari pekerjaan selesai yang benar-benar tercatat.</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader color="blue" title="Reject & ringkasan Register HPP" />
          <CardBody>
          <p className="text-sm">
            Total reject semua PO: <strong>{totalReject}</strong>
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {[...rejectByProcess.entries()].map(([process, n]) => (
              <li key={process} className="flex justify-between border-b border-slate-100 pb-1 last:border-0">
                <span>{process}</span>
                <strong>{n}</strong>
              </li>
            ))}
            {rejectByProcess.size === 0 && <li className="text-slate-500">Belum ada reject tercatat.</li>}
          </ul>
          <p className="mt-4 text-sm">
            Total Register HPP semua PO: <strong><Money value={totalHpp} /></strong>
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {hppList.map(({ po, hpp }) => (
              <li key={po.id} className="flex justify-between border-b border-slate-100 pb-1 last:border-0">
                <Link href={`/po/${encodeURIComponent(po.id)}`} className="font-semibold text-blue-800 hover:underline">
                  {po.kledoNo && po.kledoNo !== po.id ? po.kledoNo : po.id} — {po.product}
                </Link>
                <span>
                  <Money value={hpp.total} /> (<Money value={hpp.perBox} />/box)
                </span>
              </li>
            ))}
          </ul>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
