import { loadProcesses, loadVendors, type VendorView } from "@/lib/data";
import { addVendor, toggleVendor, updateVendor } from "@/app/actions";
import { can, moduleLevel } from "@/lib/rbac";
import { Card, Field, btnGhost, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { InputPopup } from "@/components/InputPopup";
import { MultiCheckDropdown } from "@/components/MultiCheckDropdown";
import { hasDb } from "@/db";
import { PROCESS_GROUPS, groupedProcessNames, processGroupOf, processLabelWithGroup } from "@/lib/pipeline";

/** Isian form vendor — sama untuk tambah dan ubah (Amir 2026-12-23). */
function VendorFields({
  processes,
  vendor,
}: {
  processes: { id: number; name: string; kelompok: string }[];
  vendor?: VendorView;
}) {
  const selectedIds = vendor
    ? processes
        .filter((p) => vendor.processes.some((vp) => vp.name === p.name))
        .map((p) => String(p.id))
    : [];
  const starredIds = vendor
    ? processes
        .filter((p) => vendor.processes.some((vp) => vp.name === p.name && vp.starred))
        .map((p) => String(p.id))
    : [];
  return (
    <>
      {vendor && <input type="hidden" name="id" value={vendor.id} />}
      <Field label="Nama vendor *">
        <input name="name" required defaultValue={vendor?.name ?? ""} className={inputCls} placeholder="mis. Dasa Baru" />
      </Field>
      <Field label="Alamat">
        <input name="address" defaultValue={vendor?.address ?? ""} className={inputCls} placeholder="mis. Jl. Raya Rungkut No. 10, Surabaya" />
      </Field>
      <Field label="Nama PIC">
        <input name="picName" defaultValue={vendor?.picName ?? ""} className={inputCls} placeholder="mis. Pak Budi" />
      </Field>
      <Field label="No PIC (telepon PIC)">
        <input name="picPhone" type="tel" defaultValue={vendor?.picPhone ?? ""} className={inputCls} placeholder="mis. 0812xxxxxxx" />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Jenis pekerjaan">
          <MultiCheckDropdown
            name="processIds"
            options={processes.map((p) => ({ id: String(p.id), label: processLabelWithGroup(p.name, p.kelompok) }))}
            placeholder="Pilih jenis pekerjaan (boleh lebih dari satu)…"
            defaultSelected={selectedIds}
            starName="starredProcessIds"
            defaultStarred={starredIds}
          />
        </Field>
      </div>
    </>
  );
}

export default async function VendorMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; proses?: string; status?: string; pesan?: string; galat?: string }>;
}) {
  const sp = await searchParams;
  const [vendors, processes] = await Promise.all([loadVendors(), loadProcesses()]);
  const bolehKelola = can(await moduleLevel("Data Master"), "kelola");
  const q = (sp.q ?? "").trim().toLowerCase();
  const prosesId = Number(sp.proses ?? 0);
  const prosesName = processes.find((p) => p.id === prosesId)?.name ?? "";
  const status = sp.status ?? "semua";

  const filtered = vendors.filter((v) => {
    if (
      q &&
      ![v.name, v.address, v.picName, v.picPhone].some((s) => s.toLowerCase().includes(q))
    )
      return false;
    if (prosesId && !v.processes.some((p) => p.name === prosesName)) return false;
    if (status === "aktif" && !v.active) return false;
    if (status === "nonaktif" && v.active) return false;
    return true;
  });

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Vendor</h1>
              <HelpButton title="Vendor">
                <p>
                  Data Master › Vendor. Daftar semua vendor beserta alamat, PIC, jenis pekerjaan berkelompok tahap
                  (Cetak, Finishing Cetak, Pond, Perakitan, Lainnya), dan status aktifnya.
                </p>
                <p>
                  Vendor yang dinonaktifkan tidak hilang dari histori PO lama — hanya tidak muncul sebagai pilihan di
                  form tahap baru.
                </p>
              </HelpButton>
            </div>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Daftar semua vendor beserta alamat, PIC, dan status aktifnya.
            </p>
          </div>
          {
            bolehKelola && hasDb ? (
              <InputPopup
                buttonLabel="+ Tambah Vendor"
                title="Tambah vendor baru"
                sub="Jenis pekerjaan boleh dipilih lebih dari satu; klik ★ untuk menandai unggulan pada proses itu."
                submitLabel="Simpan vendor"
                action={addVendor}
              >
                <VendorFields processes={processes} />
              </InputPopup>
            ) : undefined}
        </div>

        {sp.pesan && (
          <p className="mb-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">{sp.pesan}</p>
        )}
        {sp.galat && (
          <p className="mb-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900">{sp.galat}</p>
        )}
        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={sp.q ?? ""} className={inputCls} placeholder="mis. Dasa, alamat, PIC" />
          </Field>
          <Field label="Proses">
            <AutoSelect name="proses" defaultValue={sp.proses ?? ""} className={inputCls}>
              <option value="">Semua proses</option>
              {PROCESS_GROUPS.map((g) => {
                const items = processes.filter((p) => processGroupOf(p.name, p.kelompok) === g.key);
                return items.length ? (
                  <optgroup key={g.key} label={g.label}>
                    {items.map((p) => (
                      <option key={p.id} value={p.id}>
                        {processLabelWithGroup(p.name, p.kelompok)}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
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
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">Nama Vendor</th>
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">Alamat</th>
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">Nama PIC</th>
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">No PIC</th>
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">Jenis Pekerjaan</th>
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">Status</th>
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => (
                <tr key={v.id} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className="px-3 py-2 font-semibold whitespace-nowrap text-slate-900">
                    {v.name}
                    {v.processes.some((p) => p.starred) ? " ★" : ""}
                  </td>
                  <td className="min-w-[160px] px-3 py-2 text-slate-700">{v.address || "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-700">{v.picName || "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-700">{v.picPhone || "—"}</td>
                  <td className="min-w-[180px] px-3 py-2 text-slate-700">
                    {groupedProcessNames(v.processes) || "—"}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {v.active ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">Aktif</span>
                    ) : (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-600">Nonaktif</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="flex items-center gap-1.5">
                      {bolehKelola && hasDb && (
                        <InputPopup
                          buttonLabel="Ubah"
                          variant="small"
                          title={`Ubah vendor — ${v.name}`}
                          sub="Centang jenis pekerjaannya, klik ★ untuk unggulan; yang dilepas centangnya terhapus."
                          submitLabel="Simpan perubahan"
                          action={updateVendor}
                        >
                          <VendorFields processes={processes} vendor={v} />
                        </InputPopup>
                      )}
                      <form action={async (fd) => { "use server"; const { redirect } = await import("next/navigation"); const r = await toggleVendor(fd); redirect(`/master/vendor?${r.ok ? "pesan" : "galat"}=${encodeURIComponent(r.ok ? (r.message ?? "Status vendor tersimpan.") : (r.error ?? "Gagal mengubah status vendor."))}`); }}>
                        <input type="hidden" name="id" value={v.id} />
                        <input type="hidden" name="active" value={String(!v.active)} />
                        <button type="submit" className={btnGhost + " !px-3 !py-1 text-xs"} disabled={!hasDb}>
                          {v.active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      </form>
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada vendor yang cocok dengan filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
          Menampilkan {filtered.length} dari {vendors.length} vendor
        </p>
      </Card>
    </div>
  );
}
