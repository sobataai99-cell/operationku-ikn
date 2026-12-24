import Link from "next/link";
import { loadHppList } from "@/lib/data";
import { Card, CardBody, Field, Money, StatCard, btnPrimary, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { validateHpp } from "@/app/actions-pipeline";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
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
  searchParams: Promise<{ q?: string; validasi?: string; sort?: string; dir?: string; pesan?: string; galat?: string }>;
}) {
  const params = await searchParams;
  const [list, user] = await Promise.all([loadHppList(), getSessionUser()]);
  const isFinance = !!user && (isFullAccessRole(user.role) || user.role === "Finance");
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
  const menunggu = list.filter(({ po }) => !po.hppValidatedAt && po.pipelineStage >= 9).length;
  const tervalidasi = list.filter(({ po }) => po.hppValidatedAt).length;
  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/hpp" params={params} className={className} />
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Register HPP</h1>
          <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
            Biaya per PO: Bahan (dari BOM/pemakaian tercatat) + Proses (dari invoice vendor tercatat) + Ongkir + Biaya
            lain. Finance memvalidasi Register yang sudah lengkap.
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
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                {head("No. SO / PO", "po")}
                {head("Produk", "produk")}
                {head("Bahan", "bahan", "text-right")}
                {head("Proses (invoice vendor)", "proses", "text-right")}
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Ongkir + lain</th>
                {head("Total HPP", "total", "text-right")}
                {head("Per box", "perbox", "text-right")}
                <th className="px-3 py-2 font-semibold whitespace-nowrap">Validasi Finance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ po, hpp }) => (
                <tr key={po.id} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={`/po/${encodeURIComponent(po.id)}`} className="font-bold text-blue-800 hover:underline">
                      {po.kledoNo && po.kledoNo !== po.id ? po.kledoNo : po.id}
                    </Link>
                    {po.kledoNo && po.kledoNo !== po.id && <span className="block text-xs text-slate-500">PO: {po.id}</span>}
                    <span className="block text-xs text-slate-500">
                      <strong>{stageLabel(po.pipelineStage)}</strong>
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-semibold text-slate-900">{po.product}</span>
                    <span className="block text-xs text-slate-500">
                      {po.customer} • {po.qty.toLocaleString("id-ID")} {po.unit}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                    <Money value={hpp.materialCost} />
                    {hpp.materialRows.map((r, i) => (
                      <span key={i} className="block text-[11px] text-slate-500">
                        {r.label} {r.qty.toLocaleString("id-ID")} {r.unit}
                      </span>
                    ))}
                    {hpp.materialRows.length === 0 && (
                      <span className="block text-[11px] font-semibold text-orange-700">
                        {po.bomItems.length === 0 ? "BOM belum diisi" : "belum ACC bahan"}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                    <Money value={hpp.processCost} />
                    {hpp.processRows.map((r) => (
                      <span key={r.invoiceNo} className="block text-[11px] text-slate-500">
                        {r.label} • {r.invoiceNo}
                      </span>
                    ))}
                    {hpp.processRows.length === 0 && (
                      <span className="block text-[11px] font-semibold text-orange-700">invoice vendor belum tercatat</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                    <Money value={hpp.shippingCost + hpp.otherCost} />
                  </td>
                  <td className="px-3 py-2 text-right font-bold whitespace-nowrap tabular-nums"><Money value={hpp.total} /></td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums"><Money value={hpp.perBox} /></td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {po.hppValidatedAt ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-900">
                        Tervalidasi{po.hppValidatedBy ? ` — ${po.hppValidatedBy}` : ""}
                      </span>
                    ) : isFinance && po.pipelineStage >= 9 ? (
                      <form
                        action={async (fd) => {
                          "use server";
                          const { redirect } = await import("next/navigation");
                          const r = await validateHpp(fd);
                          redirect(`/hpp?${r.ok ? "pesan" : "galat"}=${encodeURIComponent(r.ok ? (r.message ?? "Tervalidasi.") : (r.error ?? "Gagal."))}`);
                        }}
                      >
                        <input type="hidden" name="poId" value={po.id} />
                        <button type="submit" className={btnPrimary}>Validasi Register</button>
                      </form>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                        {po.pipelineStage >= 9 ? "Menunggu Finance" : "Belum Selesai"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-sm text-slate-500">Tidak ada Register yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <CardBody>
          <p className="text-xs text-slate-500">
            Contoh susunan di blueprint (angka ilustrasi, bukan data IKN): Bahan Rp2.500.000 + Cetak Rp800.000 +
            Laminating Glossy Rp450.000 + Pond Rp350.000 + Lem Box Rp300.000 + Ongkir Rp150.000 + Biaya lain Rp50.000 =
            Rp4.600.000 untuk 1.000 box, HPP per box Rp4.600.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
