import Link from "next/link";
import { loadVendors } from "@/lib/data";
import { Card, CardBody, CardHeader, Field, inputCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { HelpButton } from "@/components/HelpButton";
import { formatDate, rupiah } from "@/lib/format";
import { PROCESS_GROUPS, processGroupLabel, processGroupOf, processLabelWithGroup } from "@/lib/pipeline";

/**
 * Vendor History (Amir 2026-12-24, disamakan pratinjau 2026-12-25):
 * laporan pekerjaan vendor kapan saja, per vendor. Filter CARI /
 * WAKTU (Semua waktu + bulan dari data) / VENDOR di dalam kartu,
 * klik baris vendor (atau Lihat Rincian) untuk rincian riwayatnya di
 * kartu kedua. Nama vendor tetap tautan ke detail vendor. Nilai
 * invoice dari catatan Invoice Vendor yang sama dengan Register.
 */

type Row = {
  vendorId: number;
  vendor: string;
  poId: string;
  kledoNo: string;
  product: string;
  process: string;
  kelompok: string;
  dateIn: string;
  dateOut: string;
  days: number | null;
  qty: number;
  unit: string;
  invoiceAmount: number;
};

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";

function bulanLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const nama = new Intl.DateTimeFormat("id-ID", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
  return `${nama} ${y}`;
}

export default async function VendorHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vendor?: string; bulan?: string; rincian?: string }>;
}) {
  const params = await searchParams;
  const vendors = await loadVendors();
  const q = (params.q ?? "").trim().toLowerCase();
  const bulan = /^\d{4}-\d{2}$/.test(params.bulan ?? "") ? params.bulan! : "";

  const allRows: Row[] = vendors.flatMap((v) =>
    v.history.map((h) => ({
      vendorId: v.id,
      vendor: v.name,
      poId: h.poId,
      kledoNo: h.kledoNo,
      product: h.product,
      process: h.process,
      kelompok: h.kelompok,
      dateIn: h.dateIn,
      dateOut: h.dateOut,
      days: h.days,
      qty: h.qty,
      unit: h.unit,
      invoiceAmount: h.invoiceAmount,
    })),
  );
  const vendorOptions = [...new Set(allRows.map((r) => r.vendor))].sort();
  const vendor = vendorOptions.includes(params.vendor ?? "") ? params.vendor! : "";
  // Pilihan WAKTU: Semua waktu + bulan-bulan yang ada di data (terbaru dulu).
  const bulanOptions = [...new Set(allRows.map((r) => r.dateOut.slice(0, 7)).filter((x) => /^\d{4}-\d{2}$/.test(x)))]
    .sort()
    .reverse();

  // Pratinjau: saringan waktu menentukan hitungan + isi rincian;
  // cari/vendor menyaring daftar vendor yang tampil.
  const rowsWaktu = allRows.filter((r) => !bulan || r.dateOut.startsWith(bulan));
  const perVendor = new Map<string, { id: number; rows: Row[] }>();
  for (const r of rowsWaktu) {
    const cur = perVendor.get(r.vendor) ?? { id: r.vendorId, rows: [] };
    cur.rows.push(r);
    perVendor.set(r.vendor, cur);
  }
  const ringkas = [...perVendor.entries()].filter(
    ([name]) => (!vendor || name === vendor) && (!q || name.toLowerCase().includes(q)),
  );

  const terpilih = params.rincian && ringkas.some(([name]) => name === params.rincian) ? params.rincian : "";
  const rincianRows = terpilih
    ? rowsWaktu
        .filter((r) => r.vendor === terpilih)
        .sort((a, b) => b.dateOut.localeCompare(a.dateOut) || a.poId.localeCompare(b.poId))
    : [];

  const rincianHref = (name: string) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (bulan) sp.set("bulan", bulan);
    if (vendor) sp.set("vendor", vendor);
    if (name !== terpilih) sp.set("rincian", name);
    const qs = sp.toString();
    return qs ? `/vendor/history?${qs}` : "/vendor/history";
  };

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Vendor — History</h1>
            <HelpButton title="Vendor — History">
              <p>
                Laporan pekerjaan vendor kapan saja, per vendor. Klik baris vendor untuk melihat rincian riwayat
                pekerjaannya.
              </p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
            Laporan pekerjaan vendor kapan saja, per vendor.
          </p>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader color="blue" title="Riwayat Pekerjaan per Vendor" />
        <CardBody>
          <form method="get" className="mb-2 flex flex-nowrap items-end gap-2 overflow-x-auto lg:flex-wrap [&>*]:shrink-0">
            <Field label="Cari">
              <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari vendor…" className={inputCls} />
            </Field>
            <Field label="Waktu">
              <AutoSelect name="bulan" defaultValue={bulan} className={inputCls}>
                <option value="">Semua waktu</option>
                {bulanOptions.map((x) => (
                  <option key={x} value={x}>{bulanLabel(x)}</option>
                ))}
              </AutoSelect>
            </Field>
            <Field label="Vendor">
              <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
                <option value="">Semua vendor</option>
                {vendorOptions.map((x) => <option key={x} value={x}>{x}</option>)}
              </AutoSelect>
            </Field>
            <span className="self-center text-xs font-semibold whitespace-nowrap text-slate-500">
              {ringkas.length} vendor • {rowsWaktu.length} pekerjaan selesai
            </span>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                  <th className={th}>Vendor</th>
                  <th className={th}>Pekerjaan Selesai</th>
                  <th className={th}>Total PO</th>
                  <th className={th}>Total Pcs</th>
                  <th className={th}>Nilai Invoice Tercatat</th>
                  <th className={th}>Rincian</th>
                </tr>
              </thead>
              <tbody>
                {ringkas.map(([name, v]) => {
                  const nilai = v.rows.reduce((s, r) => s + r.invoiceAmount, 0);
                  const pcs = v.rows.reduce((s, r) => s + r.qty, 0);
                  const poCount = new Set(v.rows.map((r) => r.poId)).size;
                  const sel = name === terpilih;
                  return (
                    <tr
                      key={name}
                      className={`relative border-b border-slate-100 ${sel ? "bg-[#dbeafe]" : "hover:bg-[#eff6ff]"}`}
                    >
                      <td className={td}>
                        Vendor{" "}
                        <Link
                          href={`/vendor/${v.id}`}
                          className="relative z-10 font-bold text-slate-900 hover:underline"
                        >
                          {name}
                        </Link>
                        <span className="block text-xs font-normal text-slate-500">
                          {PROCESS_GROUPS.map((g) => {
                            const n = v.rows.filter((r) => processGroupOf(r.process, r.kelompok) === g.key).length;
                            return n ? `${g.label} ${n}` : "";
                          }).filter(Boolean).join(" • ")}
                        </span>
                      </td>
                      <td className={`${td} whitespace-nowrap`}><strong>{v.rows.length} pekerjaan</strong></td>
                      <td className={`${td} whitespace-nowrap`}><strong>{poCount} PO</strong></td>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>
                        <strong>{pcs.toLocaleString("id-ID")} pcs</strong>
                      </td>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>
                        {nilai > 0 ? rupiah(nilai) : <span className="text-slate-400">belum tercatat</span>}
                      </td>
                      <td className={td}>
                        <Link
                          href={rincianHref(name)}
                          className="rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#1e40af] px-3 py-1.5 text-[12.5px] font-bold whitespace-nowrap text-white after:absolute after:inset-0 after:content-['']"
                        >
                          Lihat Rincian
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {ringkas.length === 0 && (
            <p className="mt-2 text-xs text-slate-500">Tidak ada riwayat pekerjaan pada filter ini.</p>
          )}
        </CardBody>
      </Card>

      {terpilih && (
        <Card className="mt-4">
          <CardHeader color="blue" title={`Rincian Riwayat — Vendor ${terpilih}`} />
          <CardBody>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                    <th className={th}>PO</th>
                    <th className={th}>Proses</th>
                    <th className={th}>Tanggal Masuk</th>
                    <th className={th}>Tanggal Selesai</th>
                    <th className={th}>Total Pcs</th>
                    <th className={th}>Durasi</th>
                    <th className={th}>Nilai Invoice</th>
                  </tr>
                </thead>
                <tbody>
                  {rincianRows.map((r) => (
                    <tr
                      key={`${r.vendorId}-${r.poId}-${r.process}-${r.dateOut}`}
                      className="border-b border-slate-100 hover:bg-blue-50/60"
                    >
                      <td className={`${td} whitespace-nowrap`}>
                        <Link
                          href={`/po/${encodeURIComponent(r.poId)}`}
                          className="font-bold text-[#1d4ed8] hover:underline"
                        >
                          {r.kledoNo && r.kledoNo !== r.poId ? r.kledoNo : r.poId}
                        </Link>
                      </td>
                      <td className={td}>{processLabelWithGroup(r.process, r.kelompok)}<span className="block text-xs text-slate-500">{processGroupLabel(r.process, r.kelompok)}</span></td>
                      <td className={`${td} whitespace-nowrap`}>{r.dateIn ? formatDate(r.dateIn) : "—"}</td>
                      <td className={`${td} whitespace-nowrap`}>{r.dateOut ? formatDate(r.dateOut) : "—"}</td>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>
                        <strong>{r.qty.toLocaleString("id-ID")} pcs</strong>
                      </td>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>
                        {r.days !== null ? `${r.days + 1} hari` : "—"}
                      </td>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>
                        {r.invoiceAmount > 0 ? (
                          rupiah(r.invoiceAmount)
                        ) : (
                          <span className="text-slate-400">belum tercatat</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
