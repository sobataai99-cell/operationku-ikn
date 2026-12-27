import { Fragment } from "react";
import Link from "next/link";
import { loadHppList, loadInvoices, loadVendors } from "@/lib/data";
import { Card, CardBody, CardHeader, Field, Money, StatCard, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { HelpButton } from "@/components/HelpButton";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { validateHpp } from "@/app/actions-pipeline";
import { getSessionUser, hasRole } from "@/lib/auth";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";
import { stageLabel } from "@/lib/pipeline";

/**
 * Register HPP (Amir 2026-12-24): bahan dari BOM/pemakaian tercatat,
 * komponen proses dari invoice vendor tercatat, ongkir + biaya lain,
 * Finance memvalidasi. Validasi bukan tahapan rangkaian PO dan tidak
 * mengurus tagihan pelanggan (wilayah Kledo/keuangan).
 */

export default async function HppPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; validasi?: string; sort?: string; dir?: string; pesan?: string; galat?: string; rincian?: string }>;
}) {
  const params = await searchParams;
  const [list, user, vendors, invoices] = await Promise.all([loadHppList(), getSessionUser(), loadVendors(), loadInvoices()]);
  const isFinance = !!user && (hasFullAccess(user) || hasRole(user, "Finance"));
  const q = (params.q ?? "").trim().toLowerCase();
  const validasi = params.validasi === "sudah" || params.validasi === "belum" ? params.validasi : "";
  const sort = params.sort ?? "total";
  const dir = params.dir === "desc" ? "desc" : "asc";

  const rows = sortRows(
    list.filter(({ po }) => {
      if (validasi === "sudah" && !po.hppValidatedAt) return false;
      if (validasi === "belum" && po.hppValidatedAt) return false;
      if (q && !(po.id + " " + po.kledoNo + " " + po.customer + " " + po.product).toLowerCase().includes(q)) return false;
      return true;
    }),
    sort,
    dir,
    ({ po, hpp }, k) =>
      k === "po" ? (po.kledoNo || po.id).toLowerCase()
      : k === "produk" ? po.product.toLowerCase()
      : k === "bahan" ? hpp.materialCost
      : k === "proses" ? hpp.processCost
      : k === "perbox" ? hpp.perBox
      : hpp.total,
  );
  const menunggu = list.filter(({ po }) => !po.hppValidatedAt && po.pipelineStage >= 10).length;
  const tervalidasi = list.filter(({ po }) => po.hppValidatedAt).length;
  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/hpp" params={params} className={className} />
  );
  const rincianHref = (poId: string) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (validasi) sp.set("validasi", validasi);
    if (params.sort) sp.set("sort", params.sort);
    if (params.dir) sp.set("dir", params.dir);
    if (params.rincian !== poId) sp.set("rincian", poId);
    const qs = sp.toString();
    return qs ? `/hpp?${qs}` : "/hpp";
  };
  // Pekerjaan vendor per PO yang invoice-nya belum tercatat (komponen
  // proses menunggu, gaya pratinjau Register HPP).
  const waitingProcess = (poId: string) =>
    [
      ...new Map(
        vendors
          .flatMap((v) =>
            [...v.queue, ...v.history]
              .filter((j) => j.poId === poId)
              .filter(
                (j) =>
                  !invoices.some(
                    (i) => i.vendorId === v.id && i.poId === poId && (!i.process || i.process === j.process),
                  ),
              )
              .map((j) => ({ vendor: v.name, process: j.process })),
          )
          .map((w) => [`${w.vendor}|${w.process}`, w]),
      ).values(),
    ];

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Register HPP</h1>
            <HelpButton title="Register HPP">
              <p>
                Register HPP per PO: bahan, proses, ongkir, dan biaya lain. Tabel dipadatkan supaya muat lebar halaman
                PC tanpa scroll menyamping; rincian invoice proses diringkas per baris kecil.
              </p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
            Register HPP per PO: bahan, proses, ongkir, dan biaya lain.
          </p>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SO, PO, pelanggan, produk…" className={inputCls} />
          </Field>
          <Field label="Validasi">
            <AutoSelect name="validasi" defaultValue={validasi} className={inputCls}>
              <option value="">Semua</option>
              <option value="belum">Belum divalidasi</option>
              <option value="sudah">Sudah divalidasi</option>
            </AutoSelect>
          </Field>
          <Link href="/hpp" className={resetBtnCls}>Reset</Link>
          <span className="self-center text-xs font-semibold text-blue-800">{rows.length} Register</span>
        </form>
      </div>

      {params.pesan && (
        <p className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">{params.pesan}</p>
      )}
      {params.galat && (
        <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900">{params.galat}</p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Register" value={`${list.length} PO`} sub="semua PO tercatat" tone="blue" />
        <StatCard label="Menunggu validasi" value={`${menunggu} PO`} sub="Selesai, belum divalidasi Finance" tone="orange" />
        <StatCard label="Tervalidasi" value={`${tervalidasi} PO`} sub="Register sudah divalidasi" tone="green" />
      </div>

      <Card className="mt-4">
        <CardHeader
          color="purple"
          title="Register HPP — bahan dari BOM/pemakaian, proses dari invoice vendor tercatat"
        />
        <div className="register-wrap">
          <table className="register-table text-left">
            <colgroup>
              {/* % pratinjau (11/15/11/25/10/10/8/10) disesuaikan kolom Rincian yang sudah ada di live */}
              <col style={{ width: "10%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "21%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "8%" }} />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                {head("No. SO / PO", "po")}
                {head("Produk", "produk")}
                {head("Bahan", "bahan", "text-right")}
                {head("Proses (invoice vendor)", "proses", "text-right")}
                <th className="text-right font-bold text-black">Ongkir + lain</th>
                {head("Total HPP", "total", "text-right")}
                {head("Per box", "perbox", "text-right")}
                <th className="font-bold text-black">Validasi</th>
                <th className="font-bold text-black">Rincian</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ po, hpp }) => {
                const soLabel = po.kledoNo && po.kledoNo !== po.id ? po.kledoNo : po.id;
                const waiting = waitingProcess(po.id);
                const selisih = po.bomItems
                  .map((b) => {
                    const riil = hpp.materialRows
                      .filter((r) => r.label === b.material)
                      .reduce((sum, r) => sum + r.qty, 0);
                    return { material: b.material, unit: b.unit, rencana: b.qty, riil, beda: riil - b.qty };
                  })
                  .filter((x) => x.riil > 0);
                return (
                <Fragment key={po.id}>
                <tr className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className="break-words">
                    <Link href={`/po/${encodeURIComponent(po.id)}`} className="font-bold text-blue-800 hover:underline">
                      {po.kledoNo && po.kledoNo !== po.id ? po.kledoNo : po.id}
                    </Link>
                    {po.kledoNo && po.kledoNo !== po.id && <span className="block text-xs text-slate-500">PO: {po.id}</span>}
                    <span className="block text-xs text-slate-500">
                      <strong>{stageLabel(po.pipelineStage)}</strong>
                    </span>
                  </td>
                  <td className="break-words">
                    <span className="font-semibold text-slate-900">{po.product}</span>
                    <span className="block text-xs text-slate-500">
                      {po.customer} • {po.qty.toLocaleString("id-ID")} {po.unit}
                    </span>
                  </td>
                  <td className="angka">
                    <Money value={hpp.materialCost} />
                    {hpp.materialRows.map((r, i) => (
                      <span key={i} className="block text-[11px] whitespace-normal text-slate-500">
                        {r.label} {r.qty.toLocaleString("id-ID")} {r.unit}
                      </span>
                    ))}
                    {hpp.materialRows.length === 0 && (
                      <span className="block text-[11px] font-semibold whitespace-normal text-orange-700">
                        {po.bomItems.length === 0 ? "BOM belum diisi" : "belum ACC bahan"}
                      </span>
                    )}
                  </td>
                  <td className="angka">
                    <strong>
                      <Money value={hpp.processCost} />
                    </strong>
                    {(hpp.processRows.length > 0 || waiting.length > 0) && (
                      <span className="rincian-invoice">
                        {hpp.processRows.map((r) => (
                          <span key={r.invoiceNo} className="block">
                            {r.label} <b><Money value={r.amount} /></b>
                          </span>
                        ))}
                        {waiting.map((w) => (
                          <span key={`${w.vendor}|${w.process}`} className="block">
                            {w.process} <b>menunggu invoice</b>
                          </span>
                        ))}
                      </span>
                    )}
                    {hpp.processRows.length === 0 && waiting.length === 0 && (
                      <span className="rincian-invoice font-semibold text-orange-700">invoice vendor belum tercatat</span>
                    )}
                  </td>
                  <td className="angka">
                    <Money value={hpp.shippingCost + hpp.otherCost} />
                  </td>
                  <td className="angka font-bold"><Money value={hpp.total} /></td>
                  <td className="angka"><Money value={hpp.perBox} /></td>
                  <td className="validasi-cell">
                    {po.hppValidatedAt ? (
                      <span className="pil rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-900">
                        Tervalidasi{po.hppValidatedBy ? ` — ${po.hppValidatedBy}` : ""}
                      </span>
                    ) : isFinance && po.pipelineStage >= 10 ? (
                      <form
                        action={async (fd) => {
                          "use server";
                          const { redirect } = await import("next/navigation");
                          const r = await validateHpp(fd);
                          redirect(`/hpp?${r.ok ? "pesan" : "galat"}=${encodeURIComponent(r.ok ? (r.message ?? "Tervalidasi.") : (r.error ?? "Gagal."))}`);
                        }}
                      >
                        <input type="hidden" name="poId" value={po.id} />
                        <button type="submit" className="rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-2.5 py-1 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)]">Validasi</button>
                      </form>
                    ) : (
                      <span className="pil rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                        {po.pipelineStage >= 10 ? "Menunggu Finance" : "Belum Selesai"}
                      </span>
                    )}
                  </td>
                  <td>
                    <Link
                      href={rincianHref(po.id)}
                      className="inline-block rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#1e40af] px-2 py-1 text-[11px] leading-tight font-bold text-white"
                    >
                      {params.rincian === po.id ? "Tutup Rincian" : "Lihat Rincian"}
                    </Link>
                  </td>
                </tr>
                {params.rincian === po.id && (
                  <tr key={`${po.id}-rincian`} className="border-b border-slate-100 bg-slate-50/70">
                    <td colSpan={9} className="px-3 py-3">
                      <div className="register-wrap">
                        <table className="register-table text-left">
                          <colgroup>
                            <col style={{ width: "42%" }} />
                            <col style={{ width: "38%" }} />
                            <col style={{ width: "20%" }} />
                          </colgroup>
                          <thead>
                            <tr className="border-b border-slate-200 text-[15px] font-bold tracking-wide text-black uppercase">
                              <th className="font-bold text-black">Komponen HPP</th>
                              <th className="font-bold text-black">Sumber</th>
                              <th className="text-right font-bold text-black">Nilai</th>
                            </tr>
                          </thead>
                          <tbody>
                            {hpp.materialRows.map((r, i) => (
                              <tr key={`bahan-${i}`} className="border-b border-slate-100">
                                <td>
                                  <strong>Bahan</strong> — {r.label} {r.qty.toLocaleString("id-ID")} {r.unit} × harga rata-rata
                                </td>
                                <td>otomatis dari pemakaian bahan {soLabel}</td>
                                <td className="angka"><Money value={r.amount} /></td>
                              </tr>
                            ))}
                            {hpp.materialRows.length === 0 && (
                              <tr className="border-b border-slate-100">
                                <td><strong>Bahan</strong></td>
                                <td>
                                  {po.bomItems.length === 0
                                    ? "BOM belum diisi — nilai bahan masuk sesudah BOM/pemakaian tercatat"
                                    : "menunggu ACC bahan — nilai masuk dari pemakaian riil"}
                                </td>
                                <td className="angka">Rp …</td>
                              </tr>
                            )}
                            {hpp.processRows.map((r, i) => {
                              const [process, vendor] = r.label.split(" — ");
                              return (
                                <tr key={r.invoiceNo} className="border-b border-slate-100">
                                  <td>
                                    <strong>Proses {i + 1}</strong> — {process}
                                    {vendor ? <>, Vendor <strong>{vendor}</strong></> : null}
                                  </td>
                                  <td>invoice vendor tercatat<span className="rincian-invoice">{r.invoiceNo} • dicocokkan Kledo</span></td>
                                  <td className="angka"><Money value={r.amount} /></td>
                                </tr>
                              );
                            })}
                            {waiting.map((w, i) => (
                              <tr key={`menunggu-${w.vendor}-${w.process}`} className="border-b border-slate-100">
                                <td>
                                  <strong>Proses {hpp.processRows.length + i + 1}</strong> — {w.process}, Vendor{" "}
                                  <strong>{w.vendor}</strong>
                                </td>
                                <td>menunggu invoice vendor tercatat</td>
                                <td className="angka">Rp …</td>
                              </tr>
                            ))}
                            <tr className="border-b border-slate-100">
                              <td><strong>Ongkir</strong></td>
                              <td>input Finance</td>
                              <td className="angka"><Money value={hpp.shippingCost} /></td>
                            </tr>
                            <tr className="border-b border-slate-100">
                              <td><strong>Biaya lain</strong> (bila ada)</td>
                              <td>input Finance</td>
                              <td className="angka"><Money value={hpp.otherCost} /></td>
                            </tr>
                            <tr>
                              <td colSpan={2}><strong>Total HPP {soLabel}</strong></td>
                              <td className="angka font-bold"><Money value={hpp.total} /></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                      {selisih.length > 0 && (
                        <p className="mt-2 text-xs text-slate-600">
                          <strong>Selisih BOM rencana vs pemakaian riil:</strong>{" "}
                          {selisih.map((x, i) => (
                            <span key={x.material}>
                              {i > 0 && " • "}
                              {x.material} rencana {x.rencana.toLocaleString("id-ID")} {x.unit}, riil{" "}
                              {x.riil.toLocaleString("id-ID")} {x.unit},{" "}
                              <strong className={x.beda === 0 ? "text-green-700" : x.beda > 0 ? "text-red-600" : "text-green-700"}>
                                selisih {x.beda > 0 ? "+" : ""}
                                {x.beda.toLocaleString("id-ID")} {x.unit}
                              </strong>
                            </span>
                          ))}
                        </p>
                      )}
                    </td>
                  </tr>
                )}
                </Fragment>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={9} className="px-3 py-6 text-center text-sm text-slate-500">Tidak ada Register yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <CardBody>
          <p className="text-xs text-slate-600">
            Finance tinggal memvalidasi Register — nilai bahan masuk sendiri dari pemakaian riil yang terhubung ke
            BOM, komponen proses masuk dari invoice vendor yang sudah dicatat/dicocokkan, ongkir + biaya lain diinput
            bila ada. Selisih BOM rencana vs pemakaian riil kelihatan untuk kontrol HPP.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
