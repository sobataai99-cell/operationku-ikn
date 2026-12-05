import Link from "next/link";
import { loadProcesses, loadVendors } from "@/lib/data";
import { linkVendorProcess } from "@/app/actions";
import { Card, PageTitle, btnGhost, btnPrimary, inputCls, labelCls } from "@/components/ui";
import { hasDb } from "@/db";

export default async function HubunganMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ vendor?: string; proses?: string; unggulan?: string }>;
}) {
  const sp = await searchParams;
  const [vendors, processes] = await Promise.all([loadVendors(), loadProcesses()]);
  const vendorId = Number(sp.vendor ?? 0);
  const prosesId = Number(sp.proses ?? 0);
  const prosesName = processes.find((p) => p.id === prosesId)?.name ?? "";
  const onlyStarred = sp.unggulan === "1";

  const all = vendors.flatMap((v) =>
    v.processes.map((p) => ({ vendorId: v.id, vendor: v.name, process: p.name, starred: p.starred })),
  );
  const filtered = all.filter((r) => {
    if (vendorId && r.vendorId !== vendorId) return false;
    if (prosesId && r.process !== prosesName) return false;
    if (onlyStarred && !r.starred) return false;
    return true;
  });

  return (
    <div>
      <PageTitle
        title="Hubungan vendor ↔ proses"
        sub="Data Master › Hubungan. Satu vendor bisa mengerjakan beberapa proses. Centang bintang 5 untuk vendor unggulan pada proses itu."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-bold">Hubungkan vendor ke proses</h2>
          <form action={async (fd) => { "use server"; await linkVendorProcess(fd); }} className="grid gap-3">
            <div>
              <label className={labelCls}>Vendor</label>
              <select name="vendorId" className={inputCls}>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Proses</label>
              <select name="processId" className={inputCls}>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="starred" value="true" className="h-4 w-4" /> Bintang 5 (vendor unggulan untuk proses ini)
            </label>
            <button type="submit" className={btnPrimary} disabled={!hasDb}>
              Simpan hubungan
            </button>
          </form>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-bold">Daftar hubungan ({filtered.length} dari {all.length})</h2>
          <form method="get" className="mb-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label className={labelCls}>Vendor</label>
              <select name="vendor" defaultValue={sp.vendor ?? ""} className={inputCls}>
                <option value="">Semua vendor</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Proses</label>
              <select name="proses" defaultValue={sp.proses ?? ""} className={inputCls}>
                <option value="">Semua proses</option>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-2 pb-2 text-sm font-semibold">
                <input type="checkbox" name="unggulan" value="1" defaultChecked={onlyStarred} className="h-4 w-4" /> Unggulan ★
              </label>
            </div>
            <div className="flex gap-2 sm:col-span-3">
              <button type="submit" className={btnPrimary}>
                Terapkan filter
              </button>
              <Link href="/master/hubungan" className={btnGhost}>
                Reset
              </Link>
            </div>
          </form>
          <ul className="max-h-96 space-y-1 overflow-y-auto text-sm">
            {filtered.length === 0 && <li className="text-slate-500">Tidak ada hubungan yang cocok dengan filter.</li>}
            {filtered.map((r, i) => (
              <li key={i} className="flex justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                <span>
                  <strong>{r.vendor}</strong> → {r.process}
                </span>
                {r.starred && <span className="font-bold text-amber-600">★ unggulan</span>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
