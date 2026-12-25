import Link from "next/link";
import { loadPisauPond, pisauConditionLabel, PISAU_CONDITIONS } from "@/lib/pisau-pond";
import { Card, CardHeader, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { InputPopup } from "@/components/InputPopup";
import { formatDateTimeWib } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
import { savePisau } from "@/app/actions-pisau";
import { PisauFields } from "@/app/bahan/pisau-pond/PisauFields";

/**
 * Data Master › Pisau Pond (Amir 2026-12-25): tempat mendaftarkan dan
 * mengubah master aset pisau (SKU unik, nama/produk, pelanggan,
 * ukuran, kondisi). SATU data yang sama dengan BOM dan Stock › Pisau
 * Pond — di sana posisi terakhir + riwayat + pindah dipantau.
 */

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";
const conditionBadge: Record<string, string> = {
  baik: "bg-emerald-100 text-emerald-800",
  perlu_servis: "bg-amber-100 text-amber-800",
  rusak: "bg-rose-100 text-rose-800",
};

export default async function MasterPisauPondPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kondisi?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const [pisau, user] = await Promise.all([loadPisauPond(), getSessionUser()]);
  const bolehUbah =
    !!user && (isFullAccessRole(user.role) || user.role === "Purchasing" || user.role === "Koordinator Vendor");

  const q = (params.q ?? "").trim().toLowerCase();
  const kondisi = params.kondisi ?? "";
  const sort = params.sort ?? "sku";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const shown = sortRows(
    pisau.filter((p) => {
      if (q && !`${p.sku} ${p.name} ${p.customer} ${p.size}`.toLowerCase().includes(q)) return false;
      if (kondisi && p.condition !== kondisi) return false;
      return true;
    }),
    sort,
    dir,
    (p, k) =>
      k === "nama"
        ? p.name.toLowerCase()
        : k === "pelanggan"
          ? p.customer.toLowerCase()
          : k === "kondisi"
            ? p.condition
            : p.sku.toLowerCase(),
  );
  const head = (label: string, key: string) => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/master/pisau-pond" params={params} />
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Data Master — Pisau Pond</h1>
            <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
              Master aset pisau pond milik IKN: SKU unik, nama/produk, pelanggan, ukuran, kondisi. Data yang sama
              dengan BOM dan Stock › Pisau Pond — posisi terakhir, riwayat, dan pindah dipantau di sana.
            </p>
          </div>
          <div className="ml-auto flex shrink-0 flex-wrap gap-2">
            {bolehUbah && (
              <InputPopup
                buttonLabel="+ Input Pisau"
                title="Input Pisau Pond"
                sub="SKU unik per pisau. Posisi awal Gudang; pindah posisi lewat BOM dan Stock › Pisau Pond."
                submitLabel="Simpan pisau"
                action={savePisau}
              >
                <PisauFields />
              </InputPopup>
            )}
          </div>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari pisau">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SKU, nama, pelanggan…" className={inputCls} />
          </Field>
          <Field label="Kondisi">
            <AutoSelect name="kondisi" defaultValue={kondisi} className={inputCls}>
              <option value="">Semua kondisi</option>
              {PISAU_CONDITIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </AutoSelect>
          </Field>
          <a href="/master/pisau-pond" className={resetBtnCls}>Reset</a>
          <span className="self-center text-xs font-semibold text-blue-800">{shown.length} pisau</span>
        </form>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Master Pisau Pond"
          sub="Satu data dengan stok peralatan — mengubah di sini langsung terlihat di BOM dan Stock › Pisau Pond, begitu juga sebaliknya."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                {head("SKU", "sku")}
                {head("Nama pisau / produk", "nama")}
                {head("Pelanggan", "pelanggan")}
                <th className={th}>Ukuran</th>
                {head("Kondisi", "kondisi")}
                <th className={th}>Posisi terakhir</th>
                <th className={th}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className={`${td} whitespace-nowrap`}>
                    <strong className="text-blue-800">{p.sku}</strong>
                    {p.isExample && (
                      <span className="ml-1 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">contoh</span>
                    )}
                  </td>
                  <td className={`${td} font-semibold text-slate-900`}>
                    {p.name}
                    {p.note && <span className="block text-xs font-normal text-slate-500">{p.note}</span>}
                  </td>
                  <td className={td}>{p.customer || "—"}</td>
                  <td className={td}>{p.size || "—"}</td>
                  <td className={td}>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${conditionBadge[p.condition] ?? "bg-slate-100 text-slate-700"}`}>
                      {pisauConditionLabel(p.condition)}
                    </span>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <Link href="/bahan/pisau-pond" className="font-semibold text-blue-800 hover:underline">
                      {p.positionLabel}
                    </Link>
                    <span className="block text-xs text-slate-500">sejak {formatDateTimeWib(p.positionSince)}</span>
                  </td>
                  <td className={td}>
                    {bolehUbah ? (
                      <InputPopup
                        buttonLabel="Ubah"
                        title={`Ubah pisau ${p.sku}`}
                        sub="Posisi terakhir tidak diubah dari sini — pindah lewat BOM dan Stock › Pisau Pond."
                        submitLabel="Simpan pisau"
                        action={savePisau}
                        variant="small"
                      >
                        <PisauFields pisau={p} />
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
