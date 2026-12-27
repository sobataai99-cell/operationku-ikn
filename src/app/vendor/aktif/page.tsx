import Link from "next/link";
import { loadVendors } from "@/lib/data";
import { Card, CardBody, CardHeader, Field, inputCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { HelpButton } from "@/components/HelpButton";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { formatDate } from "@/lib/format";
import { PROCESS_GROUPS, processGroupOf, processLabelWithGroup } from "@/lib/pipeline";

/**
 * Vendor Aktif (Amir 2026-12-24, disamakan pratinjau 2026-12-25):
 * pekerjaan vendor yang sedang berjalan — berapa PO dan berapa pcs —
 * tampil By Vendor / By Pekerjaan dalam satu kartu kepala oranye,
 * filter di dalam kartu. Statistik menghitung semua pekerjaan
 * berjalan tanpa filter. Diturunkan dari tahapan vendor PO yang sama
 * dengan antrean Cetak/Finishing/Pond/Perakitan, bukan tabel dobel.
 * Pekerjaan berkelompok tahap: label Perakitan — Lem Box dsb.
 */

type Row = {
  vendorId: number;
  vendor: string;
  poId: string;
  kledoNo: string;
  product: string;
  process: string;
  kelompok: string;
  status: string;
  dateIn: string;
  daysRunning: number | null;
  qty: number;
  unit: string;
};

/** Status gaya pratinjau: dikirim = menunggu diterima vendor. */
const statusLabel: Record<string, string> = {
  dikirim: "Menunggu diterima vendor",
  diterima: "Sedang dikerjakan",
  dikerjakan: "Sedang dikerjakan",
};

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";

export default async function VendorAktifPage({
  searchParams,
}: {
  searchParams: Promise<{ tampil?: string; q?: string; proses?: string; vendor?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const vendors = await loadVendors();
  const tampil = params.tampil === "pekerjaan" ? "pekerjaan" : "vendor";
  const q = (params.q ?? "").trim().toLowerCase();
  const sort = params.sort ?? "vendor";
  const dir = params.dir === "desc" ? "desc" : "asc";

  const allRows: Row[] = vendors.flatMap((v) =>
    v.queue.map((x) => ({ vendorId: v.id, vendor: v.name, ...x })),
  );
  const prosesOptions = [...new Map(allRows.map((r) => [r.process, r.kelompok])).entries()]
    .sort((a, b) => PROCESS_GROUPS.findIndex((g) => g.key === processGroupOf(a[0], a[1])) - PROCESS_GROUPS.findIndex((g) => g.key === processGroupOf(b[0], b[1])) || a[0].localeCompare(b[0], "id"))
    .map(([name]) => name);
  const vendorOptions = [...new Set(allRows.map((r) => r.vendor))].sort();
  const proses = prosesOptions.includes(params.proses ?? "") ? params.proses! : "";
  const vendor = vendorOptions.includes(params.vendor ?? "") ? params.vendor! : "";

  const rows = sortRows(
    allRows.filter((r) => {
      if (proses && r.process !== proses) return false;
      if (vendor && r.vendor !== vendor) return false;
      if (q && !(r.vendor + " " + r.poId + " " + r.kledoNo + " " + r.product + " " + r.process).toLowerCase().includes(q)) return false;
      return true;
    }),
    sort,
    dir,
    (r, k) =>
      k === "proses" ? processLabelWithGroup(r.process, r.kelompok).toLowerCase()
      : k === "pcs" ? r.qty
      : r.vendor.toLowerCase(),
  );

  // Statistik: semua pekerjaan berjalan, tanpa filter (pratinjau).
  const stats = [
    { label: "VENDOR AKTIF", value: `${new Set(allRows.map((r) => r.vendor)).size} vendor` },
    { label: "PO DI VENDOR", value: `${new Set(allRows.map((r) => r.poId)).size} PO` },
    { label: "TOTAL PCS DI VENDOR", value: `${allRows.reduce((s, r) => s + r.qty, 0).toLocaleString("id-ID")} pcs` },
    { label: "PEKERJAAN BERJALAN", value: `${allRows.length} pekerjaan` },
  ];

  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = tampil === "vendor" ? r.vendor : processLabelWithGroup(r.process, r.kelompok);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const groupList = [...groups.entries()].sort((a, b) => {
    if (sort === "pcs") {
      const d = a[1].reduce((s, r) => s + r.qty, 0) - b[1].reduce((s, r) => s + r.qty, 0);
      return dir === "desc" ? -d : d;
    }
    const d = a[0].localeCompare(b[0], "id");
    return dir === "desc" && (sort === "vendor" || sort === "proses") ? -d : d;
  });

  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/vendor/aktif" params={params} className={className} />
  );
  const modeHref = (mode: string) => {
    const sp = new URLSearchParams();
    sp.set("tampil", mode);
    if (params.q) sp.set("q", params.q);
    if (proses) sp.set("proses", proses);
    if (vendor) sp.set("vendor", vendor);
    return `/vendor/aktif?${sp.toString()}`;
  };
  const modeCls = (active: boolean) =>
    `rounded-lg px-3.5 py-1.5 text-[12.5px] font-extrabold whitespace-nowrap ${
      active
        ? "bg-gradient-to-br from-[#1d4ed8] to-[#1e40af] text-white"
        : "text-slate-600 hover:text-slate-900"
    }`;

  const rincian = (items: Row[], tampilVendor: boolean) => (
    <div className="text-xs leading-relaxed text-slate-600">
      {items.map((r) => (
        <div key={`${r.vendorId}-${r.poId}-${r.process}`}>
          <Link href={`/po/${encodeURIComponent(r.poId)}`} className="font-bold text-[#1d4ed8] hover:underline">
            {r.kledoNo && r.kledoNo !== r.poId ? r.kledoNo : r.poId}
          </Link>{" "}
          {r.product} —{" "}
          {tampilVendor ? (
            <>
              Vendor <strong className="text-slate-900">{r.vendor}</strong>
            </>
          ) : (
            processLabelWithGroup(r.process, r.kelompok)
          )}{" "}
          • {r.qty.toLocaleString("id-ID")} pcs • {statusLabel[r.status] ?? r.status} • sejak{" "}
          {r.dateIn ? formatDate(r.dateIn) : "—"}
        </div>
      ))}
    </div>
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Vendor — Vendor Aktif</h1>
              <HelpButton title="Vendor — Vendor Aktif">
                <p>
                  Pekerjaan vendor yang sedang berjalan saat ini: berapa PO, berapa pcs. PIC Koordinator Vendor; vendor
                  yang mengerjakan terpantau.
                </p>
              </HelpButton>
            </div>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Pekerjaan vendor yang sedang berjalan saat ini: berapa PO, berapa pcs.
            </p>
          </div>
          <div className="ml-auto inline-flex shrink-0 gap-1 rounded-[10px] bg-slate-200 p-1">
            <Link href={modeHref("vendor")} className={modeCls(tampil === "vendor")}>By Vendor</Link>
            <Link href={modeHref("pekerjaan")} className={modeCls(tampil === "pekerjaan")}>By Pekerjaan</Link>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((st) => (
          <div key={st.label} className="rounded-xl border-t-[5px] border-[#f97316] bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] sm:p-5">
            <p className="text-[10.5px] font-extrabold tracking-wide text-slate-500 uppercase">{st.label}</p>
            <p className="mt-0.5 text-[clamp(1rem,5vw,1.625rem)] leading-tight font-extrabold break-words text-[#1e40af]">
              {st.value}
            </p>
          </div>
        ))}
      </div>

      <Card className="mt-4">
        <CardHeader
          color="orange"
          title={tampil === "vendor" ? "Pekerjaan Aktif per Vendor" : "Pekerjaan Aktif per Pekerjaan"}
        />
        <CardBody>
          <form method="get" className="mb-2 flex flex-nowrap items-end gap-2 overflow-x-auto lg:flex-wrap [&>*]:shrink-0">
            <input type="hidden" name="tampil" value={tampil} />
            <Field label="Cari">
              <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari vendor, PO, produk…" className={inputCls} />
            </Field>
            <Field label="Proses">
              <AutoSelect name="proses" defaultValue={proses} className={inputCls}>
                <option value="">Semua proses</option>
                {PROCESS_GROUPS.map((g) => {
                  const items = prosesOptions.filter((x) => processGroupOf(x, allRows.find((r) => r.process === x)?.kelompok) === g.key);
                  return items.length ? (
                    <optgroup key={g.key} label={g.label}>
                      {items.map((x) => <option key={x} value={x}>{processLabelWithGroup(x, allRows.find((r) => r.process === x)?.kelompok)}</option>)}
                    </optgroup>
                  ) : null;
                })}
              </AutoSelect>
            </Field>
            <Field label="Vendor">
              <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
                <option value="">Semua vendor</option>
                {vendorOptions.map((x) => <option key={x} value={x}>{x}</option>)}
              </AutoSelect>
            </Field>
            <span className="self-center text-xs font-semibold whitespace-nowrap text-slate-500">
              {rows.length} dari {allRows.length} pekerjaan
            </span>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                  {tampil === "vendor" ? (
                    <>
                      {head("Vendor", "vendor")}
                      <th className={th}>PO Aktif</th>
                      {head("Total Pcs", "pcs")}
                      <th className={th}>Rincian PO + Proses</th>
                    </>
                  ) : (
                    <>
                      {head("Pekerjaan", "proses")}
                      <th className={th}>Vendor</th>
                      <th className={th}>PO Aktif</th>
                      {head("Total Pcs", "pcs")}
                      <th className={th}>Rincian PO</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {groupList.map(([key, items]) => {
                  const pcs = items.reduce((s, r) => s + r.qty, 0);
                  const poCount = new Set(items.map((r) => r.poId)).size;
                  return (
                    <tr key={key} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                      {tampil === "vendor" ? (
                        <td className={td}>
                          Vendor{" "}
                          <Link href={`/vendor/${items[0].vendorId}`} className="font-bold text-slate-900 hover:underline">
                            {key}
                          </Link>
                        </td>
                      ) : (
                        <>
                          <td className={td}><strong>{key}</strong></td>
                          <td className={td}>
                            {[...new Map(items.map((r) => [r.vendor, r.vendorId])).entries()].map(([name, id], i) => (
                              <span key={name}>
                                {i > 0 && ", "}
                                Vendor{" "}
                                <Link href={`/vendor/${id}`} className="font-bold text-slate-900 hover:underline">
                                  {name}
                                </Link>
                              </span>
                            ))}
                          </td>
                        </>
                      )}
                      <td className={`${td} whitespace-nowrap`}><strong>{poCount} PO</strong></td>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>
                        <strong>{pcs.toLocaleString("id-ID")} pcs</strong>
                      </td>
                      <td className={td}>{rincian(items, tampil === "pekerjaan")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {groupList.length === 0 && (
            <p className="mt-2 text-xs text-slate-500">Tidak ada pekerjaan aktif yang cocok dengan filter.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
