import { loadProcesses, loadVendors } from "@/lib/data";
import { addProcess, addVendor, linkVendorProcess, toggleVendor } from "@/app/actions";
import { Card, PageTitle, btnGhost, btnPrimary, inputCls, labelCls } from "@/components/ui";
import { hasDb } from "@/db";

export default async function MasterPage() {
  const [vendors, processes] = await Promise.all([loadVendors(), loadProcesses()]);

  return (
    <div>
      <PageTitle
        title="Data Master"
        sub="Daftar vendor, jenis proses, dan hubungannya. Semua bisa diedit di sini — vendor yang dinonaktifkan tidak hilang dari histori PO lama."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-bold">Vendor ({vendors.length})</h2>
          <ul className="max-h-96 space-y-2 overflow-y-auto text-sm">
            {vendors.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                <span>
                  <strong>{v.name}</strong>
                  {v.processes.some((p) => p.starred) ? " ★" : ""}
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

        <Card>
          <h2 className="mb-3 text-lg font-bold">Jenis proses ({processes.length})</h2>
          <ul className="space-y-1 text-sm">
            {processes.map((p) => (
              <li key={p.id} className="flex justify-between border-b border-slate-100 pb-1 last:border-0">
                <span className="font-semibold">{p.name}</span>
                <span className="text-slate-500">{p.vendorCount} vendor</span>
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

          <h2 className="mt-6 mb-3 text-lg font-bold">Hubungkan vendor ↔ proses</h2>
          <p className="mb-3 text-sm text-slate-500">
            Satu vendor bisa mengerjakan beberapa proses. Centang bintang 5 untuk vendor unggulan pada proses itu.
          </p>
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
      </div>
      <p className="mt-4 text-sm text-slate-500">
        Ejaan proses “Laminasi Efload” dan “Steaching” ditulis persis seperti daftar awal. Kalau ejaannya mau diperbaiki, perbaikannya cukup
        dilakukan sekali di sini — semua tampilan mengikuti.
      </p>
    </div>
  );
}
