import Link from "next/link";
import { loadProcesses, loadVendors } from "@/lib/data";
import { addProcess } from "@/app/actions";
import { Card, PageTitle, btnGhost, btnPrimary, inputCls, labelCls } from "@/components/ui";
import { hasDb } from "@/db";

export default async function ProsesMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; proses?: string }>;
}) {
  const sp = await searchParams;
  const [processes, vendors] = await Promise.all([loadProcesses(), loadVendors()]);
  const q = (sp.q ?? "").trim().toLowerCase();
  const prosesId = Number(sp.proses ?? 0);

  const filtered = processes.filter((p) => !q || p.name.toLowerCase().includes(q));
  const selected = processes.find((p) => p.id === prosesId);
  const vendorsForSelected = selected ? vendors.filter((v) => v.processes.some((x) => x.name === selected.name)) : [];

  return (
    <div>
      <PageTitle
        title="Jenis proses"
        sub="Data Master › Jenis proses. Daftar proses produksi beserta jumlah vendor untuk tiap proses. Klik satu proses untuk melihat vendornya."
      />

      <Card className="mb-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <label className={labelCls}>Cari nama proses</label>
            <input name="q" defaultValue={sp.q ?? ""} className={inputCls} placeholder="mis. Laminating" />
          </div>
          <button type="submit" className={btnPrimary}>
            Cari
          </button>
          <Link href="/master/proses" className={btnGhost}>
            Reset
          </Link>
        </form>
        <p className="mt-3 text-sm text-slate-500">
          Menampilkan {filtered.length} dari {processes.length} jenis proses.
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <ul className="space-y-1 text-sm">
            {filtered.length === 0 && <li className="text-slate-500">Tidak ada proses yang cocok.</li>}
            {filtered.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                <Link
                  href={`/master/proses?proses=${p.id}`}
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
          <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <summary className="cursor-pointer text-sm font-semibold">+ Tambah jenis proses</summary>
            <form action={async (fd) => { "use server"; await addProcess(fd); }} className="mt-3 grid gap-3">
              <div>
                <label className={labelCls}>Nama proses *</label>
                <input name="name" required className={inputCls} placeholder="mis. Emboss" />
              </div>
              <button type="submit" className={btnPrimary} disabled={!hasDb}>
                Simpan proses
              </button>
            </form>
          </details>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-bold">
            {selected ? `Vendor untuk: ${selected.name}` : "Vendor per proses"}
          </h2>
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
        </Card>
      </div>
    </div>
  );
}
