import Link from "next/link";
import { loadMaterials, loadPos, loadVendors } from "@/lib/data";
import { Card, CardHeader, Field, StatCard, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { InputPopup } from "@/components/InputPopup";
import { MasterSearch } from "@/components/MasterSearch";
import { addConsignment, addMaterial, receiveMaterial, useMaterial } from "@/app/actions";
import { formatDate, rupiah } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
import { checkBomQueue, confirmationQueue, positionColor, vendorInitials } from "@/lib/bom-stock";
import { AccBomButton, BomButton, PurchasingButton } from "./BomPopups";

/**
 * BOM dan Stock (Amir 2026-12-24, pengganti Bahan & Titipan di bawah
 * Pesanan PO): atas antrean konfirmasi bahan Purchasing (PO, Produk, Daftar
 * BOM, Stok semua posisi compact, Aksi), bawah daftar stok universal
 * semua posisi (Gudang / Di Vendor X) thumbnail warna + legenda,
 * harga rata-rata tertimbang tetap. Satu saldo per bahan per posisi.
 */

const th = "px-3 py-2 font-semibold";
const td = "px-3 py-2";

export default async function BahanPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; posisi?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const [{ materials, consignments, movements, positions }, pos, vendors, user] =
    await Promise.all([loadMaterials(), loadPos(), loadVendors(), getSessionUser()]);
  const materialOptions = materials.map((m) => ({ id: m.id, sku: m.sku, name: m.name, unit: m.unit }));
  const vendorOptions = vendors.filter((v) => v.active);
  const isPurchasing = !!user && (isFullAccessRole(user.role) || user.role === "Purchasing");
  const queue = confirmationQueue(pos);
  const checks = checkBomQueue(queue, positions);
  const stockOf = (materialId: number) => positions.filter((x) => x.materialId === materialId).reduce((s, x) => s + x.qty, 0);
  const totalStock = positions.reduce((s, x) => s + x.qty, 0);
  const totalValue = materials.reduce((s, m) => s + m.totalValue, 0);
  const vendorNames = [...new Set(positions.map((x) => x.vendor).filter(Boolean))].sort();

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
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/bahan" params={params} className={className} />
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">BOM dan Stock</h1>
            <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
              BOM hanya bahan kertas terdaftar yang dibeli sendiri (finishing terima jadi dari vendor). Purchasing mengisi BOM
              dan memeriksa stok semua posisi (Gudang dan Di Vendor). Pesan bahan dan ACC naik ke Desain berjalan paralel
              asal BOM terisi — ACC memotong stok yang ada, kekurangannya tetap terpantau sampai bahan datang.
            </p>
          </div>
          <div className="ml-auto flex shrink-0 flex-wrap gap-2">
            <InputPopup
              buttonLabel="+ Bahan Baru"
              title="Input Bahan Baru"
              sub="Bahan kertas terdaftar yang dibeli sendiri."
              action={addMaterial}
            >
              <Field label="Nama bahan *"><input name="name" required className={inputCls} placeholder="mis. Duplek 350gr" /></Field>
              <Field label="SKU *"><input name="sku" required className={inputCls} placeholder="mis. DUP-350" /></Field>
              <Field label="Satuan"><input name="unit" className={inputCls} placeholder="lembar" /></Field>
            </InputPopup>
            <InputPopup buttonLabel="Bahan Masuk" title="Input Bahan Masuk" sub="Stok masuk ke Gudang (atau langsung Di Vendor) dan harga rata-rata tertimbang diperbarui." action={receiveMaterial}>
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
            <InputPopup buttonLabel="Titip ke Vendor" title="Titip Bahan ke Vendor" sub="Stok berpindah dari Gudang ke posisi Di Vendor — total stok tidak berubah." action={addConsignment} variant="ghost">
              <Field label="Bahan *">
                <MasterSearch name="sku" required options={materialOptions.map((m) => ({ id: m.sku, label: m.name, hint: m.sku }))} placeholder="Ketik nama bahan…" />
              </Field>
              <Field label="Vendor *">
                <select name="vendorId" required className={inputCls} defaultValue="">
                  <option value="" disabled>Pilih vendor…</option>
                  {vendorOptions.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Jumlah *"><input name="qty" type="number" min={1} required className={inputCls} /></Field>
              <Field label="Tanggal"><input name="date" type="date" className={inputCls} /></Field>
              <Field label="Catatan"><input name="note" className={inputCls} /></Field>
            </InputPopup>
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
        </div>
        <form method="get" className={filterBarCls}>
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
          <a href="/bahan" className={resetBtnCls}>Reset</a>
          <span className="self-center text-xs font-semibold text-blue-800">
            {checks.length} PO menunggu konfirmasi bahan
          </span>
        </form>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Menunggu konfirmasi" value={`${checks.length} PO`} sub="antrean Cek Bahan, urut deadline" tone="orange" />
        <StatCard label="BOM belum diisi" value={`${checks.filter((c) => c.state === "belum-bom").length} PO`} sub="diisi Purchasing di halaman ini" tone="red" />
        <StatCard label="Total stok semua posisi" value={totalStock.toLocaleString("id-ID")} sub="Gudang + Di Vendor" tone="blue" />
        <StatCard label="Nilai stok" value={rupiah(totalValue)} sub="harga rata-rata tertimbang" tone="green" />
      </div>

      <Card className="mt-4">
        <CardHeader color="green" title="Menunggu konfirmasi bahan (Cek Bahan)" sub="Pesan bahan dan ACC naik ke Desain paralel asal BOM terisi. ACC memotong stok yang ada; kekurangan tetap terpantau di sini dan Menunggu Bahan sampai bahan datang tercatat." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                <th className={th}>PO</th>
                <th className={th}>Produk</th>
                <th className={th}>Daftar BOM</th>
                <th className={th}>Stok</th>
                <th className={th}>Aksi Purchasing</th>
              </tr>
            </thead>
            <tbody>
              {checks.map(({ po, lines, canAcc, alreadyAcc }) => (
                <tr key={po.id} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className={`${td} whitespace-nowrap`}>
                    <Link href={`/po/${encodeURIComponent(po.id)}`} className="font-bold text-blue-800 hover:underline">
                      {po.kledoNo && po.kledoNo !== po.id ? po.kledoNo : po.id}
                    </Link>
                    {po.kledoNo && po.kledoNo !== po.id && <span className="block text-xs text-slate-500">PO: {po.id}</span>}
                    <span className="block text-xs text-slate-500">{po.customer}</span>
                    <span className="block text-xs text-slate-500">Harus selesai {po.dueDate ? formatDate(po.dueDate) : "—"}</span>
                  </td>
                  <td className={td}>
                    <strong className="text-slate-900">{po.product}</strong>
                    <span className="block text-xs text-slate-500">
                      {po.qty.toLocaleString("id-ID")} {po.unit}
                    </span>
                  </td>
                  <td className={td}>
                    {po.bomItems.length === 0 ? (
                      <>
                      <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800">BOM belum diisi</span>
                      <span className="mt-1 block text-xs text-slate-500">daftar BOM masih kosong</span>
                      </>
                    ) : (
                      <div className="text-[13px] leading-relaxed">
                        {po.bomItems.map((b) => (
                          <div key={b.materialId}>
                            {b.material} — <strong>{b.qty.toLocaleString("id-ID")} {b.unit}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    {po.purchasingStatus === "dipesan" && (
                      <span className="mt-1 ml-1 inline-block rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800">
                        Dipesan — menunggu bahan datang
                      </span>
                    )}
                  </td>
                  <td className={`${td} text-xs`}>
                    {lines.length === 0 ? (
                      <span className="text-slate-400">— stok dihitung sesudah BOM diisi —</span>
                    ) : (
                      lines.map((l) => {
                        const need = alreadyAcc ? Math.max(l.item.qty - l.item.deductedQty, 0) : l.item.qty;
                        return (
                          <div key={l.item.materialId} className="mb-1.5 last:mb-0">
                            <strong>{l.item.material}</strong> — kebutuhan {need.toLocaleString("id-ID")} {l.item.unit}
                            <span className="block text-slate-600">
                              {l.positions.length === 0 ? (
                                "Tidak ada stok di posisi mana pun."
                              ) : (
                                <>
                                  {l.positions.map((x, i) => (
                                    <span key={x.vendor || "gudang"} className={x.qty === 0 ? "opacity-45" : ""}>
                                      {i > 0 && " • "}
                                      {x.vendor ? (
                                        <>Di Vendor <strong>{x.vendor}</strong> {x.qty.toLocaleString("id-ID")}</>
                                      ) : (
                                        <>Gudang {x.qty.toLocaleString("id-ID")}</>
                                      )}
                                    </span>
                                  ))}{" "}
                                  {l.item.unit}
                                </>
                              )}
                            </span>
                            <span className="block text-slate-600">
                              Total stok <strong>{l.totalStock.toLocaleString("id-ID")} {l.item.unit}</strong>
                              {l.reservedBefore > 0 &&
                                ` (bebas ${Math.max(l.free, 0).toLocaleString("id-ID")} sesudah PO di atasnya)`}{" "}
                              {l.short > 0 ? (
                                <strong className="text-red-600">kurang {l.short.toLocaleString("id-ID")} {l.item.unit}</strong>
                              ) : (
                                <strong className="text-green-700">✓ cukup</strong>
                              )}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </td>
                  <td className={td}>
                    {isPurchasing ? (
                      <div className="flex flex-col items-start gap-1.5">
                        {po.bomItems.length === 0 ? (
                          <BomButton poId={po.id} soLabel={po.kledoNo || po.id} existing={po.bomItems} materials={materialOptions} label="Input BOM" />
                        ) : alreadyAcc ? (
                          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                            Sudah ACC — bahan menyusul kurang{" "}
                            {po.bomShortages.map((x) => `${x.material} ${x.qty.toLocaleString("id-ID")} ${x.unit}`).join(", ")}
                          </span>
                        ) : (
                          <BomButton poId={po.id} soLabel={po.kledoNo || po.id} existing={po.bomItems} materials={materialOptions} label="Ubah BOM" variant="small" />
                        )}
                        {canAcc && <AccBomButton poId={po.id} />}
                        {po.bomItems.length > 0 &&
                          po.purchasingStatus !== "dipesan" &&
                          (alreadyAcc || lines.some((l) => l.short > 0)) && <PurchasingButton poId={po.id} />}
                        {po.purchasingStatus === "dipesan" && (
                          <span className="text-xs text-slate-600">
                            Bahan datang → catat Bahan Masuk, kekurangan tertutup otomatis.
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">Aksi hanya Purchasing.</span>
                    )}
                  </td>
                </tr>
              ))}
              {checks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada PO menunggu konfirmasi bahan dan tidak ada kekurangan bahan menyusul.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader color="blue" title="Stok Bahan dan Peralatan" sub="Bahan: satu saldo per bahan per posisi, totalnya stok universal, harga rata-rata tertimbang per SKU. Peralatan pisau pond dipantau di sub-menu Pisau Pond." />
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-3 pt-2 text-[11.5px] text-slate-500">
          <span><strong className="text-slate-600">Tanda posisi:</strong></span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-white" style={{ background: positionColor("").bg }}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[13px] w-[13px] fill-current"><path d="M3 21V9.5L12 3l9 6.5V21h-6.5v-7h-5v7H3zm9-13.2L5.5 11v8h1.8v-6.2h9.4V19h1.8v-8L12 7.8z" /></svg>
            </span>
            Gudang
          </span>
          {vendorNames.map((v) => (
            <span key={v} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[8.5px] font-extrabold text-white" style={{ background: positionColor(v).bg }}>
                {vendorInitials(v)}
              </span>
              Di <strong>{v}</strong>
            </span>
          ))}
          <span>warna sama = posisi/vendor sama</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                {head("Bahan", "bahan")}
                {head("Total qty stok", "stok")}
                <th className={th}>Posisi stok di mana saja</th>
                {head("Harga rata-rata", "rata")}
              </tr>
            </thead>
            <tbody>
              {shownMaterials.map((m) => {
                const mine = positions
                  .filter((x) => x.materialId === m.id)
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
                              className={`flex items-center gap-1.5 rounded-r-lg border-l-4 py-0.5 pr-2 pl-1.5 text-xs leading-tight ${x.qty === 0 ? "opacity-45" : ""}`}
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
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader color="blue" title="Riwayat Titipan ke Vendor" sub="Catatan perpindahan ke posisi Di Vendor; saldo resmi ada di daftar stok di atas." />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                  <th className={th}>Tanggal</th><th className={th}>Bahan</th><th className={th}>Di Vendor</th>
                  <th className={`${th} text-right`}>Dititip</th><th className={`${th} text-right`}>Terpakai</th><th className={`${th} text-right`}>Sisa</th>
                </tr>
              </thead>
              <tbody>
                {consignments.map((c, i) => (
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
        </Card>
        <Card>
          <CardHeader color="blue" title="Pergerakan Bahan Terakhir" sub="Masuk memperbarui rata-rata; ACC BOM dan pemakaian mengurangi stok." />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                  <th className={th}>Bahan</th><th className={th}>Jenis</th><th className={`${th} text-right`}>Jumlah</th>
                  <th className={`${th} text-right`}>Rata-rata sesudah</th><th className={th}>PO / Catatan</th>
                </tr>
              </thead>
              <tbody>
                {movements.slice(0, 30).map((mv, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className={td}>{mv.material}</td>
                    <td className={td}>{mv.type === "masuk" ? "Masuk" : "Terpakai"}</td>
                    <td className={`${td} text-right tabular-nums`}>{mv.qty.toLocaleString("id-ID")}</td>
                    <td className={`${td} text-right tabular-nums`}>{rupiah(mv.avgAfter)}</td>
                    <td className={`${td} text-xs text-slate-600`}>{[mv.poId, mv.note].filter(Boolean).join(" • ") || "—"}</td>
                  </tr>
                ))}
                {movements.length === 0 && (
                  <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-500">Belum ada pergerakan tercatat.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
