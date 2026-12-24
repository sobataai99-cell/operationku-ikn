import { PIPELINE_STAGES, stageLabel } from "@/lib/pipeline";

/**
 * Penanda rangkaian tahapan papan pantau persis pratinjau (Amir
 * 2026-12-24/25): titik berlabel PO → Cek Bahan → Desain → Cetak →
 * Finishing → Pond → QC & Packing → Pengiriman → Selesai, hanya
 * tahapan yang dicentang sejak PO yang tampil (dilewati tidak tampil).
 * Tahapan aktif oranye menonjol, lewat hijau. Keterangan tahapan bold
 * + PIC jabatan; vendor terpantau "Vendor <b>nama</b>"; kepingan
 * Finishing tampil berurutan sejak PO (vendor ditentukan belakangan).
 */
export function PipelineMarker({
  stage,
  holder,
  detailed = false,
  variant = "pantau",
  vendor = "",
  finishingChips = [],
  selectedStages,
}: {
  stage: number;
  holder?: string;
  detailed?: boolean;
  variant?: "pipeline" | "pantau";
  vendor?: string;
  finishingChips?: { process: string; vendor: string; status: string }[];
  /** Nomor tahapan 2-8 yang dilalui; kosong/undefined = lengkap. */
  selectedStages?: number[];
}) {
  void variant;
  void detailed;
  const pic = holder && holder !== "—" ? holder : "";
  const shown = PIPELINE_STAGES.filter(
    (s) => s.n === 1 || s.n === 9 || !selectedStages || selectedStages.includes(s.n),
  );
  return (
    <div>
      <p className="text-xs text-slate-600">
        <strong className="text-sm text-slate-900">{stageLabel(stage)}</strong>
        {pic ? (
          <>
            {" "}• PIC <strong className="text-slate-800">{pic}</strong>
          </>
        ) : null}
        {vendor && stage >= 4 && stage <= 6 ? (
          <>
            {" "}• Vendor <strong className="text-slate-900">{vendor}</strong>
          </>
        ) : null}
      </p>
      {finishingChips.length > 0 && (
        <p className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
          <span className="font-bold tracking-wide text-slate-500 uppercase">
            Proses finishing{finishingChips.length > 1 ? ` (${finishingChips.length})` : ""}:
          </span>
          {finishingChips.map((c, i) => {
            const done = c.status === "selesai" || c.status === "lanjut";
            const running =
              !done &&
              c.status !== "rencana" &&
              finishingChips
                .slice(0, i)
                .every((x) => x.status === "selesai" || x.status === "lanjut");
            return (
              <span key={`${c.process}-${i}`} className="inline-flex items-center gap-1">
                {i > 0 && <span className="text-slate-400">→</span>}
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ${
                    done
                      ? "bg-emerald-100 text-emerald-900"
                      : running
                        ? "bg-orange-100 text-orange-900 ring-1 ring-orange-300"
                        : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {done ? "✓ " : ""}
                  {c.process}
                  {c.vendor ? (
                    <>
                      {" "}• Vendor <strong>{c.vendor}</strong>
                    </>
                  ) : null}
                </span>
              </span>
            );
          })}
          {finishingChips.some((c) => !c.vendor) && (
            <span className="text-slate-500">vendor ditentukan Koordinator Vendor</span>
          )}
        </p>
      )}
      <div
        className="mt-1.5 flex items-start"
        role="img"
        aria-label={`Tahapan terakhir: ${stageLabel(stage)}`}
      >
        {shown.map((s, i) => {
          const state = s.n < stage ? "lewat" : s.n === stage ? "aktif" : "berikutnya";
          return (
            <span key={s.key} className="flex min-w-0 flex-1 items-start last:flex-none">
              <span className="flex w-10 shrink-0 flex-col items-center gap-0.5 sm:w-12" title={s.label}>
                <span
                  className={`rounded-full ${
                    state === "aktif"
                      ? "h-3.5 w-3.5 bg-gradient-to-r from-[#f97316] to-[#ea580c] ring-2 ring-orange-200"
                      : state === "lewat"
                        ? "h-2.5 w-2.5 bg-emerald-500"
                        : "h-2.5 w-2.5 bg-slate-300"
                  }`}
                />
                <span
                  className={`text-center text-[10px] leading-tight ${
                    state === "aktif"
                      ? "font-bold text-orange-700"
                      : state === "lewat"
                        ? "font-semibold text-emerald-700"
                        : "font-semibold text-slate-400"
                  }`}
                >
                  {s.label}
                </span>
              </span>
              {i < shown.length - 1 && (
                <span
                  className={`mt-1.5 h-0.5 min-w-2 flex-1 rounded-full ${
                    s.n < stage ? "bg-emerald-500" : "bg-slate-200"
                  }`}
                />
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
