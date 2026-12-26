import Link from "next/link";
import { notFound } from "next/navigation";
import { loadVendorById, loadVendors, recommendVendors, STAGE_LABEL } from "@/lib/data";
import { Card, CardBody, CardHeader, PageTitle } from "@/components/ui";
import { formatDateTimeWib, rupiah } from "@/lib/format";
import { groupedProcessNames, processLabelWithGroup } from "@/lib/pipeline";

export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await loadVendorById(Number(id));
  if (!vendor) notFound();
  const all = await loadVendors();

  // Peringkat vendor ini untuk tiap proses yang ia kerjakan.
  const ranks = vendor.avgDaysByProcess.map((a) => {
    const ranked = recommendVendors(all, a.process);
    const rank = ranked.findIndex((v) => v.id === vendor.id) + 1;
    return { ...a, rank, of: ranked.length };
  });

  return (
    <div>
      <Link href="/vendor/history" className="text-sm font-semibold text-slate-600 hover:underline">
        ← Kembali ke History
      </Link>
      <PageTitle title={vendor.name} sub={groupedProcessNames(vendor.processes) || "Belum ada proses"} />
      <p className="-mt-1 mb-4 text-sm text-slate-600">
        Alamat: {vendor.address || "—"} • Nama PIC: {vendor.picName || "—"} • No PIC: {vendor.picPhone || "—"}
      </p>
      {!vendor.active && <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">Vendor ini nonaktif — tidak dipakai untuk PO baru, histori tetap tersimpan.</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Antrean sekarang (${vendor.queue.length})`} />
          <CardBody>
          {vendor.queue.length === 0 && <p className="text-sm text-slate-500">Tidak ada pekerjaan yang sedang berjalan di vendor ini.</p>}
          <ul className="space-y-2 text-sm">
            {vendor.queue.map((q, i) => (
              <li key={i} className="flex justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                <span>
                  <Link href={`/po/${q.poId}`} className="font-semibold text-blue-800 hover:underline">
                    {q.poId}
                  </Link>{" "}
                  — {q.product} ({processLabelWithGroup(q.process, q.kelompok)}) • {STAGE_LABEL[q.status]}
                  <br />
                  <span className="text-slate-500">Masuk {formatDateTimeWib(q.dateIn)}</span>
                </span>
                <span className="shrink-0 text-slate-500">{q.daysRunning ?? 0} hari</span>
              </li>
            ))}
          </ul>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Rata-rata kemampuan (dari histori nyata)" />
          <CardBody>
          {ranks.length === 0 && <p className="text-sm text-slate-500">Belum ada pekerjaan selesai yang tercatat untuk vendor ini.</p>}
          <ul className="space-y-2 text-sm">
            {ranks.map((r) => (
              <li key={r.process} className="flex justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                <span className="font-semibold">{processLabelWithGroup(r.process)}</span>
                <span>
                  rata-rata <strong>{r.avgDays} hari</strong> ({r.count}x) • peringkat #{r.rank} dari {r.of}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            Semakin banyak PO selesai tercatat, semakin bisa diandalkan angka ini. Inilah database kemampuan vendor: bukan penilaian sekali,
            melainkan catatan nyata dari pekerjaan yang benar-benar pernah lewat.
          </p>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title={`Histori pekerjaan selesai (${vendor.history.length})`} />
        <CardBody>
        {vendor.history.length === 0 && <p className="text-sm text-slate-500">Belum ada histori.</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[15px] font-bold text-black uppercase">
                <th className="py-2 pr-2">PO</th>
                <th className="py-2 pr-2">Produk</th>
                <th className="py-2 pr-2">Proses</th>
                <th className="py-2 pr-2">Masuk</th>
                <th className="py-2 pr-2">Selesai</th>
                <th className="py-2 pr-2">Lama</th>
                <th className="py-2 pr-2">Jadi</th>
                <th className="py-2 pr-2">Reject</th>
                <th className="py-2">Nilai invoice</th>
              </tr>
            </thead>
            <tbody>
              {vendor.history.map((h, i) => (
                <tr key={i} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-2">
                    <Link href={`/po/${h.poId}`} className="font-semibold text-blue-800 hover:underline">
                      {h.poId}
                    </Link>
                  </td>
                  <td className="py-2 pr-2">{h.product}</td>
                  <td className="py-2 pr-2">{processLabelWithGroup(h.process, h.kelompok)}</td>
                  <td className="py-2 pr-2">{formatDateTimeWib(h.dateIn)}</td>
                  <td className="py-2 pr-2">{formatDateTimeWib(h.dateOut)}</td>
                  <td className="py-2 pr-2">{h.days !== null ? `${h.days} hari` : "—"}</td>
                  <td className="py-2 pr-2">{h.qtyDone.toLocaleString("id-ID")}</td>
                  <td className="py-2 pr-2">{h.qtyReject.toLocaleString("id-ID")}</td>
                  <td className="py-2">{h.invoiceAmount > 0 ? rupiah(h.invoiceAmount) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </CardBody>
      </Card>
    </div>
  );
}
