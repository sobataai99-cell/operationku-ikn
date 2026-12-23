import Link from "next/link";
import { loadVendors, recommendVendors } from "@/lib/data";
import { Card, CardBody, CardHeader, PageTitle } from "@/components/ui";

export default async function VendorListPage() {
  const vendors = await loadVendors();
  const active = vendors.filter((v) => v.active);
  const inactive = vendors.filter((v) => !v.active);
  const cetakRec = recommendVendors(vendors, "Cetak").slice(0, 3);

  return (
    <div>
      <PageTitle
        title="Vendor"
        sub="Satu vendor cukup satu nama di Data Master, lalu dihubungkan ke semua proses yang bisa ia kerjakan. Vendor tidak punya akses ke aplikasi ini."
      />

      <Card className="mb-4">
        <CardHeader
          title="Saran rekomendasi — proses Cetak"
          sub="Diurutkan dari rata-rata tercepat, lalu antrean paling sedikit. Saran ini hanya membantu memilih; keputusan tetap di koordinator."
        />
        <CardBody>
        <ol className="space-y-1 text-sm">
          {cetakRec.map((v, i) => {
            const avg = v.avgDaysByProcess.find((a) => a.process === "Cetak");
            return (
              <li key={v.id} className="flex justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                <span>
                  {i + 1}. <Link href={`/vendor/${v.id}`} className="font-semibold text-blue-800 hover:underline">{v.name}</Link>
                  {v.processes.find((p) => p.name === "Cetak")?.starred ? " ★" : ""}
                </span>
                <span className="text-slate-500">
                  {avg ? `rata-rata ${avg.avgDays} hari (${avg.count}x)` : "belum ada histori"} • antre {v.queue.length}
                </span>
              </li>
            );
          })}
        </ol>
        </CardBody>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {active.map((v) => (
          <Card key={v.id}>
            <CardBody>
            <Link href={`/vendor/${v.id}`} className="text-base font-bold text-blue-800 hover:underline">
              {v.name}
            </Link>
            <p className="mt-1 text-sm text-slate-600">
              {v.processes.map((p) => p.name + (p.starred ? " ★" : "")).join(" • ")}
            </p>
            {(v.address || v.picName || v.picPhone) && (
              <p className="mt-1 text-xs text-slate-500">
                {[v.address, [v.picName, v.picPhone].filter(Boolean).join(" · ") && `PIC: ${[v.picName, v.picPhone].filter(Boolean).join(" · ")}`]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            )}
            <p className="mt-2 text-sm text-slate-500">
              Antrean sekarang: <strong className="text-slate-900">{v.queue.length}</strong> • Selesai:{" "}
              <strong className="text-slate-900">{v.history.length}</strong>
            </p>
            {v.avgDaysByProcess.length > 0 && (
              <p className="text-sm text-slate-500">
                {v.avgDaysByProcess.map((a) => `${a.process}: ${a.avgDays} hari`).join(" • ")}
              </p>
            )}
            </CardBody>
          </Card>
        ))}
      </div>
      {inactive.length > 0 && (
        <p className="mt-4 text-sm text-slate-500">Nonaktif ({inactive.length}): {inactive.map((v) => v.name).join(", ")} — histori lama tetap tersimpan.</p>
      )}
      <p className="mt-4 text-sm text-slate-500">
        Total {vendors.length} vendor. Tambah, ubah, atau nonaktifkan vendor di{" "}
        <Link href="/master" className="font-semibold underline">
          Data Master
        </Link>
        .
      </p>
    </div>
  );
}
