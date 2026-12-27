import Link from "next/link";
import { loadMaterials, loadPos, loadVendors } from "@/lib/data";
import { Card, CardHeader, Field, StatCard, filterBarCls, inputCls, resetBtnCls, stickyHeadCls, stickySummaryCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { InputPopup } from "@/components/InputPopup";
import { HelpButton } from "@/components/HelpButton";
import { MasterSearch } from "@/components/MasterSearch";
import { addMaterial, receiveMaterial, useMaterial } from "@/app/actions";
import { PindahLokasiPopup } from "./PindahLokasiPopup";
import { formatDate, rupiah } from "@/lib/format";
import { menungguBahanChecks, positionColor, vendorInitials } from "@/lib/bom-stock";
import { loadLatestSync, formatSyncTimeWib } from "@/lib/sync-log";
import { BahanUploadButton } from "./BahanUploadPopup";
import { SKU_PREFIX_BAHAN, nextSku } from "@/lib/sku";

/**
 * BOM dan Stock › Daftar Bahan (Amir 2026-12-25): daftar stok bahan dan
 * peralatan beserta posisinya — Gudang dan Di Vendor mana saja. Toggle
 * By Bahan / By Vendor, satu hitungan stok yang sama. Card ringkasan
 * fokus bahan. Peralatan pisau pond dipantau di sub-menu Pisau Pond.
 * Kepala + filter + card menempel saat scroll di PC; HP compact.
 */

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";

export default async function DaftarBahanPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; posisi?: string; sort?: string; dir?: string; tampilan?: string }>;
}) {
  const params = await searchParams;
  const [{ materials, consignments, movements, positions }, pos, vendors, sync] = await Promise.all([
    loadMaterials(),
    loadPos(),
    loadVendors(),
    loadLatestSync("bahan"),
  ]);
  const materialOptions = materials.map((m) => ({ id: m.id, sku: m.sku, name: m.name, unit: m.unit }));
  const vendorOptions = vendors.filter((v) => v.active);
  const stockOf = (materialId: number) => positions.filter((x) => x.materialId === materialId).reduce((s, x) => s + x.qty, 0);
  const totalStock = positions.reduce((s, x) => s + x.qty, 0);
  const totalValue = materials.reduce((s, m) => s + m.totalValue, 0);
  const vendorNames = [...new Set(positions.filter((x) => x.qty > 0).map((x) => x.vendor).filter(Boolean))].sort();
  const byVendor = params.tampilan === "vendor";

  const q = (params.q ?? "").trim().toLowerCase();
  const posisi = params.posisi === "gudang" || vendorNames.includes(params.posisi ?? "") ? params.posisi! : "";
  const sort = params.sort ?? "bahan";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const shownMaterials = sortRows(
    materials.filter((m) => {
      if (q && !(m.name + " " + m.sku).toLowerCase().includes(q)) return false;
      if (posisi) {
        const mine = positions.filter((x) => x.materialId === m.id);
        return posisi === "gudang"
          ? mine.some((x) => x.vendor === "" && x.qty > 0)
          : mine.some((x) => x.vendor === posisi && x.qty > 0);
      }
      return true;
    }),
    sort,
    dir,
    (m, k) =>
      k === "stok" ? stockOf(m.id) : k === "rata" ? m.avgCost : m.name.toLowerCase(),
  );
  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/bahan/daftar" params={params} className={className} />
  );

  // By Vendor: bahan yang sama dikelompokkan per posisi/vendor.
  const shownIds = new Set(shownMaterials.map((m) => m.id));
  const groupMap = new Map<string, { vendor: string; items: { materialId: number; material: string; unit: string; qty: number }[] }>();
  for (const x of positions) {
    if (x.qty <= 0) continue; // posisi 0 tidak ditampilkan (Amir 2026-12-25)
    if (!shownIds.has(x.materialId)) continue;
    if (posisi === "gudang" && x.vendor !== "") continue;
    if (posisi && posisi !== "gudang" && x.vendor !== posisi) continue;
    const g = groupMap.get(x.vendor) ?? { vendor: x.vendor, items: [] };
    g.items.push({ materialId: x.materialId, material: x.material, unit: x.unit, qty: x.qty });
    groupMap.set(x.vendor, g);
  }
  const groups = [...groupMap.values()].sort((a, b) =>
    a.vendor === "" ? -1 : b.vendor === "" ? 1 : a.vendor.localeCompare(b.vendor, "id"),
  );
  const totalShown = shownMaterials.reduce(
    (s, m) =>
      s +
      positions
        .filter(
          (x) =>
            x.materialId === m.id &&
            (posisi === "" || (posisi === "gudang" ? x.vendor === "" : x.vendor === posisi)),
        )
        .reduce((a, x) => a + x.qty, 0),
    0,
  );

  // Card fokus bahan, hidup dari data yang sama.
  const menipis = materials
    .map((m) => ({ name: m.name, unit: m.unit, qty: stockOf(m.id) }))
    .filter((m) => m.qty < 1000)
    .sort((a, b) => a.qty - b.qty);
  // Satu definisi menunggu bahan: dipesan dihitung hanya selagi
  // bahannya memang belum ada/kurang.
  const poProses = menungguBahanChecks(pos, positions).filter(
    (c) => c.po.purchasingStatus === "dipesan",
  ).length;

  // Tanda posisi/legenda mengikuti posisi yang tampil (qty > 0 saja).
  const legendPositions = positions.filter(
    (x) =>
      x.qty > 0 &&
      shownIds.has(x.materialId) &&
      (posisi === "" || (posisi === "gudang" ? x.vendor === "" : x.vendor === posisi)),
  );
  const legendGudang = legendPositions.some((x) => x.vendor === "");
  const legendVendors = [...new Set(legendPositions.map((x) => x.vendor).filter(Boolean))].sort();

  const modeHref = (mode: string) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (posisi) sp.set("posisi", posisi);
    if (mode === "vendor") sp.set("tampilan", "vendor");
    const qs = sp.toString();
    return qs ? `/bahan/daftar?${qs}` : "/bahan/daftar";
  };
  const modeBtn = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-bold whitespace-nowrap ${active ? "bg-white text-blue-800" : "text-white/85 hover:bg-white/15"}`;

  return (
    <div>
      <div className={stickySummaryCls}>
        <div className={stickyHeadCls}>
          <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">Daftar Bahan</h1>
                <HelpButton title="Daftar Bahan">
                  <p>
                    Stok bahan &amp; peralatan di Gudang dan di vendor — perlengkapan cetak (pisau pond, klise, film,
                    plat, dll) di sub-menu{" "}
                    <Link href="/bahan/perlengkapan-cetak" className="font-bold text-blue-800 hover:underline">
                      Perlengkapan Cetak
                    </Link>
                    .
                  </p>
                </HelpButton>
              </div>
              <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
                Stok bahan &amp; peralatan di Gudang dan di vendor.
              </p>
            </div>
            <div className="ml-auto flex shrink-0 flex-wrap gap-2">

              <BahanUploadButton />
              <InputPopup
                buttonLabel="+ Input Bahan Baru"
                title="Input Bahan Baru"
                sub="Bahan kertas terdaftar yang dibeli sendiri."
                action={addMaterial}
                variant="blue"
              >
                <Field label="Nama bahan *"><input name="name" required className={inputCls} placeholder="mis. Duplek 350gr" /></Field>
                <Field label="SKU (otomatis)"><input name="sku" defaultValue={nextSku(SKU_PREFIX_BAHAN, materials.map((m) => m.sku))} className={inputCls} placeholder="otomatis BHN berikutnya" /><span className="mt-0.5 block text-xs text-slate-400">Terisi otomatis meneruskan nomor BHN terakhir — boleh diubah manual bila perlu.</span></Field>
                <Field label="Satuan"><input name="unit" className={inputCls} placeholder="lembar" /></Field>
              </InputPopup>



            </div>
          </div>
          <div className="mx-auto mb-2 w-fit max-w-full rounded-xl bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-2 text-center text-[14px] leading-snug font-bold text-white shadow-[0_2px_8px_rgba(29,78,216,0.35)]">
            {sync.kledo && (!sync.imporFile || sync.kledo.syncedAt >= sync.imporFile.syncedAt) ? (
              <>
                Sinkron Kledo: otomatis — terakhir {formatSyncTimeWib(sync.kledo.syncedAt)}
                {sync.kledo.lastPoNo && <> • bahan terakhir {sync.kledo.lastPoNo}</>}
              </>
            ) : sync.imporFile ? (
              <>
                Sinkron Kledo: sinkron manual — terakhir {formatSyncTimeWib(sync.imporFile.syncedAt)} •{" "}
                {sync.imporFile.poCount} posisi stok bahan tersinkron
                {sync.imporFile.lastPoNo && <> • bahan terakhir {sync.imporFile.lastPoNo}</>}
              </>
            ) : (
              <>Sinkron Kledo: belum pernah sinkron (otomatis belum terhubung).</>
            )}
          </div>
          <form method="get" className={filterBarCls}>
            {byVendor && <input type="hidden" name="tampilan" value="vendor" />}
            <Field label="Cari stok">
              <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari bahan / SKU…" className={inputCls} />
            </Field>
            <Field label="Posisi">
              <AutoSelect name="posisi" defaultValue={posisi} className={inputCls}>
                <option value="">Semua posisi</option>
                <option value="gudang">Gudang</option>
                {vendorNames.map((v) => (
                  <option key={v} value={v}>Di Vendor {v}</option>
                ))}
              </AutoSelect>
            </Field>
            <a href="/bahan/daftar" className={resetBtnCls}>Reset</a>
          </form>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Ringkasan Daftar Bahan">
          <StatCard label="Total Stok" value={totalStock.toLocaleString("id-ID")} sub="semua posisi, Gudang + Di Vendor" tone="blue" />
          <StatCard label="Nilai Stok" value={rupiah(totalValue)} sub="harga rata-rata tertimbang" tone="green" />
          <StatCard
            label="Bahan Sisa Sedikit"
            value={`${menipis.length} bahan`}
            sub={
              menipis.length
                ? `stok di bawah 1.000 lembar • tersedikit ${menipis[0].name} ${menipis[0].qty.toLocaleString("id-ID")} ${menipis[0].unit}`
                : "tidak ada bahan di bawah 1.000 lembar"
            }
            tone="red"
          />
          <StatCard label="PO Bahan dalam Proses" value={`${poProses} PO`} sub="bahan sudah dipesan, menunggu datang" tone="orange" />
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader
          color="blue"
          title={byVendor ? "Stok Bahan dan Peralatan — per Posisi / Vendor" : "Stok Bahan dan Peralatan"}
          action={
            <span className="inline-flex items-center gap-2">
              <HelpButton title={byVendor ? "Stok Bahan dan Peralatan — per Posisi / Vendor" : "Stok Bahan dan Peralatan"}>
                <p>
                  <strong>Bahan Masuk</strong> sudah langsung memilih tujuan Gudang atau Di Vendor.{" "}
                  <strong>Pindah Lokasi</strong> hanya memindah stok yang sudah ada antar lokasi.
                </p>
                <p>
                  Total semua bahan <strong>{totalShown.toLocaleString("id-ID")} lembar</strong> = total semua posisi{" "}
                  <strong>{totalShown.toLocaleString("id-ID")} lembar</strong> — satu hitungan stok yang sama, By Bahan dan By
                  Vendor hanya beda pengelompokan.
                </p>
              </HelpButton>
              <span className="inline-flex items-center gap-1 rounded-xl bg-white/15 p-1">
                <Link href={modeHref("bahan")} className={modeBtn(!byVendor)}>By Bahan</Link>
                <Link href={modeHref("vendor")} className={modeBtn(byVendor)}>By Vendor</Link>
              </span>
            </span>
          }
        />
        <div className="flex flex-wrap gap-2 px-3 pt-3">
            <InputPopup buttonLabel="Bahan Masuk" title="Input Bahan Masuk" sub="Stok masuk ke Gudang (atau langsung Di Vendor), harga rata-rata tertimbang diperbarui. Bila ada kekurangan BOM PO yang sudah ACC, bahan masuk otomatis menutupnya dulu — pesan hasilnya menyebutkan jumlahnya." action={receiveMaterial}>
              <Field label="Bahan *">
                <MasterSearch name="sku" required options={materialOptions.map((m) => ({ id: m.sku, label: m.name, hint: m.sku }))} placeholder="Ketik nama bahan…" />
              </Field>
              <Field label="Jumlah *"><input name="qty" type="number" min={1} required className={inputCls} /></Field>
              <Field label="Harga per satuan (Rp) *"><input name="unitCost" type="number" min={0} required className={inputCls} /></Field>
              <Field label="Posisi masuk">
                <select name="vendorId" className={inputCls} defaultValue="">
                  <option value="">Gudang</option>
                  {vendorOptions.map((v) => (
                    <option key={v.id} value={v.id}>Di Vendor {v.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Catatan"><input name="note" className={inputCls} /></Field>
            </InputPopup>
            <PindahLokasiPopup
              materials={materials.map((m) => ({
                sku: m.sku,
                name: m.name,
                unit: m.unit,
                positions: positions
                  .filter((x) => x.materialId === m.id)
                  .map((x) => ({ vendorId: x.vendorId, label: x.positionLabel, qty: x.qty })),
              }))}
              vendors={vendorOptions.map((v) => ({ id: v.id, name: v.name }))}
            />
            <InputPopup buttonLabel="Bahan Terpakai" title="Catat Bahan Terpakai" sub="Pemakaian di luar ACC BOM — stok posisi terpilih berkurang, snapshot rata-rata untuk Register." action={useMaterial} variant="ghost">
              <Field label="Bahan *">
                <MasterSearch name="sku" required options={materialOptions.map((m) => ({ id: m.sku, label: m.name, hint: m.sku }))} placeholder="Ketik nama bahan…" />
              </Field>
              <Field label="Untuk PO *">
                <MasterSearch name="poId" required options={pos.map((p) => ({ id: p.id, label: p.kledoNo || p.id, hint: p.product }))} placeholder="Ketik nomor PO/SO…" />
              </Field>
              <Field label="Posisi terpakai">
                <select name="vendorId" className={inputCls} defaultValue="">
                  <option value="">Gudang</option>
                  {vendorOptions.map((v) => (
                    <option key={v.id} value={v.id}>Di Vendor {v.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Jumlah terpakai *"><input name="qty" type="number" min={1} required className={inputCls} /></Field>
              <Field label="Catatan"><input name="note" className={inputCls} /></Field>
            </InputPopup>
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-3 pt-2 text-[11.5px] text-slate-500">
          <span><strong className="text-slate-600">Tanda posisi:</strong></span>
          {legendGudang && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-white" style={{ background: positionColor("").bg }}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[13px] w-[13px] fill-current"><path d="M3 21V9.5L12 3l9 6.5V21h-6.5v-7h-5v7H3zm9-13.2L5.5 11v8h1.8v-6.2h9.4V19h1.8v-8L12 7.8z" /></svg>
            </span>
            Gudang
          </span>
          )}
          {legendVendors.map((v) => (
            <span key={v} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[8.5px] font-extrabold text-white" style={{ background: positionColor(v).bg }}>
                {vendorInitials(v)}
              </span>
              Di <strong>{v}</strong>
            </span>
          ))}
          <span>warna sama = posisi/vendor sama</span>
        </div>
        {!byVendor ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                {head("Bahan", "bahan")}
                {head("Total qty stok", "stok")}
                <th className={th}>Posisi stok di mana saja</th>
                {head("Harga rata-rata", "rata")}
              </tr>
            </thead>
            <tbody>
              {shownMaterials.map((m) => {
                const mine = positions
                  .filter((x) => x.materialId === m.id && x.qty > 0)
                  .sort((a, b) => (a.vendor === "" ? -1 : b.vendor === "" ? 1 : a.vendor.localeCompare(b.vendor, "id")));
                return (
                  <tr key={m.sku} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                    <td className={td}>
                      <strong className="text-slate-900">{m.name}</strong>
                    </td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>
                      <strong>{stockOf(m.id).toLocaleString("id-ID")} {m.unit}</strong>
                    </td>
                    <td className={td}>
                      <span className="flex flex-col gap-1">
                        {mine.length === 0 && <span className="text-xs text-slate-500">Belum ada posisi stok.</span>}
                        {mine.map((x) => {
                          const c = positionColor(x.vendor);
                          return (
                            <span
                              key={x.vendor || "gudang"}
                              className="flex items-center gap-1.5 rounded-r-lg border-l-4 py-0.5 pr-2 pl-1.5 text-xs leading-tight"
                              style={{ background: c.soft, borderLeftColor: c.bg }}
                              title={x.vendor ? `Di Vendor ${x.vendor}` : "Gudang"}
                            >
                              <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md text-[9.5px] font-extrabold text-white" style={{ background: c.bg }}>
                                {x.vendor ? (
                                  vendorInitials(x.vendor)
                                ) : (
                                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[13px] w-[13px] fill-current"><path d="M3 21V9.5L12 3l9 6.5V21h-6.5v-7h-5v7H3zm9-13.2L5.5 11v8h1.8v-6.2h9.4V19h1.8v-8L12 7.8z" /></svg>
                                )}
                              </span>
                              <span>{x.vendor ? <>Di Vendor <strong>{x.vendor}</strong></> : "Gudang"}</span>
                              <span className="ml-auto pl-2.5 font-bold whitespace-nowrap tabular-nums">
                                {x.qty.toLocaleString("id-ID")} {m.unit}
                              </span>
                            </span>
                          );
                        })}
                      </span>
                    </td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{rupiah(m.avgCost)} / {m.unit}</td>
                  </tr>
                );
              })}
              {shownMaterials.length === 0 && (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-slate-500">Tidak ada bahan yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                <th className={th}>Posisi / Vendor</th>
                <th className={th}>Bahan di posisi ini</th>
                <th className={th}>Total qty di posisi ini</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const c = positionColor(g.vendor);
                const total = g.items.reduce((s, x) => s + x.qty, 0);
                const jenis = g.items.length;
                return (
                  <tr key={g.vendor || "gudang"} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                    <td className={td}>
                      <span
                        className="flex min-w-[190px] items-center gap-1.5 rounded-r-lg border-l-4 py-0.5 pr-2 pl-1.5 text-xs leading-tight"
                        style={{ background: c.soft, borderLeftColor: c.bg }}
                      >
                        <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md text-[9.5px] font-extrabold text-white" style={{ background: c.bg }}>
                          {g.vendor ? (
                            vendorInitials(g.vendor)
                          ) : (
                            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[13px] w-[13px] fill-current"><path d="M3 21V9.5L12 3l9 6.5V21h-6.5v-7h-5v7H3zm9-13.2L5.5 11v8h1.8v-6.2h9.4V19h1.8v-8L12 7.8z" /></svg>
                          )}
                        </span>
                        <span>{g.vendor ? <>Di Vendor <strong>{g.vendor}</strong></> : "Gudang"}</span>
                      </span>
                    </td>
                    <td className={td}>
                      <span className="flex flex-col gap-1">
                        {g.items.map((x) => (
                          <span
                            key={x.materialId}
                            className="flex items-center gap-1.5 rounded-r-lg border-l-4 py-0.5 pr-2 pl-1.5 text-xs leading-tight"
                            style={{ background: c.soft, borderLeftColor: c.bg }}
                          >
                            <span><strong>{x.material}</strong></span>
                            <span className="ml-auto pl-2.5 font-bold whitespace-nowrap tabular-nums">
                              {x.qty.toLocaleString("id-ID")} {x.unit}
                            </span>
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>
                      <strong>{total.toLocaleString("id-ID")} lembar</strong>
                      <span className="block text-xs text-slate-500">{jenis} jenis bahan</span>
                    </td>
                  </tr>
                );
              })}
              {groups.length === 0 && (
                <tr><td colSpan={3} className="px-3 py-6 text-center text-sm text-slate-500">Tidak ada bahan yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            color="blue"
            title="Riwayat Titipan ke Vendor"
            action={
              <HelpButton title="Riwayat Titipan ke Vendor">
                <p>10 titipan terakhir. Catatan perpindahan ke posisi Di Vendor; saldo resmi ada di daftar stok di atas.</p>
              </HelpButton>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                  <th className={th}>Tanggal</th><th className={th}>Bahan</th><th className={th}>Di Vendor</th>
                  <th className={`${th} text-right`}>Dititip</th><th className={`${th} text-right`}>Terpakai</th><th className={`${th} text-right`}>Sisa</th>
                </tr>
              </thead>
              <tbody>
                {[...consignments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((c, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className={`${td} whitespace-nowrap`}>{formatDate(c.date)}</td>
                    <td className={td}>{c.material}</td>
                    <td className={td}><strong>{c.vendor}</strong></td>
                    <td className={`${td} text-right tabular-nums`}>{c.qtyTitip.toLocaleString("id-ID")}</td>
                    <td className={`${td} text-right tabular-nums`}>{c.qtyTerpakai.toLocaleString("id-ID")}</td>
                    <td className={`${td} text-right font-semibold tabular-nums`}>{c.sisa.toLocaleString("id-ID")}</td>
                  </tr>
                ))}
                {consignments.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-500">Belum ada titipan tercatat.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-3 py-2.5">
            <Link href="/bahan/daftar/riwayat-titipan" className="text-sm font-bold text-blue-800 hover:underline">
              Lihat semua riwayat titipan →
            </Link>
          </p>
        </Card>
        <Card>
          <CardHeader
            color="blue"
            title="Pergerakan Bahan Terakhir"
            action={
              <HelpButton title="Pergerakan Bahan Terakhir">
                <p>10 pergerakan terakhir. Masuk memperbarui rata-rata; ACC BOM dan pemakaian mengurangi stok.</p>
              </HelpButton>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                  <th className={th}>Tanggal</th><th className={th}>Bahan</th><th className={th}>Jenis</th><th className={`${th} text-right`}>Jumlah</th>
                  <th className={`${th} text-right`}>Rata-rata sesudah</th><th className={th}>PO / Catatan</th>
                </tr>
              </thead>
              <tbody>
                {[...movements].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((mv, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className={`${td} whitespace-nowrap`}>{formatDate(mv.date)}</td>
                    <td className={td}>{mv.material}</td>
                    <td className={td}>{mv.type === "masuk" ? "Masuk" : mv.type === "pindah" ? "Pindah lokasi" : "Terpakai"}</td>
                    <td className={`${td} text-right tabular-nums`}>{mv.qty.toLocaleString("id-ID")}</td>
                    <td className={`${td} text-right tabular-nums`}>{rupiah(mv.avgAfter)}</td>
                    <td className={`${td} text-xs text-slate-600`}>{[mv.poId, mv.note].filter(Boolean).join(" • ") || "—"}</td>
                  </tr>
                ))}
                {movements.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-500">Belum ada pergerakan tercatat.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-3 py-2.5">
            <Link href="/bahan/daftar/pergerakan" className="text-sm font-bold text-blue-800 hover:underline">
              Lihat semua pergerakan bahan →
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
