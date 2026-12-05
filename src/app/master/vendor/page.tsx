import Link from "next/link";
import { loadProcesses, loadVendors } from "@/lib/data";
import { addVendor, toggleVendor } from "@/app/actions";
import { Card, PageTitle, btnGhost, btnPrimary, inputCls, labelCls } from "@/components/ui";
import { hasDb } from "@/db";

export default async function VendorMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; proses?: string; status?: string }>;
}) {
  const sp = await searchParams;
  const [vendors, processes] = await Promise.all([loadVendors(), loadProcesses()]);
  const q = (sp.q ?? "").trim().toLowerCase();
  const prosesId = Number(sp.proses ?? 0);
  const prosesName = processes.find((p) => p.id === prosesId)?.name ?? "";
  const status = sp.status ?? "semua";

  const filtered = vendors.filter((v) => {
    if (q && !v.name.toLowerCase().includes(q)) return false;
    if (prosesId && !v.processes.some((p) => p.name === prosesName)) return false;
    if (status === "aktif" && !v.active) return false;
    if (status === "nonaktif" && v.active) return false;
    return true;
  });

  return (
    <div>
      <PageTitle
        title="Vendor"
        sub="Data Master › Vendor. Daftar semua vendor beserta proses yang bisa dikerjakan dan status aktifnya."
      />

      <Card className="mb-4">
        <form method="get" className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className={labelCls}>Cari nama vendor</label>
            <input name="q" defaultValue={sp.q ?? ""} className={inputCls} placeholder="mis. Dasa" />
          </div>
          <div>
            <label className={labelCls}>Proses yang dikerjakan</label>
            <select name="proses" defaultValue={sp.proses ?? ""} className={inputCls}>
              <option value="">Semua proses</option>
              {processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Status</label>
            <select name="status" defaultValue={status} className={inputCls}>
              <option value="semua">Semua</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className={btnPrimary}>
              Terapkan filter
            </button>
            <Link href="/master/vendor" className={btnGhost}>
              Reset
            </Link>
          </div>
        </form>
        <p className="mt-3 text-sm text-slate-500">
          Menampilkan {filtered.length} dari {vendors.length} vendor.
        </p>
      </Card>

      <Card>
        <ul className="space-y-2 text-sm">
          {filtered.length === 0 && <li className="text-slate-500">Tidak ada vendor yang cocok dengan filter.</li>}
          {filtered.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
              <span>
                <strong>{v.name}</strong>
                {v.processes.some((p) => p.starred) ? " ★" : ""}
                {!v.active && <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-600">Nonaktif</span>}
                <br />
                <span className="text-slate-500">{v.processes.map((p) => p.name).join(", ") || "Belum ada proses"}</span>
              </span>
              <form action={async (fd) => { "use server"; await toggleVendor(fd); }}>
                <input type="hidden" name="id" value={v.id} />
                <input type="hidden" name="active" value={String(!v.active)} />
                <button type="submit" className={btnGhost + " !px-3 !py-1 text-xs"} disabled={!hasDb}>
                  {v.active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </form>
            </li>
          ))}
        </ul>
        <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-semibold">+ Tambah vendor baru</summary>
          <form action={async (fd) => { "use server"; await addVendor(fd); }} className="mt-3 grid gap-3">
            <div>
              <label className={labelCls}>Nama vendor *</label>
              <input name="name" required className={inputCls} placeholder="mis. Dasa Baru" />
            </div>
            <div>
              <label className={labelCls}>Kontak / telepon</label>
              <input name="contact" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary} disabled={!hasDb}>
              Simpan vendor
            </button>
          </form>
        </details>
      </Card>
      <p className="mt-4 text-sm text-slate-500">
        Vendor yang dinonaktifkan tidak hilang dari histori PO lama — hanya tidak muncul sebagai pilihan di form tahap baru.
      </p>
    </div>
  );
}
