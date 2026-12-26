import Link from "next/link";
import { loadMaterials } from "@/lib/data";
import { Card, CardHeader, Field, PageTitle, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { formatDate, rupiah } from "@/lib/format";

/**
 * Pergerakan Bahan — halaman lengkap dari kartu 10 baris di Daftar
 * Bahan (pratinjau 2026-12-26): semua pergerakan stok bahan — masuk,
 * terpakai, pindah lokasi — lengkap dengan rata-rata sesudahnya.
 * Filter compact otomatis Cari/Jenis/Bulan/Per Halaman + pagination.
 */

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const bulanLabel = (ym: string) => {
  const [y, m] = ym.split("-");
  return `${BULAN[Number(m) - 1] ?? m} ${y}`;
};
const JENIS: Record<string, { label: string; cls: string }> = {
  masuk: { label: "Masuk", cls: "bg-emerald-100 text-emerald-900" },
  pakai: { label: "Terpakai", cls: "bg-rose-100 text-rose-900" },
  pindah: { label: "Pindah lokasi", cls: "bg-blue-100 text-blue-900" },
};

export default async function PergerakanBahanPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; jenis?: string; bulan?: string; perPage?: string; page?: string }>;
}) {
  const params = await searchParams;
  const { movements } = await loadMaterials();
  const rows = [...movements].sort((a, b) => b.date.localeCompare(a.date));
  const months = [...new Set(rows.map((m) => m.date.slice(0, 7)).filter((x) => /^\d{4}-\d{2}$/.test(x)))].sort().reverse();

  const q = (params.q ?? "").trim().toLowerCase();
  const jenis = params.jenis && JENIS[params.jenis] ? params.jenis : "";
  const bulan = months.includes(params.bulan ?? "") ? params.bulan! : "";
  const perPage = ["25", "50", "100"].includes(params.perPage ?? "") ? Number(params.perPage) : 25;

  const filtered = rows.filter((m) => {
    if (q && !`${m.material} ${m.materialSku} ${m.poId} ${m.note}`.toLowerCase().includes(q)) return false;
    if (jenis && m.type !== jenis) return false;
    if (bulan && !m.date.startsWith(bulan)) return false;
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
    return s ? `/bahan/daftar/pergerakan?${s}` : "/bahan/daftar/pergerakan";
  };

  return (
    <div>
      <div className={stickyTopCls}>
        <Link href="/bahan/daftar" className="text-sm font-semibold text-slate-600 hover:underline">
          ← Kembali ke Daftar Bahan
        </Link>
        <div className="mt-1">
          <PageTitle
            title="Pergerakan Bahan"
            sub="Semua pergerakan stok bahan — masuk, terpakai, dan pindah lokasi, lengkap dengan rata-rata sesudahnya."
          />
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari bahan, SKU, PO…" className={inputCls} />
          </Field>
          <Field label="Jenis">
            <AutoSelect name="jenis" defaultValue={jenis} className={inputCls}>
              <option value="">Semua</option>
              <option value="masuk">Masuk</option>
              <option value="pakai">Terpakai</option>
              <option value="pindah">Pindah lokasi</option>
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
          <a href="/bahan/daftar/pergerakan" className={resetBtnCls}>
            Reset
          </a>
        </form>
      </div>

      <Card className="mt-2">
        <CardHeader color="blue" title="Pergerakan Bahan" sub={`${total} pergerakan cocok dengan saringan.`} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 uppercase">
                <th className={th}>Tanggal</th>
                <th className={th}>Bahan</th>
                <th className={th}>Jenis</th>
                <th className={`${th} text-right`}>Jumlah</th>
                <th className={`${th} text-right`}>Rata-rata sesudah</th>
                <th className={th}>PO / Catatan</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((m, i) => {
                const j = JENIS[m.type] ?? { label: m.type, cls: "bg-slate-100 text-slate-700" };
                return (
                  <tr key={i} className="border-b border-slate-100 last:border-b-0">
                    <td className={`${td} whitespace-nowrap`}>{formatDate(m.date)}</td>
                    <td className={td}>
                      {m.material}
                      {m.materialSku && <span className="block text-xs text-slate-500">{m.materialSku}</span>}
                    </td>
                    <td className={td}>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${j.cls}`}>
                        {j.label}
                      </span>
                    </td>
                    <td className={`${td} text-right font-semibold tabular-nums`}>{m.qty.toLocaleString("id-ID")}</td>
                    <td className={`${td} text-right tabular-nums`}>{rupiah(m.avgAfter)}</td>
                    <td className={`${td} text-xs text-slate-600`}>
                      {[m.poId, m.note].filter(Boolean).join(" • ") || "—"}
                    </td>
                  </tr>
                );
              })}
              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada pergerakan yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-600">
          <span>
            Menampilkan {from}–{to} dari {total} pergerakan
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
