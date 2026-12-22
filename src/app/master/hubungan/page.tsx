import { loadProcesses, loadVendors } from "@/lib/data";
import { linkVendorProcess } from "@/app/actions";
import { Card, CardBody, CardHeader, Field, PageTitle, btnPrimary, inputCls, labelCls, resetBtnCls } from "@/components/ui";
import { AutoSelect } from "@/components/AutoFilter";
import { MasterSearch } from "@/components/MasterSearch";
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

  const unggulanQs = new URLSearchParams();
  if (sp.vendor) unggulanQs.set("vendor", sp.vendor);
  if (sp.proses) unggulanQs.set("proses", sp.proses);
  if (!onlyStarred) unggulanQs.set("unggulan", "1");
  const unggulanHref = unggulanQs.toString() ? `/master/hubungan?${unggulanQs.toString()}` : "/master/hubungan";

  return (
    <div>
      <PageTitle
        title="Hubungan vendor ↔ proses"
        sub="Data Master › Hubungan. Satu vendor bisa mengerjakan beberapa proses. Centang bintang 5 untuk vendor unggulan pada proses itu."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Hubungkan vendor ke proses" />
          <CardBody>
            <form action={async (fd) => { "use server"; await linkVendorProcess(fd); }} className="grid gap-3">
              <div>
                <label className={labelCls}>Vendor</label>
                <MasterSearch
                  name="vendorId"
                  options={vendors.map((v) => ({ id: String(v.id), label: v.name }))}
                  placeholder="Ketik nama vendor…"
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Proses</label>
                <MasterSearch
                  name="processId"
                  options={processes.map((p) => ({ id: String(p.id), label: p.name }))}
                  placeholder="Ketik nama proses…"
                  required
                />
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name="starred" value="true" className="h-4 w-4" /> Bintang 5 (vendor unggulan untuk proses ini)
              </label>
              <button type="submit" className={btnPrimary} disabled={!hasDb}>
                Simpan hubungan
              </button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`Daftar hubungan (${filtered.length} dari ${all.length})`} />
          <CardBody>
            <form method="get" className="mb-3 flex flex-wrap items-end gap-2">
              <Field label="Vendor">
                <AutoSelect name="vendor" defaultValue={sp.vendor ?? ""} className={inputCls}>
                  <option value="">Semua vendor</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </AutoSelect>
              </Field>
              <Field label="Proses">
                <AutoSelect name="proses" defaultValue={sp.proses ?? ""} className={inputCls}>
                  <option value="">Semua proses</option>
                  {processes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </AutoSelect>
              </Field>
              <a
                href={unggulanHref}
                aria-pressed={onlyStarred}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${
                  onlyStarred ? "bg-blue-800 text-white ring-blue-800" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                Unggulan ★
              </a>
              <a href="/master/hubungan" className={resetBtnCls}>Reset</a>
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
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
