import Link from "next/link";
import { loadProcesses, loadVendors } from "@/lib/data";
import { addProcess } from "@/app/actions";
import { can, moduleLevel } from "@/lib/rbac";
import { Card, CardBody, CardHeader, Field, PageTitle, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput } from "@/components/AutoFilter";
import { InputPopup } from "@/components/InputPopup";
import { hasDb } from "@/db";

export default async function ProsesMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; proses?: string }>;
}) {
  const sp = await searchParams;
  const [processes, vendors] = await Promise.all([loadProcesses(), loadVendors()]);
  const bolehKelola = can(await moduleLevel("Data Master"), "kelola");
  const q = (sp.q ?? "").trim().toLowerCase();
  const prosesId = Number(sp.proses ?? 0);

  const filtered = processes.filter((p) => !q || p.name.toLowerCase().includes(q));
  const selected = processes.find((p) => p.id === prosesId);
  const vendorsForSelected = selected ? vendors.filter((v) => v.processes.some((x) => x.name === selected.name)) : [];

  return (
    <div>
      <div className={stickyTopCls}>
        <PageTitle
          title="Jenis proses"
          sub="Data Master › Jenis proses. Daftar proses produksi beserta jumlah vendor untuk tiap proses. Klik satu proses untuk melihat vendornya."
          action={
            bolehKelola && hasDb ? (
              <InputPopup
                buttonLabel="+ Tambah Proses"
                title="Tambah jenis proses"
                submitLabel="Simpan proses"
                action={addProcess}
                gridClassName="sm:grid-cols-1"
              >
                <Field label="Nama proses *">
                  <input name="name" required className={inputCls} placeholder="mis. Emboss" />
                </Field>
              </InputPopup>
            ) : undefined
          }
        />

        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={sp.q ?? ""} className={inputCls} placeholder="mis. Laminating" />
          </Field>
          <a href="/master/proses" className={resetBtnCls}>Reset</a>
        </form>
      </div>

      <p className="mt-2 mb-3 text-sm text-slate-500">
        Menampilkan {filtered.length} dari {processes.length} jenis proses.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Daftar jenis proses" />
          <CardBody>
          <ul className="space-y-1 text-sm">
            {filtered.length === 0 && <li className="text-slate-500">Tidak ada proses yang cocok.</li>}
            {filtered.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                <Link
                  // prefetch dimatikan: prefetch hanya mengambil shell
                  // statis (panel masih kosong), klik harus mengambil
                  // isi dinamisnya. Hash melompat ke panel hasil — di HP
                  // panel ada di bawah daftar, tanpa lompat klik terkesan
                  // tidak berfungsi (bug Amir 2026-12-23).
                  prefetch={false}
                  href={`/master/proses?proses=${p.id}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}#vendor-per-proses`}
                  className={`font-semibold ${selected?.id === p.id ? "text-blue-800 underline" : "text-slate-900 hover:text-blue-800"}`}
                >
                  {p.name}
                </Link>
                <span className="text-slate-500">
                  {p.vendorCount} vendor {selected?.id === p.id ? "◀" : ""}
                </span>
              </li>
            ))}
          </ul>
          </CardBody>
        </Card>

        <div id="vendor-per-proses" className="scroll-mt-44">
        <Card>
          <CardHeader title={selected ? `Vendor untuk: ${selected.name}` : "Vendor per proses"} />
          <CardBody>
          {!selected && <p className="text-sm text-slate-500">Klik nama proses di daftar sebelah kiri untuk melihat vendor yang bisa mengerjakannya.</p>}
          {selected && vendorsForSelected.length === 0 && <p className="text-sm text-slate-500">Belum ada vendor untuk proses ini.</p>}
          {selected && (
            <ul className="space-y-2 text-sm">
              {vendorsForSelected.map((v) => {
                const link = v.processes.find((x) => x.name === selected.name);
                return (
                  <li key={v.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                    <span>
                      <strong>{v.name}</strong>
                      {link?.starred ? " ★" : ""}
                    </span>
                    <Link href="/master/vendor" className="text-xs font-semibold text-blue-800 hover:underline">
                      Lihat di Vendor →
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          </CardBody>
        </Card>
        </div>
      </div>
    </div>
  );
}
