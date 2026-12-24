import Link from "next/link";
import { loadPos, type PoView } from "@/lib/data";
import { Card, Field, PoStatusBadge, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { formatDate, formatDateTimeWib } from "@/lib/format";
import { hasDb } from "@/db";
import { can, moduleLevel } from "@/lib/rbac";
import { PoInputButtons } from "./PoPopups";
import { PipelineMarker } from "@/components/PipelineMarker";
import { PHASES, HOLDER_OPTIONS, phaseByKey } from "@/lib/pipeline";
import { todayIso } from "@/lib/format";
import { loadLatestSync, formatSyncTimeWib } from "@/lib/sync-log";

/**
 * Daftar PO bentuk tabel (Amir 2026-12-23): default yang masih berjalan,
 * cari menembus semua status, kepala kolom bisa disortir (berlaku semua
 * data sesuai filter), 50 per halaman (opsi 100/500/1000/semua).
 * Dua jalan masuk PO di pojok kanan atas: pop-up Input PO manual dan
 * pop-up Upload Data (templat resmi).
 *
 * Papan pantau (Amir 2026-12-24): perubahan tahapan dikerjakan di menu
 * lain (Antrean Produksi / panel tahap detail PO); halaman ini hanya
 * menampilkan tahapan terakhir tiap PO, siapa PIC-nya, dan log
 * perubahan terakhir (PIC, tanggal, jam). Bukan lagi "pipeline 9 tahap".
 */

type SortKey = "id" | "produk" | "pelanggan" | "jumlah" | "tanggal" | "selesai" | "status";
const SORT_KEYS: SortKey[] = ["id", "produk", "pelanggan", "jumlah", "tanggal", "selesai", "status"];
const PER_PAGE_OPTIONS = ["50", "100", "500", "1000", "semua"] as const;

function sortValue(p: PoView, key: SortKey): string | number {
  switch (key) {
    case "id": return p.id.toLowerCase();
    case "produk": return p.product.toLowerCase();
    case "pelanggan": return p.customer.toLowerCase();
    case "jumlah": return p.qty;
    case "tanggal": return p.poDate;
    case "selesai": return p.dueDate || "9999-12-31";
    case "status": return p.status;
  }
}

export default async function PoListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; sort?: string; dir?: string; perPage?: string; page?: string; fase?: string; penanggung?: string }>;
}) {
  const params = await searchParams;
  const [pos, sync] = await Promise.all([loadPos(), loadLatestSync()]);
  const bolehKelola = can(await moduleLevel("Pesanan (PO)"), "kelola");

  const q = (params.q ?? "").trim().toLowerCase();
  const fase = phaseByKey(params.fase ?? "");
  const penanggung = HOLDER_OPTIONS.some((h) => h.key === params.penanggung) ? (params.penanggung as string) : "";
  // Default status: yang masih berjalan. Bila datang dari papan fase /
  // antrean penanggung jawab di dashboard (tanpa status eksplisit),
  // status dianggap semua supaya PO fase itu benar-benar tampil
  // (mis. fase Tagih & bayar isinya PO terkirim).
  const status = params.status ?? (fase || penanggung ? "semua" : "berjalan");
  const sort: SortKey = SORT_KEYS.includes(params.sort as SortKey) ? (params.sort as SortKey) : "tanggal";
  const dir = params.dir === "asc" ? "asc" : params.dir === "desc" ? "desc" : sort === "tanggal" ? "desc" : "asc";
  const perPage = PER_PAGE_OPTIONS.includes(params.perPage as (typeof PER_PAGE_OPTIONS)[number])
    ? (params.perPage as string)
    : "50";
  const pageNum = Math.max(1, Number(params.page) || 1);

  // Cari berfungsi ke semua status: bila kata cari terisi, filter status
  // diabaikan. Filter fase & penanggung jawab tetap berlaku bersama cari.
  const filtered = pos.filter((p) => {
    if (fase && !(fase.stages as readonly number[]).includes(p.pipelineStage)) return false;
    if (penanggung && p.queue?.holderKey !== penanggung) return false;
    if (q) return (p.id + " " + p.kledoNo + " " + p.customer + " " + p.product).toLowerCase().includes(q);
    if (status !== "semua" && p.status !== status) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const va = sortValue(a, sort);
    const vb = sortValue(b, sort);
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "id");
    return dir === "asc" ? cmp : -cmp;
  });

  const total = sorted.length;
  const pageSize = perPage === "semua" ? Math.max(total, 1) : Number(perPage);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pageNum, totalPages);
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = (page - 1) * pageSize + pageRows.length;

  /** URL dengan parameter sekarang ditimpa perubahan; ganti filter/sortir/per halaman kembali ke halaman 1. */
  function urlWith(changes: Record<string, string | undefined>, keepPage = false): string {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.status) qs.set("status", params.status);
    if (params.fase) qs.set("fase", params.fase);
    if (params.penanggung) qs.set("penanggung", params.penanggung);
    if (params.sort) qs.set("sort", params.sort);
    if (params.dir) qs.set("dir", params.dir);
    if (params.perPage) qs.set("perPage", params.perPage);
    if (keepPage && params.page) qs.set("page", params.page);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === "") qs.delete(k);
      else qs.set(k, v);
    }
    const s = qs.toString();
    return s ? `/po?${s}` : "/po";
  }

  function SortHeader({ label, sortKey, className = "" }: { label: string; sortKey: SortKey; className?: string }) {
    const active = sort === sortKey;
    const nextDir = active && dir === "asc" ? "desc" : "asc";
    return (
      <th className={`px-3 py-2 font-semibold whitespace-nowrap ${className}`}>
        <Link
          href={urlWith({ sort: sortKey, dir: nextDir })}
          className={`inline-flex items-center gap-1 hover:text-blue-800 ${active ? "font-bold text-blue-800" : ""}`}
          title={`Sortir ${label}`}
        >
          {label}
          <span aria-hidden>{active ? (dir === "asc" ? "▲" : "▼") : "↕"}</span>
        </Link>
      </th>
    );
  }

  return (
    <div>
      <div className={stickyTopCls}>
        {/* Kepala halaman: judul kiri, dua tombol tetap pojok kanan atas
            (Amir 2026-12-24 — jangan digeser ke tengah). */}
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Pesanan (PO)</h1>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Papan pantau semua PO: tahapan terakhir tiap PO, siapa PIC-nya, dan log perubahan terakhir. Input PO lewat tombol di
              kanan atas; pengerjaan tahapan lewat menu Antrean Produksi. Klik kepala kolom untuk menyortir.
            </p>
          </div>
          {bolehKelola && (
            <div className="ml-auto shrink-0">
              <PoInputButtons hasDb={hasDb} />
            </div>
          )}
        </div>

        {/* Keterangan sinkron sesuai log history (Amir 2026-12-24): card
            biru tersendiri, tulisan bold lebih besar. Upload templat =
            "sinkron manual", sinkron API Kledo = "otomatis". Yang
            ditampilkan kejadian paling baru. */}
        <div className="mx-auto mb-2 w-fit max-w-full rounded-xl bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-2 text-center text-[14px] leading-snug font-bold text-white shadow-[0_2px_8px_rgba(29,78,216,0.35)]">
          {sync.kledo && (!sync.imporFile || sync.kledo.syncedAt >= sync.imporFile.syncedAt) ? (
            <>
              Sinkron Kledo: otomatis — terakhir {formatSyncTimeWib(sync.kledo.syncedAt)}
              {sync.kledo.lastPoNo && <> • PO terakhir {sync.kledo.lastPoNo}</>}
            </>
          ) : sync.imporFile ? (
            <>
              Sinkron Kledo: sinkron manual — terakhir {formatSyncTimeWib(sync.imporFile.syncedAt)} •{" "}
              {sync.imporFile.poCount} PO masuk
              {sync.imporFile.lastPoNo && <> • PO terakhir {sync.imporFile.lastPoNo}</>}
            </>
          ) : (
            <>Sinkron Kledo: belum pernah sinkron (otomatis belum terhubung).</>
          )}
        </div>

        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari nomor PO, pelanggan, produk…" className={inputCls} />
          </Field>
          <Field label="Status">
            <AutoSelect name="status" defaultValue={status} className={inputCls}>
              <option value="berjalan">Berjalan</option>
              <option value="selesai">Selesai</option>
              <option value="terkirim">Terkirim</option>
              <option value="semua">Semua status</option>
            </AutoSelect>
          </Field>
          <Field label="Fase">
            <AutoSelect name="fase" defaultValue={fase?.key ?? ""} className={inputCls}>
              <option value="">Semua fase</option>
              {PHASES.map((f) => (
                <option key={f.key} value={f.key}>{f.label}</option>
              ))}
            </AutoSelect>
          </Field>
          <Field label="Penanggung Jawab">
            <AutoSelect name="penanggung" defaultValue={penanggung} className={inputCls}>
              <option value="">Semua penanggung jawab</option>
              {HOLDER_OPTIONS.map((h) => (
                <option key={h.key} value={h.key}>{h.label}</option>
              ))}
            </AutoSelect>
          </Field>
          <Field label="Per halaman">
            <AutoSelect name="perPage" defaultValue={perPage} className={inputCls}>
              <option value="50">50</option>
              <option value="100">100</option>
              <option value="500">500</option>
              <option value="1000">1000</option>
              <option value="semua">Semua</option>
            </AutoSelect>
          </Field>
          <a href="/po" className={resetBtnCls}>Reset</a>
          {q && <span className="self-center text-xs font-semibold text-blue-800">Mencari di semua status</span>}
          {fase && <span className="self-center text-xs font-semibold text-blue-800">Fase: {fase.label}</span>}
          {penanggung && (
            <span className="self-center text-xs font-semibold text-blue-800">
              Antrean: {HOLDER_OPTIONS.find((h) => h.key === penanggung)?.label}
            </span>
          )}
        </form>
      </div>

      <Card className="mt-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                <SortHeader label="No. PO" sortKey="id" />
                <SortHeader label="Produk" sortKey="produk" />
                <SortHeader label="Pelanggan" sortKey="pelanggan" />
                <SortHeader label="Jumlah" sortKey="jumlah" className="text-right" />
                <SortHeader label="Tanggal PO" sortKey="tanggal" />
                <SortHeader label="Harus Selesai" sortKey="selesai" />
                <th className="px-3 py-2 font-semibold whitespace-nowrap">Tahapan Terakhir / PIC</th>
                <SortHeader label="Status" sortKey="status" />
              </tr>
            </thead>
            <tbody>
              {pageRows.map((p) => (
                <tr key={p.id} className="relative border-b border-slate-100 hover:bg-blue-50/60">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={`/po/${encodeURIComponent(p.id)}`} className="font-bold text-blue-800 after:absolute after:inset-0 hover:underline">
                      {p.id}
                    </Link>
                    {p.kledoNo && p.kledoNo !== p.id && <span className="block text-xs text-slate-500">Kledo: {p.kledoNo}</span>}
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{p.product}</td>
                  <td className="px-3 py-2 text-slate-700">{p.customer}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                    {p.qty.toLocaleString("id-ID")} {p.unit}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-700">{formatDate(p.poDate)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                    {p.dueDate ? formatDate(p.dueDate) : "—"}
                    {p.pipelineStage < 10 && p.dueDate && p.dueDate < todayIso() && (
                      <span className="mt-0.5 block w-fit rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">Terlambat</span>
                    )}
                  </td>
                  <td className="min-w-[220px] px-3 py-2 text-slate-600">
                    <PipelineMarker stage={p.pipelineStage} holder={p.pipelineHolder} variant="pantau" />
                    <span className="mt-0.5 block text-xs">
                      {p.doneCount}/{p.stageCount} tahap vendor selesai • di <strong className="text-slate-800">{p.currentStage}</strong>
                      {p.currentVendor ? ` (${p.currentVendor})` : ""}
                      {p.spkNo ? ` • ${p.spkNo}` : ""}
                      {p.totalReject > 0 ? ` • reject ${p.totalReject}` : ""}
                      {p.agingDays !== null
                        ? p.agingDays <= 0
                          ? " • masuk tahapan ini hari ini"
                          : ` • sudah ${p.agingDays} hari di tahapan ini`
                        : ""}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {p.lastLog ? (
                        <>
                          Terakhir diubah: <strong className="text-slate-700">{p.lastLog.actorName || "Sistem"}</strong>
                          {p.lastLog.actorRole ? ` (${p.lastLog.actorRole})` : ""} • {formatDateTimeWib(p.lastLog.createdAt)}
                        </>
                      ) : (
                        <>Terakhir diubah: belum ada log tercatat</>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <PoStatusBadge status={p.status} />
                  </td>
                </tr>
              ))}
              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada PO yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-600">
          <span>
            Menampilkan {from}–{to} dari {total} PO
            {perPage !== "semua" && totalPages > 1 ? ` • halaman ${page} dari ${totalPages}` : ""}
          </span>
          {perPage !== "semua" && totalPages > 1 && (
            <span className="flex gap-2">
              {page > 1 ? (
                <Link href={urlWith({ page: String(page - 1) }, true)} className={resetBtnCls}>← Sebelumnya</Link>
              ) : (
                <span className={`${resetBtnCls} pointer-events-none opacity-50`}>← Sebelumnya</span>
              )}
              {page < totalPages ? (
                <Link href={urlWith({ page: String(page + 1) }, true)} className={resetBtnCls}>Berikutnya →</Link>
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
