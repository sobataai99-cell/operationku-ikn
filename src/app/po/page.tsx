import Link from "next/link";
import { loadPos, loadProcesses, type PoView } from "@/lib/data";
import { Card, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { formatDate, formatDateTimeWib, daysBetween, todayIso } from "@/lib/format";
import { hasDb } from "@/db";
import { can, moduleLevel } from "@/lib/rbac";
import { PoInputButtons } from "./PoPopups";
import { PipelineMarker } from "@/components/PipelineMarker";
import { PHASES, HOLDER_OPTIONS, PIPELINE_STAGES, phaseByKey } from "@/lib/pipeline";
import { loadLatestSync, formatSyncTimeWib } from "@/lib/sync-log";

/**
 * Papan pantau PO (Amir 2026-12-24): tahapan terakhir bold + PIC,
 * Vendor terpantau, deadline H- dari Harus Selesai, sortir bawaan
 * deadline terdekat, SO Kledo nomor utama biru + "PO: ..." pendek,
 * kolom Status hilang, log perubahan terakhir. Tombol Upload oranye
 * + Input biru pojok kanan atas dan card sinkron biru tengah tetap
 * persis live.
 */

type SortKey = "so" | "produk" | "pelanggan" | "jumlah" | "tanggal" | "deadline" | "tahapan";
const SORT_KEYS: SortKey[] = ["so", "produk", "pelanggan", "jumlah", "tanggal", "deadline", "tahapan"];
const PER_PAGE_OPTIONS = ["50", "100", "500", "1000", "semua"] as const;

function sortValue(p: PoView, key: SortKey): string | number {
  switch (key) {
    case "so": return (p.kledoNo || p.id).toLowerCase();
    case "produk": return p.product.toLowerCase();
    case "pelanggan": return p.customer.toLowerCase();
    case "jumlah": return p.qty;
    case "tanggal": return p.poDate;
    case "deadline": return p.dueDate || "9999-12-31";
    case "tahapan": return p.pipelineStage;
  }
}

/** Deadline satu baris tebal berwarna persis pratinjau: "Deadline <tgl> • lewat N hari/H-N". */
function deadlineLabel(p: PoView, today: string): { text: string; cls: string } {
  if (!p.dueDate) return { text: "Deadline —", cls: "text-slate-500" };
  const base = `Deadline ${formatDate(p.dueDate)}`;
  if (p.pipelineStage >= 9) return { text: base, cls: "text-slate-600" };
  const diff = daysBetween(today, p.dueDate);
  if (diff === null) return { text: base, cls: "text-slate-600" };
  if (diff < 0) return { text: `${base} • lewat ${Math.abs(diff)} hari`, cls: "text-[#dc2626]" };
  if (diff === 0) return { text: `${base} • H-0`, cls: "text-[#dc2626]" };
  if (diff <= 4) return { text: `${base} • H-${diff}`, cls: "text-[#ea580c]" };
  return { text: `${base} • H-${diff}`, cls: "text-[#15803d]" };
}

export default async function PoListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; dir?: string; perPage?: string; page?: string; fase?: string; penanggung?: string; tahapan?: string; pic?: string }>;
}) {
  const params = await searchParams;
  const [pos, sync, processes] = await Promise.all([loadPos(), loadLatestSync("po"), loadProcesses()]);
  const finishingProcesses = processes
    .filter((x) => x.active && !["cetak", "pond"].includes(x.name.toLowerCase()))
    .map((x) => x.name);
  const bolehKelola = can(await moduleLevel("Pesanan (PO)"), "kelola");
  const today = todayIso();

  const q = (params.q ?? "").trim().toLowerCase();
  const fase = phaseByKey(params.fase ?? "");
  const penanggung = HOLDER_OPTIONS.some((h) => h.key === params.penanggung) ? (params.penanggung as string) : "";
  const tahapan = PIPELINE_STAGES.some((s) => String(s.n) === params.tahapan) ? params.tahapan! : "";
  const picOptions = [...new Set(pos.map((p) => p.pipelineHolder).filter(Boolean))].sort();
  const pic = picOptions.includes(params.pic ?? "") ? params.pic! : "";
  const sort: SortKey = SORT_KEYS.includes(params.sort as SortKey) ? (params.sort as SortKey) : "deadline";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const perPage = PER_PAGE_OPTIONS.includes(params.perPage as (typeof PER_PAGE_OPTIONS)[number])
    ? (params.perPage as string)
    : "50";
  const pageNum = Math.max(1, Number(params.page) || 1);

  const filtered = pos.filter((p) => {
    if (fase && !(fase.stages as readonly number[]).includes(p.pipelineStage)) return false;
    if (penanggung && p.queue?.holderKey !== penanggung) return false;
    if (tahapan && p.pipelineStage !== Number(tahapan)) return false;
    if (pic && p.pipelineHolder !== pic) return false;
    if (q) return (p.id + " " + p.kledoNo + " " + p.customer + " " + p.product + " " + p.currentVendor).toLowerCase().includes(q);
    return true;
  });

  const sorted = sortRows(filtered, sort, dir, (p, k) => sortValue(p, k as SortKey));
  const total = sorted.length;
  const pageSize = perPage === "semua" ? Math.max(total, 1) : Number(perPage);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pageNum, totalPages);
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = (page - 1) * pageSize + pageRows.length;

  function urlWith(changes: Record<string, string | undefined>, keepPage = false): string {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page") qs.set(k, v);
    if (keepPage && params.page) qs.set("page", params.page);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === "") qs.delete(k);
      else qs.set(k, v);
    }
    const s = qs.toString();
    return s ? `/po?${s}` : "/po";
  }

  const head = (label: string, key: SortKey, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/po" params={params} className={className} />
  );

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Pesanan (PO)</h1>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Papan pantau semua PO: tahapan terakhir, PIC, deadline, dan log perubahan terakhir. Rangkaian tiap PO
              hanya menampilkan tahapan yang dilalui PO itu — tahapan yang tidak dicentang sejak Input PO tidak tampil
              dan tidak masuk antrean tahapannya. Pengerjaan tahapan lewat menu Antrean Produksi. Klik kepala kolom
              untuk menyortir.
            </p>
          </div>
          {bolehKelola && (
            <div className="ml-auto shrink-0">
              <PoInputButtons hasDb={hasDb} finishingProcesses={finishingProcesses} />
            </div>
          )}
        </div>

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
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SO, PO, pelanggan, produk…" className={inputCls} />
          </Field>
          <Field label="Tahapan">
            <AutoSelect name="tahapan" defaultValue={tahapan} className={inputCls}>
              <option value="">Semua tahapan</option>
              {PIPELINE_STAGES.map((s) => (
                <option key={s.key} value={String(s.n)}>{s.label}</option>
              ))}
            </AutoSelect>
          </Field>
          <Field label="PIC">
            <AutoSelect name="pic" defaultValue={pic} className={inputCls}>
              <option value="">Semua PIC</option>
              {picOptions.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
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
          <span className="self-center text-xs font-semibold text-blue-800">{total} PO • urut deadline terdekat</span>
        </form>
      </div>

      {/* Kolom Tahapan Terakhir/PIC ±38% (table-layout fixed di PC);
          HP ≤820px tiap baris jadi card selebar layar, thead sembunyi,
          tahapan full-width, tanpa geser samping — persis pratinjau. */}
      <style>{`
        .po-pantau table { table-layout: fixed; min-width: 1020px; width: 100%; }
        .po-pantau th:nth-child(1), .po-pantau td:nth-child(1) { width: 12%; }
        .po-pantau th:nth-child(2), .po-pantau td:nth-child(2) { width: 12%; }
        .po-pantau th:nth-child(3), .po-pantau td:nth-child(3) { width: 11%; }
        .po-pantau th:nth-child(4), .po-pantau td:nth-child(4) { width: 7%; }
        .po-pantau th:nth-child(5), .po-pantau td:nth-child(5) { width: 8%; }
        .po-pantau th:nth-child(6), .po-pantau td:nth-child(6) { width: 12%; }
        .po-pantau th:nth-child(7), .po-pantau td:nth-child(7) { width: 38%; }
        .po-pantau th { white-space: normal; }
        .po-pantau td { overflow-wrap: break-word; }
        @media (max-width: 820px) {
          .po-pantau { background: transparent; border: 0; box-shadow: none; overflow: visible; }
          .po-pantau .po-pantau-wrap { overflow: visible; }
          .po-pantau table, .po-pantau tbody { display: block; min-width: 0; width: 100%; }
          .po-pantau thead { display: none; }
          .po-pantau tbody tr { display: grid; grid-template-columns: minmax(0,1.15fr) minmax(0,.85fr); gap: 1px 10px; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 2px 8px rgba(15,23,42,0.12); padding: 11px 12px; margin-bottom: 10px; width: 100%; }
          .po-pantau td { display: block; width: auto !important; padding: 1px 0; border-bottom: 0; min-width: 0; overflow-wrap: break-word; }
          .po-pantau td:nth-child(1) { grid-column: 1; grid-row: 1; }
          .po-pantau td:nth-child(6) { grid-column: 2; grid-row: 1; text-align: right; }
          .po-pantau td:nth-child(2) { grid-column: 1; grid-row: 2; }
          .po-pantau td:nth-child(3) { grid-column: 2; grid-row: 2; color: #475569; font-size: 12.5px; }
          .po-pantau td:nth-child(4) { grid-column: 1; grid-row: 3; color: #475569; font-size: 12.5px; text-align: left; }
          .po-pantau td:nth-child(4)::before { content: "Jumlah "; color: #94a3b8; }
          .po-pantau td:nth-child(5) { grid-column: 2; grid-row: 3; color: #475569; font-size: 12.5px; }
          .po-pantau td:nth-child(5)::before { content: "Tgl PO "; color: #94a3b8; }
          .po-pantau td:nth-child(7) { grid-column: 1 / -1; grid-row: 4; margin-top: 7px; border-top: 1px solid #eef2f7; padding-top: 8px; }
          .po-pantau td[colspan] { grid-column: 1 / -1; grid-row: auto; }
          .po-pantau .po-deadline { font-size: 11px; }
          .po-pantau .po-pantau-foot { border-top: 0; padding: 2px 2px 0; }
        }
      `}</style>
      <Card className="po-pantau mt-2">
        <div className="po-pantau-wrap overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                {head("No. SO (Kledo) / PO", "so")}
                {head("Produk", "produk")}
                {head("Pelanggan", "pelanggan")}
                {head("Jumlah", "jumlah", "text-right")}
                {head("Tanggal PO", "tanggal")}
                {head("Deadline", "deadline")}
                {head("Tahapan Terakhir / PIC", "tahapan")}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((p) => {
                const dl = deadlineLabel(p, today);
                const soUtama = p.kledoNo && p.kledoNo !== p.id ? p.kledoNo : p.id;
                return (
                  <tr key={p.id} className="relative border-b border-slate-100 hover:bg-blue-50/60">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Link href={`/po/${encodeURIComponent(p.id)}`} className="text-base font-bold text-blue-800 after:absolute after:inset-0 hover:underline">
                        {soUtama}
                      </Link>
                      {p.kledoNo && p.kledoNo !== p.id ? (
                        <span className="block text-xs text-slate-500">PO: {p.id}</span>
                      ) : (
                        <span className="block text-xs text-slate-500">SO Kledo belum ada</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{p.product}</td>
                    <td className="px-3 py-2 text-slate-700">{p.customer}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {p.qty.toLocaleString("id-ID")} {p.unit}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">{formatDate(p.poDate)}</td>
                    <td className="px-3 py-2 text-slate-700">
                      <span className={`po-deadline block text-[12.5px] leading-snug font-bold ${dl.cls}`}>{dl.text}</span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      <PipelineMarker
                        stage={p.pipelineStage}
                        holder={p.pipelineHolder}
                        vendor={p.currentVendor}
                        finishingChips={p.finishingChips}
                        selectedStages={p.selectedStages}
                        sederhana
                        variant="pantau"
                      />
                      <span className="mt-0.5 block text-xs">
                        {p.bomItems.length === 0 && p.pipelineStage <= 2 && p.selectedStages.includes(2) ? (
                          <span className="font-bold text-orange-700">BOM belum diisi • </span>
                        ) : null}
                        {p.bomShortages.length > 0 ? (
                          <span className="font-bold text-blue-800">
                            Bahan menyusul kurang{" "}
                            {p.bomShortages.map((x) => `${x.material} ${x.qty.toLocaleString("id-ID")} ${x.unit}`).join(", ")}{" "}
                            •{" "}
                          </span>
                        ) : null}
                        {!p.selectedStages.includes(5) && p.pipelineStage <= 6 ? (
                          <span><strong>tanpa finishing</strong>{p.selectedStages.includes(6) ? " — selesai cetak langsung Pond" : ""} • </span>
                        ) : null}
                        {!p.selectedStages.includes(6) && p.pipelineStage >= 5 && p.pipelineStage <= 8 ? (
                          <span><strong>tanpa Pond</strong> • </span>
                        ) : null}
                        {p.spkNo ? `${p.spkNo} • ` : ""}
                        {p.agingDays !== null && p.pipelineStage < 9
                          ? p.agingDays <= 0
                            ? "masuk tahapan ini hari ini"
                            : `sudah ${p.agingDays} hari di tahapan ini`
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
                  </tr>
                );
              })}
              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada PO yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="po-pantau-foot flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-600">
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
