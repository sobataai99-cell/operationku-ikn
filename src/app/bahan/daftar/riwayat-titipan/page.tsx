import Link from "next/link";
import { loadMaterials } from "@/lib/data";
import { Card, CardHeader, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { formatDate } from "@/lib/format";

/**
 * Riwayat Titipan ke Vendor — halaman lengkap dari kartu 10 baris di
 * Daftar Bahan (pratinjau 2026-12-26): semua titipan bahan ke posisi
 * Di Vendor, dititip/terpakai/sisanya. Filter compact otomatis
 * Cari/Vendor/Sisa/Bulan/Per Halaman + pagination. Saldo resmi tetap
 * di Daftar Bahan, satu hitungan.
 */

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const bulanLabel = (ym: string) => {
  const [y, m] = ym.split("-");
  return `${BULAN[Number(m) - 1] ?? m} ${y}`;
};

export default async function RiwayatTitipanPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vendor?: string; sisa?: string; bulan?: string; perPage?: string; page?: string }>;
}) {
  const params = await searchParams;
  const { consignments } = await loadMaterials();
  const rows = [...consignments].sort((a, b) => b.date.localeCompare(a.date));
  const vendors = [...new Set(rows.map((c) => c.vendor).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
  const months = [...new Set(rows.map((c) => c.date.slice(0, 7)).filter((x) => /^\d{4}-\d{2}$/.test(x)))].sort().reverse();

  const q = (params.q ?? "").trim().toLowerCase();
  const vendor = vendors.includes(params.vendor ?? "") ? params.vendor! : "";
  const sisa = params.sisa === "semua" ? "semua" : "ada";
  const bulan = months.includes(params.bulan ?? "") ? params.bulan! : "";
  const perPage = ["25", "50", "100"].includes(params.perPage ?? "") ? Number(params.perPage) : 25;

  const filtered = rows.filter((c) => {
    if (q && !`${c.material} ${c.vendor}`.toLowerCase().includes(q)) return false;
    if (vendor && c.vendor !== vendor) return false;
    if (sisa === "ada" && c.sisa <= 0) return false;
    if (bulan && !c.date.startsWith(bulan)) return false;
    return true;
  });
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, Number(params.page) || 1), totalPages);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = (page - 1) * perPage + pageRows.length;
  const urlWith = (changes: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === "") qs.delete(k);
      else qs.set(k, v);
    }
    const s = qs.toString();
    return s ? `/bahan/daftar/riwayat-titipan?${s}` : "/bahan/daftar/riwayat-titipan";
  };

  return (
    <div>
      <div className={stickyTopCls}>
        <Link href="/bahan/daftar" className="text-sm font-semibold text-slate-600 hover:underline">
          ← Kembali ke Daftar Bahan
        </Link>
        <div className="mt-1">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">Riwayat Titipan ke Vendor</h1>
                <HelpButton title="Riwayat Titipan ke Vendor">
                  <p>
                    Semua titipan bahan ke posisi Di Vendor — dititip, terpakai, dan sisanya. Saldo resmi tetap di
                    Daftar Bahan, satu hitungan.
                  </p>
                </HelpButton>
              </div>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
                Semua titipan bahan ke posisi Di Vendor — dititip, terpakai, dan sisanya.
              </p>
            </div>
          </div>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari bahan">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari bahan / vendor…" className={inputCls} />
          </Field>
          <Field label="Vendor">
            <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
              <option value="">Semua vendor</option>
              {vendors.map((v) => (
                <option key={v} value={v}>
                  Di Vendor {v}
                </option>
              ))}
            </AutoSelect>
          </Field>
          <Field label="Sisa">
            <AutoSelect name="sisa" defaultValue={sisa} className={inputCls}>
              <option value="ada">Masih ada sisa</option>
              <option value="semua">Semua</option>
            </AutoSelect>
          </Field>
          <Field label="Bulan">
            <AutoSelect name="bulan" defaultValue={bulan} className={inputCls}>
              <option value="">Semua waktu</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {bulanLabel(m)}
                </option>
              ))}
            </AutoSelect>
          </Field>
          <Field label="Per halaman">
            <AutoSelect name="perPage" defaultValue={String(perPage)} className={inputCls}>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </AutoSelect>
          </Field>
          <a href="/bahan/daftar/riwayat-titipan" className={resetBtnCls}>
            Reset
          </a>
        </form>
      </div>

      <Card className="mt-2">
        <CardHeader color="blue" title="Riwayat Titipan ke Vendor" sub={`${total} titipan cocok dengan saringan.`} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 uppercase">
                <th className={th}>Tanggal</th>
                <th className={th}>Bahan</th>
                <th className={th}>Di Vendor</th>
                <th className={`${th} text-right`}>Dititip</th>
                <th className={`${th} text-right`}>Terpakai</th>
                <th className={`${th} text-right`}>Sisa</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((c, i) => (
                <tr key={i} className="border-b border-slate-100 last:border-b-0">
                  <td className={`${td} whitespace-nowrap`}>{formatDate(c.date)}</td>
                  <td className={td}>
                    {c.material}
                    {c.note && <span className="block text-xs text-slate-500">{c.note}</span>}
                  </td>
                  <td className={td}>
                    <strong>{c.vendor}</strong>
                  </td>
                  <td className={`${td} text-right tabular-nums`}>
                    {c.qtyTitip.toLocaleString("id-ID")} {c.unit}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{c.qtyTerpakai.toLocaleString("id-ID")}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{c.sisa.toLocaleString("id-ID")}</td>
                </tr>
              ))}
              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada titipan yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-600">
          <span>
            Menampilkan {from}–{to} dari {total} titipan
            {totalPages > 1 ? ` • halaman ${page} dari ${totalPages}` : ""}
          </span>
          {totalPages > 1 && (
            <span className="flex gap-2">
              {page > 1 ? (
                <Link href={urlWith({ page: String(page - 1) })} className={resetBtnCls}>
                  ← Sebelumnya
                </Link>
              ) : (
                <span className={`${resetBtnCls} pointer-events-none opacity-50`}>← Sebelumnya</span>
              )}
              {page < totalPages ? (
                <Link href={urlWith({ page: String(page + 1) })} className={resetBtnCls}>
                  Berikutnya →
                </Link>
              ) : (
                <span className={`${resetBtnCls} pointer-events-none opacity-50`}>Berikutnya →</span>
              )}
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}
