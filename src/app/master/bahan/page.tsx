import Link from "next/link";
import { loadMaterials } from "@/lib/data";
import { Card, CardHeader, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { InputPopup } from "@/components/InputPopup";
import { HelpButton } from "@/components/HelpButton";
import { rupiah } from "@/lib/format";
import { getSessionUser, hasRole } from "@/lib/auth";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";
import { addMaterial } from "@/app/actions";
import { updateMaterial } from "@/app/actions-pisau";
import { SKU_PREFIX_BAHAN, nextSku } from "@/lib/sku";

/**
 * Data Master › Bahan (Amir 2026-12-25): master bahan kertas terdaftar
 * yang dibeli sendiri (nama, SKU, satuan). Stok ringkasnya membaca
 * data stok yang sama dengan BOM dan Stock — satu sumber, tidak dobel.
 */

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";

export default async function MasterBahanPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const [{ materials, positions }, user] = await Promise.all([loadMaterials(), getSessionUser()]);
  const bolehUbah =
    !!user && (hasFullAccess(user) || hasRole(user, "Purchasing") || hasRole(user, "Koordinator Vendor"));
  const stockOf = (materialId: number) =>
    positions.filter((x) => x.materialId === materialId).reduce((s, x) => s + x.qty, 0);
  const positionSummary = (materialId: number) =>
    positions
      .filter((x) => x.materialId === materialId && x.qty > 0)
      .map((x) => `${x.vendor ? `Di Vendor ${x.vendor}` : "Gudang"} ${x.qty.toLocaleString("id-ID")}`)
      .join(" • ") || "stok kosong di semua posisi";

  const q = (params.q ?? "").trim().toLowerCase();
  const sort = params.sort ?? "bahan";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const shown = sortRows(
    materials.filter((m) => !q || `${m.name} ${m.sku}`.toLowerCase().includes(q)),
    sort,
    dir,
    (m, k) => (k === "sku" ? m.sku.toLowerCase() : k === "stok" ? stockOf(m.id) : k === "rata" ? m.avgCost : m.name.toLowerCase()),
  );
  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/master/bahan" params={params} className={className} />
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Data Master — Bahan</h1>
              <HelpButton title="Data Master — Bahan">
                <p>
                  Master bahan kertas terdaftar yang dibeli sendiri (finishing terima jadi dari vendor, tidak
                  didaftarkan di sini). Stok ringkas membaca data yang sama dengan BOM dan Stock — satu sumber.
                </p>
              </HelpButton>
            </div>
            <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
              Master bahan kertas terdaftar yang dibeli sendiri.
            </p>
          </div>
          <div className="ml-auto flex shrink-0 flex-wrap gap-2">
            {bolehUbah && (
              <InputPopup
                buttonLabel="+ Bahan Baru"
                title="Input Bahan Baru"
                sub="Bahan kertas terdaftar yang dibeli sendiri."
                submitLabel="Simpan bahan"
                action={addMaterial}
              >
                <Field label="Nama bahan *"><input name="name" required className={inputCls} placeholder="mis. Duplek 350gr" /></Field>
                <Field label="SKU (otomatis)"><input name="sku" defaultValue={nextSku(SKU_PREFIX_BAHAN, materials.map((m) => m.sku))} className={inputCls} placeholder="otomatis BHN berikutnya" /><span className="mt-0.5 block text-xs text-slate-400">Terisi otomatis meneruskan nomor BHN terakhir — boleh diubah manual bila perlu.</span></Field>
                <Field label="Satuan"><input name="unit" className={inputCls} placeholder="lembar" /></Field>
              </InputPopup>
            )}
          </div>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari bahan">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari bahan / SKU…" className={inputCls} />
          </Field>
          <a href="/master/bahan" className={resetBtnCls}>Reset</a>
          <span className="self-center text-xs font-semibold text-blue-800">{shown.length} bahan</span>
        </form>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Master Bahan"
          action={
            <HelpButton title="Master Bahan">
              <p>
                Stok semua posisi dan harga rata-rata tertimbang sama persis dengan daftar Stok Bahan dan Peralatan
                di BOM dan Stock.
              </p>
            </HelpButton>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                {head("Bahan", "bahan")}
                {head("SKU", "sku")}
                <th className={th}>Satuan</th>
                {head("Total stok", "stok", "text-right")}
                <th className={th}>Posisi ringkas</th>
                {head("Rata-rata", "rata", "text-right")}
                <th className={th}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.id} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className={`${td} font-semibold text-slate-900`}>{m.name}</td>
                  <td className={`${td} whitespace-nowrap`}>{m.sku}</td>
                  <td className={td}>{m.unit}</td>
                  <td className={`${td} text-right whitespace-nowrap tabular-nums`}>
                    <Link href="/bahan/daftar" className="font-bold text-blue-800 hover:underline">
                      {stockOf(m.id).toLocaleString("id-ID")}
                    </Link>{" "}
                    {m.unit}
                  </td>
                  <td className={`${td} text-xs text-slate-600`}>{positionSummary(m.id)}</td>
                  <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{rupiah(m.avgCost)}</td>
                  <td className={td}>
                    {bolehUbah ? (
                      <InputPopup
                        buttonLabel="Ubah"
                        title={`Ubah bahan ${m.name}`}
                        sub="Stok dan harga rata-rata tidak diubah dari sini."
                        submitLabel="Simpan bahan"
                        action={updateMaterial}
                        variant="small"
                      >
                        <input type="hidden" name="id" value={m.id} />
                        <Field label="Nama bahan *"><input name="name" required defaultValue={m.name} className={inputCls} /></Field>
                        <Field label="SKU *"><input name="sku" required defaultValue={m.sku} className={inputCls} /></Field>
                        <Field label="Satuan"><input name="unit" defaultValue={m.unit} className={inputCls} /></Field>
                      </InputPopup>
                    ) : (
                      <span className="text-xs text-slate-500">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada bahan yang cocok.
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
