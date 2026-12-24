import { PIPELINE_STAGES, stageLabel } from "@/lib/pipeline";

/**
 * Penanda rangkaian tahapan papan pantau (Amir 2026-12-24):
 * PO → Cek Bahan → Desain → Cetak → Finishing → Pond → QC & Packing →
 * Pengiriman → Selesai. Tahapan aktif oranye menonjol, lewat hijau.
 * Keterangan tahapan bold + PIC; vendor yang mengerjakan terpantau
 * sebagai Vendor <b>nama</b>; kepingan Finishing tampil berurutan.
 */
export function PipelineMarker({
  stage,
  holder,
  detailed = false,
  variant = "pantau",
  vendor = "",
  finishingChips = [],
}: {
  stage: number;
  holder?: string;
  detailed?: boolean;
  variant?: "pipeline" | "pantau";
  vendor?: string;
  finishingChips?: { process: string; vendor: string; status: string }[];
}) {
  void variant;
  const pic = holder && holder !== "—" ? holder : "";
  return (
    <div>
      <div
        className="flex items-center gap-1"
        role="img"
        aria-label={`Tahapan terakhir: ${stageLabel(stage)}`}
      >
        {PIPELINE_STAGES.map((s) => {
          const state = s.n < stage ? "lewat" : s.n === stage ? "aktif" : "berikutnya";
          return (
            <span key={s.key} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={s.label}>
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
                  {s.label}
                </span>
              )}
            </span>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-slate-600">
        <strong className="text-slate-900">{stageLabel(stage)}</strong>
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
      {finishingChips.length > 0 && stage >= 5 && (
        <p className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
          {finishingChips.map((c, i) => {
            const done = c.status === "selesai" || c.status === "lanjut";
            const running = !done && finishingChips.slice(0, i).every((x) => x.status === "selesai" || x.status === "lanjut");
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
                  {c.process} • Vendor <strong>{c.vendor}</strong>
                </span>
              </span>
            );
          })}
        </p>
      )}
    </div>
  );
}
