import Link from "next/link";
import { loadPisauPond, pisauConditionLabel, PISAU_CONDITIONS, type PisauView } from "@/lib/pisau-pond";
import { loadVendors } from "@/lib/data";
import { Card, CardHeader, Field, StatCard, filterBarCls, inputCls, resetBtnCls, stickyHeadCls, stickySummaryCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { InputPopup } from "@/components/InputPopup";
import { formatDateTimeWib } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
import { movePisau, savePisau } from "@/app/actions-pisau";

/**
 * Perlengkapan Cetak (pratinjau 2026-12-26, menggantikan Pisau Pond):
 * perlengkapan cetak milik IKN sendiri — pisau pond, klise, film,
 * plat, lainnya — berpindah-pindah antar vendor. SATU data yang sama
 * dibaca dua halaman: BOM dan Stock › Perlengkapan Cetak (posisi
 * terakhir + riwayat + pindah + kartu ringkasan) dan Data Master ›
 * Perlengkapan Cetak (master aset, aksi Ubah saja). Kolom/filter
 * sama persis: SKU/Jenis/Nama Perlengkapan/Kondisi/Posisi
 * Terakhir/Aksi, filter Cari/Jenis/Kondisi/Posisi.
 */

export const PERLENGKAPAN_JENIS = ["Pisau Pond", "Klise", "Film", "Plat", "Lainnya"] as const;

/** Jenis tersimpan boleh label ("Pisau Pond") atau slug ("pisau_pond"). */
export function jenisLabel(jenis: string): string {
  const norm = (jenis ?? "").trim().toLowerCase().replace(/[_-]+/g, " ");
  return PERLENGKAPAN_JENIS.find((j) => j.toLowerCase() === norm) ?? (jenis?.trim() || "Lainnya");
}

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";
const conditionBadge: Record<string, string> = {
  baik: "bg-emerald-100 text-emerald-800",
  perlu_servis: "bg-amber-100 text-amber-800",
  rusak: "bg-rose-100 text-rose-800",
};

type VendorOption = { id: number; name: string };

/** Isian Input/Ubah perlengkapan yang sama untuk dua halaman. */
export function PerlengkapanFields({
  item,
  vendors,
}: {
  item?: PisauView;
  vendors: VendorOption[];
}) {
  return (
    <>
      {item && <input type="hidden" name="id" value={item.id} />}
      {/* customer/size isian lama: kosong — pelanggan & ukuran ditulis
          langsung di nama perlengkapan (pratinjau). */}
      <input type="hidden" name="customer" value="" />
      <input type="hidden" name="size" value="" />
      {item?.note && <input type="hidden" name="note" value={item.note} />}
      <Field label="SKU *">
        <input name="sku" required defaultValue={item?.sku ?? ""} className={inputCls} placeholder="mis. PP-001 / KL-003 / FL-004 / PL-004" />
      </Field>
      <Field label="Jenis *">
        <select name="jenis" required defaultValue={item ? jenisLabel(item.jenis) : "Pisau Pond"} className={inputCls}>
          {PERLENGKAPAN_JENIS.map((j) => (
            <option key={j} value={j}>
              {j}
            </option>
          ))}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Nama perlengkapan + ukuran/spek *">
          <input
            name="name"
            required
            defaultValue={item?.name ?? ""}
            className={inputCls}
            placeholder="mis. Pisau Pond Box Kopi 250gr 30x40cm — Contoh pelanggan"
          />
          <span className="mt-0.5 block text-xs text-slate-400">
            Ukuran/spek langsung di nama. Kalau khusus pelanggan tertentu, nama pelanggan ditulis di dalam nama
            perlengkapan — tidak ada isian pelanggan/ukuran terpisah.
          </span>
        </Field>
      </div>
      <Field label="Kondisi *">
        <select name="condition" defaultValue={item?.condition ?? "baik"} className={inputCls}>
          {PISAU_CONDITIONS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Posisi terakhir *">
        <select name="vendorId" defaultValue={item?.vendorId ?? ""} className={inputCls}>
          <option value="">Gudang</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              Di Vendor {v.name}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

export type PerlengkapanSearch = {
  q?: string;
  jenis?: string;
  kondisi?: string;
  posisi?: string;
  sort?: string;
  dir?: string;
};

export async function PerlengkapanCetakPage({
  variant,
  params,
}: {
  variant: "stok" | "master";
  params: PerlengkapanSearch;
}) {
  const [items, vendorsAll, user] = await Promise.all([loadPisauPond(), loadVendors(), getSessionUser()]);
  const vendors: VendorOption[] = vendorsAll.filter((v) => v.active).map((v) => ({ id: v.id, name: v.name }));
  const bolehUbah =
    !!user && (isFullAccessRole(user.role) || user.role === "Purchasing" || user.role === "Koordinator Vendor");
  const basePath = variant === "stok" ? "/bahan/perlengkapan-cetak" : "/master/perlengkapan-cetak";

  const q = (params.q ?? "").trim().toLowerCase();
  const jenis = PERLENGKAPAN_JENIS.includes(params.jenis as (typeof PERLENGKAPAN_JENIS)[number]) ? params.jenis! : "";
  const kondisi = PISAU_CONDITIONS.some((c) => c.id === params.kondisi) ? params.kondisi! : "";
  const posisi = params.posisi === "gudang" || params.posisi === "vendor" ? params.posisi : "";
  const sort = params.sort ?? "sku";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const shown = sortRows(
    items.filter((p) => {
      if (q && !`${p.sku} ${jenisLabel(p.jenis)} ${p.name}`.toLowerCase().includes(q)) return false;
      if (jenis && jenisLabel(p.jenis) !== jenis) return false;
      if (kondisi && p.condition !== kondisi) return false;
      if (posisi === "gudang" && p.vendorId !== null) return false;
      if (posisi === "vendor" && p.vendorId === null) return false;
      return true;
    }),
    sort,
    dir,
    (p, k) =>
      k === "jenis"
        ? jenisLabel(p.jenis)
        : k === "nama"
          ? p.name.toLowerCase()
          : k === "kondisi"
            ? p.condition
            : k === "posisi"
              ? p.positionLabel.toLowerCase()
              : p.sku.toLowerCase(),
  );
  const head = (label: string, key: string) => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath={basePath} params={params} />
  );
  const diVendor = items.filter((p) => p.vendorId !== null).length;
  const bermasalah = items.filter((p) => p.condition !== "baik").length;

  const header = (
    <>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {variant === "stok" ? "Perlengkapan Cetak" : "Data Master — Perlengkapan Cetak"}
          </h1>
          <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
            {variant === "stok" ? (
              <>
                Peralatan dalam daftar <strong>Stok Bahan dan Peralatan</strong> — perlengkapan cetak milik IKN
                sendiri: pisau pond, klise, film, plat, dan lainnya, yang berpindah-pindah antar vendor. Posisi
                terakhir dipantau di sini, tiap perpindahan tercatat; master asetnya sama dengan Data Master ›
                Perlengkapan Cetak.
              </>
            ) : (
              <>
                Master aset perlengkapan cetak milik IKN: SKU unik, jenis (Pisau Pond/Klise/Film/Plat/Lainnya),
                nama perlengkapan langsung dengan ukuran/spek (khusus pelanggan ditulis di dalam nama), kondisi.
                Data yang sama dengan BOM dan Stock › Perlengkapan Cetak — posisi terakhir, riwayat, dan pindah
                dipantau di sana.
              </>
            )}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 flex-wrap gap-2">
          {bolehUbah && (
            <InputPopup
              buttonLabel="+ Input Perlengkapan"
              title="Input Perlengkapan Cetak"
              sub="SKU unik per perlengkapan. Posisi awal Gudang atau langsung Di Vendor."
              submitLabel="Simpan perlengkapan"
              action={savePisau}
            >
              <PerlengkapanFields vendors={vendors} />
            </InputPopup>
          )}
        </div>
      </div>
      <form method="get" className={filterBarCls}>
        <Field label="Cari">
          <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SKU, jenis, nama…" className={inputCls} />
        </Field>
        <Field label="Jenis">
          <AutoSelect name="jenis" defaultValue={jenis} className={inputCls}>
            <option value="">Semua jenis</option>
            {PERLENGKAPAN_JENIS.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </AutoSelect>
        </Field>
        <Field label="Kondisi">
          <AutoSelect name="kondisi" defaultValue={kondisi} className={inputCls}>
            <option value="">Semua kondisi</option>
            {PISAU_CONDITIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </AutoSelect>
        </Field>
        <Field label="Posisi">
          <AutoSelect name="posisi" defaultValue={posisi} className={inputCls}>
            <option value="">Semua posisi</option>
            <option value="gudang">Gudang</option>
            <option value="vendor">Di Vendor</option>
          </AutoSelect>
        </Field>
        <a href={basePath} className={resetBtnCls}>
          Reset
        </a>
        <span className="self-center text-xs font-semibold text-blue-800">{shown.length} perlengkapan</span>
      </form>
    </>
  );

  return (
    <div>
      {variant === "stok" ? (
        <div className={stickySummaryCls}>
          <div className={stickyHeadCls}>{header}</div>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Ringkasan Perlengkapan Cetak">
            <StatCard label="Total Perlengkapan Cetak" value={`${items.length}`} sub="aset ber-SKU milik IKN" tone="blue" />
            <StatCard label="Di Gudang" value={`${items.length - diVendor}`} sub="siap dipakai" tone="green" />
            <StatCard label="Di Vendor" value={`${diVendor}`} sub="posisi terakhir terpantau" tone="orange" />
            <StatCard label="Perlu Servis / Rusak" value={`${bermasalah}`} sub="perlu ditindaklanjuti" tone="red" />
          </div>
        </div>
      ) : (
        <div className={stickyTopCls}>{header}</div>
      )}

      <Card className="mt-4">
        <CardHeader
          color="blue"
          title={variant === "stok" ? "Stok Bahan dan Peralatan — Perlengkapan Cetak" : "Master Perlengkapan Cetak"}
          sub={
            variant === "stok"
              ? "Posisi terakhir tiap perlengkapan dan sejak kapan. Klik Riwayat untuk melihat perpindahannya."
              : "Satu data dengan stok peralatan — mengubah master di sini langsung terlihat di BOM dan Stock › Perlengkapan Cetak, begitu juga sebaliknya."
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 uppercase">
                {head("SKU", "sku")}
                {head("Jenis", "jenis")}
                {head("Nama Perlengkapan", "nama")}
                {head("Kondisi", "kondisi")}
                {head("Posisi Terakhir", "posisi")}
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
                  <td className={`${td} whitespace-nowrap font-semibold text-slate-800`}>{jenisLabel(p.jenis)}</td>
                  <td className={`${td} font-semibold text-slate-900`}>
                    {p.name}
                    {p.note && <span className="block text-xs font-normal text-slate-500">{p.note}</span>}
                  </td>
                  <td className={td}>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${conditionBadge[p.condition] ?? "bg-slate-100 text-slate-700"}`}>
                      {pisauConditionLabel(p.condition)}
                    </span>
                  </td>
                  <td className={td}>
                    <strong>{p.positionLabel}</strong>
                    <span className="block text-xs text-slate-500">
                      sejak {p.positionSinceLabel || formatDateTimeWib(p.positionSince)}
                    </span>
                    {p.currentPo && (
                      <span className="block text-xs text-slate-600">
                        dipakai{" "}
                        <Link href={`/po/${encodeURIComponent(p.currentPo.id)}`} className="font-semibold text-blue-800 hover:underline">
                          {p.currentPo.label}
                        </Link>
                      </span>
                    )}
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap items-start gap-1.5 [&_button]:border-0 [&_button]:bg-gradient-to-br [&_button]:from-[#1d4ed8] [&_button]:to-[#1e40af] [&_button]:font-bold [&_button]:text-white [&_summary]:border-0 [&_summary]:bg-gradient-to-br [&_summary]:from-[#1d4ed8] [&_summary]:to-[#1e40af] [&_summary]:font-bold [&_summary]:text-white">
                      {bolehUbah && variant === "stok" && (
                        <InputPopup
                          buttonLabel="Pindah"
                          title={`Pindah ${jenisLabel(p.jenis)} ${p.sku}`}
                          sub={`Posisi sekarang ${p.positionLabel}. Perpindahan tercatat di riwayat.`}
                          submitLabel="Catat pindah"
                          action={movePisau}
                          variant="small"
                          gridClassName="sm:grid-cols-1"
                        >
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="jenis" value={jenisLabel(p.jenis)} />
                          <Field label="Pindah ke *">
                            <select name="vendorId" className={inputCls} defaultValue={p.vendorId ? "" : undefined}>
                              <option value="">Gudang</option>
                              {vendors.map((v) => (
                                <option key={v.id} value={v.id}>
                                  Di Vendor {v.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="Catatan">
                            <input name="note" className={inputCls} placeholder="mis. dikirim untuk PO berikutnya" />
                          </Field>
                        </InputPopup>
                      )}
                      {bolehUbah && (
                        <InputPopup
                          buttonLabel="Ubah"
                          title={`Ubah ${jenisLabel(p.jenis)} ${p.sku}`}
                          sub={
                            variant === "stok"
                              ? "Master yang sama dengan Data Master › Perlengkapan Cetak."
                              : "Data yang sama dengan BOM dan Stock › Perlengkapan Cetak."
                          }
                          submitLabel="Simpan perlengkapan"
                          action={savePisau}
                          variant="small"
                        >
                          <PerlengkapanFields item={p} vendors={vendors} />
                        </InputPopup>
                      )}
                      {variant === "stok" && (
                        <details className="text-xs">
                          <summary className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50">
                            Riwayat ({p.moves.length})
                          </summary>
                          <ul className="mt-1.5 w-72 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
                            {p.moves.map((m) => (
                              <li key={m.id} className="border-b border-slate-200 pb-1.5 last:border-0 last:pb-0">
                                <strong>
                                  {m.fromLabel} → {m.toLabel}
                                </strong>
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
                      )}
                      {!bolehUbah && variant === "master" && <span className="text-xs text-slate-500">—</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-500">
                    {items.length === 0
                      ? "Belum ada perlengkapan cetak terdaftar — daftarkan lewat tombol Input Perlengkapan (SKU unik per perlengkapan)."
                      : "Tidak ada perlengkapan yang cocok dengan saringan."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {variant === "stok" && (
          <p className="border-t border-slate-100 px-3 py-2.5 text-xs text-slate-600">
            Riwayat per perlengkapan: dari mana ke mana, tanggal + jam WIB, siapa (jabatan/pelaku), dan PO yang
            memakai. Di antrean Cetak klise/film/plat dipilih sekalian tentukan vendor, di antrean Pond pisau pond
            dipilih per PO — posisi berubah otomatis ke vendor itu.
          </p>
        )}
      </Card>
    </div>
  );
}
