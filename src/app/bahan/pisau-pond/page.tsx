import Link from "next/link";
import { loadPisauPond, loadPondVendors, pisauConditionLabel, PISAU_CONDITIONS } from "@/lib/pisau-pond";
import { Card, CardHeader, Field, StatCard, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { InputPopup } from "@/components/InputPopup";
import { formatDateTimeWib } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
import { movePisau, savePisau } from "@/app/actions-pisau";
import { PisauFields } from "./PisauFields";

/**
 * BOM dan Stock › Pisau Pond (Amir 2026-12-25): peralatan dalam daftar
 * "Stok Bahan dan Peralatan". Pisau pond milik IKN sendiri berpindah
 * antar vendor pond — di sini posisi terakhirnya dipantau, riwayat
 * perpindahannya tercatat, dan tombol Pindah mencatat perpindahan.
 * Master asetnya (SKU, nama/produk, pelanggan, ukuran, kondisi) satu
 * data yang sama dengan Data Master › Pisau Pond.
 */

const th = "px-3 py-2 font-semibold";
const td = "px-3 py-2";
const conditionText: Record<string, string> = {
  baik: "text-[#16a34a]",
  perlu_servis: "text-[#ea580c]",
  rusak: "text-[#dc2626]",
};

export default async function PisauPondPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; posisi?: string; kondisi?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const [pisau, pondVendors, user] = await Promise.all([loadPisauPond(), loadPondVendors(), getSessionUser()]);
  const bolehUbah =
    !!user && (isFullAccessRole(user.role) || user.role === "Purchasing" || user.role === "Koordinator Vendor");

  const q = (params.q ?? "").trim().toLowerCase();
  const posisi = params.posisi ?? "";
  const kondisi = params.kondisi ?? "";
  const sort = params.sort ?? "sku";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const shown = sortRows(
    pisau.filter((p) => {
      if (q && !`${p.sku} ${p.name} ${p.customer} ${p.size}`.toLowerCase().includes(q)) return false;
      if (posisi === "gudang" && p.vendorId !== null) return false;
      if (posisi && posisi !== "gudang" && p.vendor !== posisi) return false;
      if (kondisi && p.condition !== kondisi) return false;
      return true;
    }),
    sort,
    dir,
    (p, k) =>
      k === "nama"
        ? p.name.toLowerCase()
        : k === "posisi"
          ? p.positionLabel.toLowerCase()
          : k === "sejak"
            ? p.positionSince
            : k === "kondisi"
              ? p.condition
              : p.sku.toLowerCase(),
  );
  const head = (label: string, key: string) => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/bahan/pisau-pond" params={params} />
  );
  const diVendor = pisau.filter((p) => p.vendorId !== null).length;
  const bermasalah = pisau.filter((p) => p.condition !== "baik").length;

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Pisau Pond</h1>
            <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
              Peralatan dalam daftar <strong>Stok Bahan dan Peralatan</strong> — pisau pond milik IKN sendiri yang
              berpindah-pindah antar vendor pond. Di sini posisi terakhirnya dipantau dan tiap perpindahan tercatat;
              master asetnya sama dengan Data Master › Pisau Pond. Di antrean Pond, pisau yang dipakai PO bisa
              dipilih — posisinya berubah otomatis ke vendor pond itu.
            </p>
          </div>
          <div className="ml-auto flex shrink-0 flex-wrap gap-2">
            {bolehUbah && (
              <InputPopup
                buttonLabel="+ Input Pisau"
                title="Input Pisau Pond"
                sub="SKU unik per pisau. Posisi awal Gudang atau langsung Di Vendor pond."
                submitLabel="Simpan pisau"
                action={savePisau}
              >
                <PisauFields pondVendors={pondVendors} withPosition />
              </InputPopup>
            )}
          </div>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari pisau">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SKU, nama, pelanggan…" className={inputCls} />
          </Field>
          <Field label="Posisi terakhir">
            <AutoSelect name="posisi" defaultValue={posisi} className={inputCls}>
              <option value="">Semua posisi</option>
              <option value="gudang">Gudang</option>
              {pondVendors.map((v) => (
                <option key={v.id} value={v.name}>Di Vendor {v.name}</option>
              ))}
            </AutoSelect>
          </Field>
          <Field label="Kondisi">
            <AutoSelect name="kondisi" defaultValue={kondisi} className={inputCls}>
              <option value="">Semua kondisi</option>
              {PISAU_CONDITIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </AutoSelect>
          </Field>
          <a href="/bahan/pisau-pond" className={resetBtnCls}>Reset</a>
          <span className="self-center text-xs font-semibold text-blue-800">{shown.length} pisau</span>
        </form>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total pisau pond" value={`${pisau.length}`} sub="aset milik IKN, ber-SKU" tone="blue" />
        <StatCard label="Di Gudang" value={`${pisau.length - diVendor}`} sub="siap dikirim ke vendor pond" tone="green" />
        <StatCard label="Di Vendor pond" value={`${diVendor}`} sub="posisi terakhir terpantau" tone="orange" />
        <StatCard label="Perlu servis / rusak" value={`${bermasalah}`} sub="jangan dipakai sebelum beres" tone="red" />
      </div>

      <Card className="mt-4">
        <CardHeader
          color="blue"
          title="Stok Bahan dan Peralatan — Pisau Pond"
          sub="Posisi terakhir tiap pisau, sejak kapan, dan sedang dipakai PO apa. Klik Riwayat untuk melihat perpindahannya."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                {head("SKU", "sku")}
                {head("Nama pisau / produk", "nama")}
                <th className={th}>Pelanggan / ukuran</th>
                {head("Kondisi", "kondisi")}
                {head("Posisi terakhir", "posisi")}
                {head("Sejak", "sejak")}
                <th className={th}>Sedang dipakai</th>
                <th className={th}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className={`${td} whitespace-nowrap`}>
                    <strong className="text-blue-800">{p.sku}</strong>
                    {p.isExample && <small className="ml-1 text-slate-500">contoh</small>}
                  </td>
                  <td className={`${td} font-semibold text-slate-900`}>
                    {p.name}
                    {p.note && <span className="block text-xs font-normal text-slate-500">{p.note}</span>}
                  </td>
                  <td className={td}>
                    {p.customer || "—"}
                    <span className="block text-xs text-slate-500">{p.size || "—"}</span>
                  </td>
                  <td className={td}>
                    <strong className={conditionText[p.condition] ?? "text-slate-700"}>
                      {pisauConditionLabel(p.condition)}
                    </strong>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <strong>{p.positionLabel}</strong>
                  </td>
                  <td className={`${td} whitespace-nowrap text-xs`}>{formatDateTimeWib(p.positionSince)}</td>
                  <td className={td}>
                    {p.currentPo ? (
                      <Link href={`/po/${encodeURIComponent(p.currentPo.id)}`} className="font-semibold text-blue-800 hover:underline">
                        {p.currentPo.label}
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-500">—</span>
                    )}
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap items-start gap-1.5 [&_button]:border-0 [&_button]:bg-gradient-to-br [&_button]:from-[#1d4ed8] [&_button]:to-[#1e40af] [&_button]:font-bold [&_button]:text-white [&_summary]:border-0 [&_summary]:bg-gradient-to-br [&_summary]:from-[#1d4ed8] [&_summary]:to-[#1e40af] [&_summary]:font-bold [&_summary]:text-white">
                      {bolehUbah && (
                        <>
                          <InputPopup
                            buttonLabel="Pindah"
                            title={`Pindah pisau ${p.sku}`}
                            sub={`Posisi sekarang ${p.positionLabel}. Perpindahan tercatat di riwayat.`}
                            submitLabel="Catat pindah"
                            action={movePisau}
                            variant="small"
                            gridClassName="sm:grid-cols-1"
                          >
                            <input type="hidden" name="id" value={p.id} />
                            <Field label="Pindah ke *">
                              <select name="vendorId" className={inputCls} defaultValue={p.vendorId ? "" : undefined}>
                                <option value="">Gudang</option>
                                {pondVendors.map((v) => (
                                  <option key={v.id} value={v.id}>Di Vendor {v.name}</option>
                                ))}
                              </select>
                            </Field>
                            <Field label="Catatan">
                              <input name="note" className={inputCls} placeholder="mis. dikirim untuk PO berikutnya" />
                            </Field>
                          </InputPopup>
                          <InputPopup
                            buttonLabel="Ubah"
                            title={`Ubah pisau ${p.sku}`}
                            sub="Master yang sama dengan Data Master › Pisau Pond."
                            submitLabel="Simpan pisau"
                            action={savePisau}
                            variant="small"
                          >
                            <PisauFields pisau={p} pondVendors={pondVendors} withPosition />
                          </InputPopup>
                        </>
                      )}
                      <details className="text-xs">
                        <summary className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50">
                          Riwayat ({p.moves.length})
                        </summary>
                        <ul className="mt-1.5 w-72 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
                          {p.moves.map((m) => (
                            <li key={m.id} className="border-b border-slate-200 pb-1.5 last:border-0 last:pb-0">
                              <strong>{m.fromLabel} → {m.toLabel}</strong>
                              <span className="block text-slate-600">
                                {formatDateTimeWib(m.createdAt)} • {m.actorName} ({m.actorRole})
                              </span>
                              {(m.poLabel || m.note) && (
                                <span className="block text-slate-600">
                                  {[m.poLabel ? `PO ${m.poLabel}` : "", m.note].filter(Boolean).join(" • ")}
                                </span>
                              )}
                            </li>
                          ))}
                          {p.moves.length === 0 && <li className="text-slate-500">Belum ada riwayat perpindahan.</li>}
                        </ul>
                      </details>
                    </div>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-sm text-slate-500">
                    {pisau.length === 0
                      ? "Belum ada pisau pond terdaftar — daftarkan lewat tombol Input Pisau (SKU unik per pisau)."
                      : "Tidak ada pisau yang cocok dengan saringan."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
