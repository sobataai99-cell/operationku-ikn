import Link from "next/link";
import { loadProcesses, loadVendors } from "@/lib/data";
import { addProcess, updateProcessKelompok } from "@/app/actions";
import { can, moduleLevel } from "@/lib/rbac";
import { Card, CardBody, CardHeader, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { InputPopup } from "@/components/InputPopup";
import { hasDb } from "@/db";
import { PROCESS_GROUPS, processGroupLabel, processGroupOf, processLabelWithGroup } from "@/lib/pipeline";

/**
 * Data Master › Jenis proses berkelompok tahap (Amir 2026-12-26):
 * Cetak → Finishing Cetak (sebelum Pond) → Pond → Perakitan (sesudah
 * Pond, pengeleman/pemasangan box) → Lainnya. Kelompok tersimpan di
 * master (processes.kelompok) dan menentukan antrean kepingannya —
 * mis. Steaching bawaan Finishing Cetak, bisa dipindah ke Perakitan
 * bila pengeleman. Filter Kelompok + Cari langsung jalan.
 */

const GROUP_HEADING: Record<string, string> = {
  cetak: "Cetak",
  finishing: "Finishing Cetak (sebelum Pond)",
  pond: "Pond",
  perakitan: "Perakitan (sesudah Pond — pengeleman/pemasangan box)",
  lainnya: "Lainnya",
};

export default async function ProsesMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; proses?: string; kelompok?: string }>;
}) {
  const sp = await searchParams;
  const [processes, vendors] = await Promise.all([loadProcesses(), loadVendors()]);
  const bolehKelola = can(await moduleLevel("Data Master"), "kelola");
  const q = (sp.q ?? "").trim().toLowerCase();
  const prosesId = Number(sp.proses ?? 0);
  const kelompokFilter = PROCESS_GROUPS.some((g) => g.key === sp.kelompok) ? sp.kelompok! : "";

  const filtered = processes.filter(
    (p) =>
      (!q || p.name.toLowerCase().includes(q)) &&
      (!kelompokFilter || processGroupOf(p.name, p.kelompok) === kelompokFilter),
  );
  const selected = processes.find((p) => p.id === prosesId);
  const vendorsForSelected = selected ? vendors.filter((v) => v.processes.some((x) => x.name === selected.name)) : [];
  const qs = (extra: Record<string, string>) => {
    const params = new URLSearchParams();
    if (sp.q) params.set("q", sp.q);
    if (kelompokFilter) params.set("kelompok", kelompokFilter);
    for (const [k, v] of Object.entries(extra)) params.set(k, v);
    const s = params.toString();
    return s ? `?${s}` : "";
  };

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Jenis proses</h1>
              <HelpButton title="Jenis proses">
                <p>
                  Data Master › Jenis proses, berkelompok tahap: Cetak → Finishing Cetak (sebelum Pond) → Pond →
                  Perakitan (sesudah Pond, pengeleman/pemasangan box) → Lainnya. Kelompok menentukan antrean
                  kepingannya. Klik satu proses untuk melihat vendornya.
                </p>
                <p>Urutan baku produksi: Cetak → Finishing Cetak → Pond → Perakitan → QC &amp; Packing → Pengiriman.</p>
              </HelpButton>
            </div>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Data Master › Jenis proses, berkelompok tahap.
            </p>
          </div>
          {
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
                <Field label="Kelompok *">
                  <select name="kelompok" className={inputCls} defaultValue="finishing">
                    {PROCESS_GROUPS.map((g) => (
                      <option key={g.key} value={g.key}>
                        {GROUP_HEADING[g.key]}
                      </option>
                    ))}
                  </select>
                </Field>
              </InputPopup>
            ) : undefined}
        </div>

        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={sp.q ?? ""} className={inputCls} placeholder="mis. Laminating" />
          </Field>
          <Field label="Kelompok">
            <AutoSelect name="kelompok" defaultValue={kelompokFilter} className={inputCls}>
              <option value="">Semua kelompok</option>
              {PROCESS_GROUPS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </AutoSelect>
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
          {filtered.length === 0 && <p className="text-sm text-slate-500">Tidak ada proses yang cocok.</p>}
          {PROCESS_GROUPS.map((g) => {
            const items = filtered.filter((p) => processGroupOf(p.name, p.kelompok) === g.key);
            if (items.length === 0) return null;
            return (
              <div key={g.key} className="mb-3 last:mb-0">
                <h3 className="mb-1 text-[13px] font-extrabold tracking-wide text-slate-700 uppercase">
                  {GROUP_HEADING[g.key]}
                </h3>
                <ul className="space-y-1 text-sm">
                  {items.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                      <Link
                        prefetch={false}
                        href={`/master/proses${qs({ proses: String(p.id) })}#vendor-per-proses`}
                        className={`font-semibold ${selected?.id === p.id ? "text-blue-800 underline" : "text-slate-900 hover:text-blue-800"}`}
                      >
                        {p.name}
                      </Link>
                      <span className="text-slate-500">
                        {processGroupLabel(p.name, p.kelompok)} • {p.vendorCount} vendor • lihat vendor →{" "}
                        {selected?.id === p.id ? "◀" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          </CardBody>
        </Card>

        <div id="vendor-per-proses" className="scroll-mt-44">
        <Card>
          <CardHeader
            title={selected ? `Vendor untuk: ${processLabelWithGroup(selected.name, selected.kelompok)}` : "Vendor per proses"}
            action={
              !selected ? (
                <HelpButton title="Vendor per proses">
                  <p>
                    ★ = vendor unggulan untuk proses itu. Proses perakitan hanya muncul di antrean Perakitan sesudah
                    Pond; proses finishing cetak hanya di antrean Finishing sebelum Pond.
                  </p>
                </HelpButton>
              ) : undefined
            }
          />
          <CardBody>
          {!selected && (
            <>
              <p className="text-sm text-slate-500">Klik nama proses di daftar sebelah kiri untuk melihat vendor yang bisa mengerjakannya.</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 uppercase">
                      <th className="px-3 py-2 text-[15px] font-bold text-black">Proses</th>
                      <th className="px-3 py-2 text-[15px] font-bold text-black">Kelompok</th>
                      <th className="px-3 py-2 text-[15px] font-bold text-black">Vendor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {processes.map((p) => {
                      const vs = vendors.filter((v) => v.processes.some((x) => x.name === p.name));
                      return (
                        <tr key={p.id} className="border-b border-slate-100 align-top last:border-b-0">
                          <td className="px-3 py-2 font-semibold whitespace-nowrap text-slate-900">
                            {processLabelWithGroup(p.name, p.kelompok)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-700">{processGroupLabel(p.name, p.kelompok)}</td>
                          <td className="px-3 py-2 text-slate-700">
                            {vs
                              .map((v) => v.name + (v.processes.find((x) => x.name === p.name)?.starred ? " ★" : ""))
                              .join(", ") || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {selected && (
            <>
              <p className="mb-2 text-sm text-slate-600">
                Proses <strong>{processLabelWithGroup(selected.name, selected.kelompok)}</strong> • Kelompok{" "}
                <strong>{processGroupLabel(selected.name, selected.kelompok)}</strong>
                {processGroupOf(selected.name, selected.kelompok) === "perakitan"
                  ? " — kepingannya di antrean Perakitan sesudah Pond."
                  : processGroupOf(selected.name, selected.kelompok) === "finishing" ||
                      processGroupOf(selected.name, selected.kelompok) === "lainnya"
                    ? " — kepingannya di antrean Finishing sebelum Pond."
                    : "."}
              </p>
              {bolehKelola && hasDb && (
                <div className="mb-3">
                  <InputPopup
                    buttonLabel="Ubah kelompok"
                    variant="small"
                    title={`Ubah kelompok — ${selected.name}`}
                    sub="Kelompok menentukan antrean kepingannya, mis. Steaching dipindah ke Perakitan bila pengeleman. Kepingan PO mengikuti kelompok barunya."
                    submitLabel="Simpan kelompok"
                    action={updateProcessKelompok}
                    gridClassName="sm:grid-cols-1"
                  >
                    <input type="hidden" name="id" value={selected.id} />
                    <Field label="Kelompok *">
                      <select
                        name="kelompok"
                        className={inputCls}
                        defaultValue={processGroupOf(selected.name, selected.kelompok)}
                      >
                        {PROCESS_GROUPS.map((g) => (
                          <option key={g.key} value={g.key}>
                            {GROUP_HEADING[g.key]}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </InputPopup>
                </div>
              )}
              {vendorsForSelected.length === 0 && <p className="text-sm text-slate-500">Belum ada vendor untuk proses ini.</p>}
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
            </>
          )}
          </CardBody>
        </Card>
        </div>
      </div>
    </div>
  );
}
