import Link from "next/link";
import { loadHppList, loadPos, loadVendors } from "@/lib/data";
import { Card, CardBody, CardHeader, Money, PageTitle } from "@/components/ui";
import { formatDate } from "@/lib/format";

export default async function LaporanPage() {
  const [pos, vendors, hppList] = await Promise.all([loadPos(), loadVendors(), loadHppList()]);
  const totalReject = pos.reduce((s, p) => s + p.totalReject, 0);
  const totalHpp = hppList.reduce((s, x) => s + x.hpp.total, 0);
  const rejectByProcess = new Map<string, number>();
  for (const v of vendors) {
    for (const h of v.history) {
      rejectByProcess.set(h.process, (rejectByProcess.get(h.process) ?? 0) + h.qtyReject);
    }
  }

  return (
    <div>
      <PageTitle title="Laporan" sub="Lama pengerjaan per PO, kemampuan vendor, jumlah reject, dan ringkasan HPP." />
      <p className="mb-4">
        <Link href="/laporan/csv" className="rounded-xl bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">
          Unduh laporan PO (CSV)
        </Link>
      </p>

      <Card className="mb-4">
        <CardHeader title="Lama pengerjaan per PO" />
        <CardBody>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                <th className="py-2 pr-2">PO</th>
                <th className="py-2 pr-2">Produk</th>
                <th className="py-2 pr-2">Pelanggan</th>
                <th className="py-2 pr-2">PO</th>
                <th className="py-2 pr-2">Kirim</th>
                <th className="py-2 pr-2">Total hari</th>
                <th className="py-2 pr-2">Reject</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {pos.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-2">
                    <Link href={`/po/${p.id}`} className="font-semibold text-blue-800 hover:underline">
                      {p.id}
                    </Link>
                  </td>
                  <td className="py-2 pr-2">{p.product}</td>
                  <td className="py-2 pr-2">{p.customer}</td>
                  <td className="py-2 pr-2">{formatDate(p.poDate)}</td>
                  <td className="py-2 pr-2">{formatDate(p.shipDate)}</td>
                  <td className="py-2 pr-2">{p.totalDays !== null ? `${p.totalDays} hari` : "—"}</td>
                  <td className="py-2 pr-2">{p.totalReject}</td>
                  <td className="py-2">{p.status === "terkirim" ? "Terkirim" : p.status === "selesai" ? "Selesai" : "Berjalan"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Kemampuan vendor" />
          <CardBody>
          <ul className="space-y-2 text-sm">
            {vendors
              .filter((v) => v.avgDaysByProcess.length > 0)
              .map((v) => (
                <li key={v.id} className="border-b border-slate-100 pb-2 last:border-0">
                  <Link href={`/vendor/${v.id}`} className="font-semibold text-blue-800 hover:underline">
                    {v.name}
                  </Link>{" "}
                  — {v.avgDaysByProcess.map((a) => `${a.process}: ${a.avgDays} hari (${a.count}x)`).join(" • ")}
                </li>
              ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Rata-rata dihitung dari pekerjaan selesai yang benar-benar tercatat.</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Reject & ringkasan HPP" />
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
            Total HPP semua PO: <strong><Money value={totalHpp} /></strong>
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {hppList.map(({ po, hpp }) => (
              <li key={po.id} className="flex justify-between border-b border-slate-100 pb-1 last:border-0">
                <Link href={`/po/${po.id}`} className="font-semibold text-blue-800 hover:underline">
                  {po.id} — {po.product}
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
