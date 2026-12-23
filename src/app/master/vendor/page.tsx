import { loadProcesses, loadVendors } from "@/lib/data";
import { addVendor, toggleVendor } from "@/app/actions";
import { can, moduleLevel } from "@/lib/rbac";
import { Card, CardBody, CardHeader, Field, PageTitle, btnGhost, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { InputPopup } from "@/components/InputPopup";
import { MultiCheckDropdown } from "@/components/MultiCheckDropdown";
import { hasDb } from "@/db";

export default async function VendorMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; proses?: string; status?: string }>;
}) {
  const sp = await searchParams;
  const [vendors, processes] = await Promise.all([loadVendors(), loadProcesses()]);
  const bolehKelola = can(await moduleLevel("Data Master"), "kelola");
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
      <div className={stickyTopCls}>
        <PageTitle
          title="Vendor"
          sub="Data Master › Vendor. Daftar semua vendor beserta proses yang bisa dikerjakan dan status aktifnya."
          action={
            bolehKelola && hasDb ? (
              <InputPopup
                buttonLabel="+ Tambah Vendor"
                title="Tambah vendor baru"
                sub="Jenis pekerjaan boleh dipilih lebih dari satu — langsung jadi hubungan vendor–proses."
                submitLabel="Simpan vendor"
                action={addVendor}
              >
                <Field label="Nama vendor *">
                  <input name="name" required className={inputCls} placeholder="mis. Dasa Baru" />
                </Field>
                <Field label="Alamat">
                  <input name="address" className={inputCls} placeholder="mis. Jl. Raya Rungkut No. 10, Surabaya" />
                </Field>
                <Field label="Nama PIC">
                  <input name="picName" className={inputCls} placeholder="mis. Pak Budi" />
                </Field>
                <Field label="No PIC (telepon PIC)">
                  <input name="picPhone" type="tel" className={inputCls} placeholder="mis. 0812xxxxxxx" />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Jenis pekerjaan">
                    <MultiCheckDropdown
                      name="processIds"
                      options={processes.map((p) => ({ id: String(p.id), label: p.name }))}
                      placeholder="Pilih jenis pekerjaan (boleh lebih dari satu)…"
                    />
                  </Field>
                </div>
              </InputPopup>
            ) : undefined
          }
        />

        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={sp.q ?? ""} className={inputCls} placeholder="mis. Dasa" />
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
          <Field label="Status">
            <AutoSelect name="status" defaultValue={status} className={inputCls}>
              <option value="semua">Semua</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </AutoSelect>
          </Field>
          <a href="/master/vendor" className={resetBtnCls}>Reset</a>
        </form>
      </div>

      <Card className="mt-2">
        <CardHeader title="Daftar vendor" sub={`Menampilkan ${filtered.length} dari ${vendors.length} vendor`} />
        <CardBody>
        <ul className="space-y-2 text-sm">
          {filtered.length === 0 && <li className="text-slate-500">Tidak ada vendor yang cocok dengan filter.</li>}
          {filtered.map((v) => {
            const pic = [v.picName, v.picPhone].filter(Boolean).join(" · ");
            return (
            <li key={v.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
              <span>
                <strong>{v.name}</strong>
                {v.processes.some((p) => p.starred) ? " ★" : ""}
                {!v.active && <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-600">Nonaktif</span>}
                <br />
                <span className="text-slate-500">{v.processes.map((p) => p.name).join(", ") || "Belum ada proses"}</span>
                {(v.address || pic) && (
                  <>
                    <br />
                    <span className="text-xs text-slate-500">
                      {[v.address, pic && `PIC: ${pic}`].filter(Boolean).join(" • ")}
                    </span>
                  </>
                )}
              </span>
              <form action={async (fd) => { "use server"; await toggleVendor(fd); }}>
                <input type="hidden" name="id" value={v.id} />
                <input type="hidden" name="active" value={String(!v.active)} />
                <button type="submit" className={btnGhost + " !px-3 !py-1 text-xs"} disabled={!hasDb}>
                  {v.active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </form>
            </li>
            );
          })}
        </ul>
        </CardBody>
      </Card>
      <p className="mt-4 text-sm text-slate-500">
        Vendor yang dinonaktifkan tidak hilang dari histori PO lama — hanya tidak muncul sebagai pilihan di form tahap baru.
      </p>
    </div>
  );
}
