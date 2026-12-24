import { PIPELINE_STAGES, stageLabel } from "@/lib/pipeline";

/**
 * Penanda tahapan PO: segmen lewat berwarna hijau, tahapan aktif oranye
 * menonjol, berikutnya abu-abu. Dipakai daftar PO (ringkas) dan detail
 * PO (dengan label tiap tahap).
 *
 * variant "pantau" (halaman PO, Amir 2026-12-24): bahasa papan pantau —
 * "tahapan terakhir + PIC", bukan "pipeline 9 tahap / Tahap X/9".
 * Menu lain (antrean) tetap memakai bahasa pipeline.
 */
export function PipelineMarker({
  stage,
  holder,
  detailed = false,
  variant = "pipeline",
}: {
  stage: number;
  holder?: string;
  detailed?: boolean;
  variant?: "pipeline" | "pantau";
}) {
  const pantau = variant === "pantau";
  const pic = holder && holder !== "—" ? holder : "";
  return (
    <div>
      <div className="flex items-center gap-1" role="img" aria-label={pantau ? `Tahapan terakhir: ${stageLabel(stage)}` : `Tahap ${Math.min(stage, 9)} dari 9: ${stageLabel(stage)}`}>
        {PIPELINE_STAGES.map((s) => {
          const state = stage >= 10 || s.n < stage ? "lewat" : s.n === stage ? "aktif" : "berikutnya";
          return (
            <span key={s.key} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${s.n}. ${s.label}`}>
              <span
                className={`h-2 w-full rounded-full ${
                  state === "lewat"
                    ? "bg-emerald-500"
                    : state === "aktif"
                      ? "bg-gradient-to-r from-[#f97316] to-[#ea580c] ring-2 ring-orange-200"
                      : "bg-slate-200"
                }`}
              />
              {detailed && (
                <span
                  className={`hidden text-center text-[10px] leading-tight font-semibold sm:block ${
                    state === "aktif" ? "text-orange-700" : state === "lewat" ? "text-emerald-700" : "text-slate-400"
                  }`}
                >
                  {s.n}. {s.label}
                </span>
              )}
            </span>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {pantau ? (
          <>
            <strong className="text-slate-900">{stageLabel(stage)}</strong>
            {pic ? <> • PIC <strong className="text-slate-800">{pic}</strong></> : null}
          </>
        ) : (
          <>
            <strong className="text-slate-900">
              Tahap {Math.min(stage, 9)}/9 — {stageLabel(stage)}
            </strong>
            {holder ? <> • di tangan <strong className="text-slate-800">{holder}</strong></> : null}
          </>
        )}
      </p>
    </div>
  );
}
