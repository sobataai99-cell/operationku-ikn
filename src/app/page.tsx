import Link from "next/link";
import { loadPos, loadVendors, loadMaterials, loadInvoices } from "@/lib/data";
import { Card, PageTitle, PoStatusBadge } from "@/components/ui";
import { formatDate, rupiah, todayIso } from "@/lib/format";

export default async function DashboardPage() {
  const [pos, vendors, bahan, invoices] = await Promise.all([loadPos(), loadVendors(), loadMaterials(), loadInvoices()]);
  const today = todayIso();

  const berjalan = pos.filter((p) => p.status === "berjalan");
  const terlambat = berjalan.filter((p) => p.dueDate && p.dueDate < today);
  const selesai7 = pos.filter((p) => {
    if (!p.shipDate) return false;
    const d = new Date(p.shipDate + "T00:00:00").getTime();
    const t = new Date(today + "T00:00:00").getTime();
    return t - d >= 0 && t - d <= 7 * 86_400_000;
  });
  const tersibuk = [...vendors].sort((a, b) => b.queue.length - a.queue.length)[0];
  const hampirHabis = bahan.consignments.filter((c) => c.sisa > 0 && c.sisa <= 500);
  const belumLunas = invoices.filter((i) => i.status === "belum");
  const totalBelumLunas = belumLunas.reduce((s, i) => s + i.amount, 0);

  return (
    <div>
      <PageTitle title="Dashboard" sub="Ringkasan pagi hari koordinator produksi IKN. Semua angka dihitung dari data di database." />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <p className="text-xs font-semibold text-stone-500 uppercase">PO sedang berjalan</p>
          <p className="mt-1 text-3xl font-bold">{berjalan.length}</p>
          <p className="text-xs text-stone-500">{terlambat.length} terlambat dari tanggal harus selesai</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-stone-500 uppercase">PO selesai 7 hari terakhir</p>
          <p className="mt-1 text-3xl font-bold">{selesai7.length}</p>
          <p className="text-xs text-stone-500">{selesai7.map((p) => p.id).join(", ") || "—"}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-stone-500 uppercase">Vendor tersibuk</p>
          <p className="mt-1 text-xl font-bold">{tersibuk ? tersibuk.name : "—"}</p>
          <p className="text-xs text-stone-500">{tersibuk ? `${tersibuk.queue.length} pekerjaan antre` : "Tidak ada antrean"}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-stone-500 uppercase">Invoice belum lunas</p>
          <p className="mt-1 text-3xl font-bold">{belumLunas.length}</p>
          <p className="text-xs text-stone-500">{rupiah(totalBelumLunas)}</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-bold">PO sedang berjalan</h2>
          {berjalan.length === 0 && <p className="text-sm text-stone-500">Tidak ada PO berjalan.</p>}
          <ul className="divide-y divide-stone-100">
            {berjalan.map((p) => (
              <li key={p.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/po/${p.id}`} className="font-bold text-stone-900 hover:underline">
                      {p.id} — {p.product}
                    </Link>
                    <p className="text-sm text-stone-500">
                      {p.customer} • {p.qty.toLocaleString("id-ID")} {p.unit} • harus selesai {formatDate(p.dueDate)}
                    </p>
                    <p className="text-sm text-stone-600">
                      Sedang di: <strong>{p.currentStage}</strong>
                      {p.currentVendor ? ` (${p.currentVendor})` : ""}
                    </p>
                  </div>
                  <PoStatusBadge status={p.status} />
                </div>
                {p.dueDate && p.dueDate < today && (
                  <p className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800">Terlambat</p>
                )}
              </li>
            ))}
          </ul>
          <Link href="/po" className="mt-4 inline-block text-sm font-semibold text-stone-900 underline">
            Lihat semua pesanan →
          </Link>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-bold">Perlu perhatian</h2>
          <ul className="space-y-2 text-sm">
            {terlambat.map((p) => (
              <li key={p.id} className="rounded-xl bg-red-50 px-3 py-2 text-red-900">
                <strong>{p.id}</strong> ({p.product}) melewati tanggal harus selesai {formatDate(p.dueDate)}.
              </li>
            ))}
            {hampirHabis.map((c, i) => (
              <li key={i} className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
                Bahan titipan <strong>{c.material}</strong> di <strong>{c.vendor}</strong> tinggal <strong>{c.sisa.toLocaleString("id-ID")} {c.unit}</strong>.
              </li>
            ))}
            {belumLunas.map((i) => (
              <li key={i.invoiceNo} className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
                Invoice <strong>{i.invoiceNo}</strong> ({i.vendor}, {rupiah(i.amount)}) belum lunas.
              </li>
            ))}
            {terlambat.length === 0 && hampirHabis.length === 0 && belumLunas.length === 0 && (
              <li className="text-stone-500">Tidak ada yang perlu perhatian hari ini.</li>
            )}
          </ul>

          <h2 className="mt-6 mb-3 text-lg font-bold">Antrean vendor tersibuk</h2>
          {tersibuk && tersibuk.queue.length > 0 ? (
            <ul className="space-y-2 text-sm">
              {tersibuk.queue.map((q, i) => (
                <li key={i} className="flex justify-between gap-2 border-b border-stone-100 pb-2 last:border-0">
                  <span>
                    <Link href={`/po/${q.poId}`} className="font-semibold hover:underline">
                      {q.poId}
                    </Link>{" "}
                    — {q.product} ({q.process})
                  </span>
                  <span className="shrink-0 text-stone-500">{q.daysRunning ?? 0} hari</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">Tidak ada antrean di vendor tersibuk.</p>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <h2 className="mb-2 text-lg font-bold">Stok bahan (rata-rata tertimbang)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
                <th className="py-2 pr-2">Bahan</th>
                <th className="py-2 pr-2">Stok</th>
                <th className="py-2 pr-2">Rata-rata / satuan</th>
                <th className="py-2">Nilai stok</th>
              </tr>
            </thead>
            <tbody>
              {bahan.materials.map((m) => (
                <tr key={m.sku} className="border-b border-stone-100 last:border-0">
                  <td className="py-2 pr-2 font-semibold">
                    {m.name} <span className="font-normal text-stone-500">({m.sku})</span>
                  </td>
                  <td className="py-2 pr-2">
                    {m.qtyOnHand.toLocaleString("id-ID")} {m.unit}
                  </td>
                  <td className="py-2 pr-2">{rupiah(m.avgCost)}</td>
                  <td className="py-2">{rupiah(m.totalValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Link href="/bahan" className="mt-3 inline-block text-sm font-semibold text-stone-900 underline">
          Buka Bahan &amp; Titipan →
        </Link>
      </Card>
    </div>
  );
}
