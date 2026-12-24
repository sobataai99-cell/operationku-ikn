import { Fragment } from "react";
import { PIPELINE_STAGES, stageLabel } from "@/lib/pipeline";

/**
 * Penanda rangkaian tahapan papan pantau persis pratinjau (Amir
 * 2026-12-25): PO & Cek Bahan SATU titik awal (label dua baris
 * "PO & / Cek Bahan"; bila Cek Bahan tidak dicentang titiknya "PO"
 * saja) → Desain → Cetak → Finishing → Pond → QC & Packing →
 * Pengiriman → Selesai = 8 titik bila lengkap. Hanya tahapan yang
 * dicentang sejak PO yang tampil. Label utuh membungkus terkendali
 * dua baris, titik aktif lebih besar dengan ring oranye, tiap titik
 * berbobot flex sesuai panjang labelnya. Judul tahapan Finishing
 * menyebut proses yang berjalan; vendor tetap terpantau; kepingan
 * Finishing berbingkai putih/hijau/oranye + ring.
 */

const WEIGHT: Record<number, number> = {
  1: 0.65, // PO saja (Cek Bahan tidak dicentang)
  2: 1.3, // PO & Cek Bahan
  3: 0.85, // Desain
  4: 0.75, // Cetak
  5: 1.25, // Finishing
  6: 0.65, // Pond
  7: 1.05, // QC & Packing
  8: 1.45, // Pengiriman
  9: 0.95, // Selesai
};

const LABEL_LINES: Record<number, string[]> = {
  7: ["QC &", "Packing"],
};

export function PipelineMarker({
  stage,
  holder,
  detailed = false,
  variant = "pantau",
  vendor = "",
  finishingChips = [],
  selectedStages,
  estimasiBahan = "",
  sederhana = false,
}: {
  stage: number;
  holder?: string;
  detailed?: boolean;
  variant?: "pipeline" | "pantau";
  vendor?: string;
  finishingChips?: { process: string; vendor: string; status: string }[];
  /** Nomor tahapan 2-8 yang dilalui; kosong/undefined = lengkap. */
  selectedStages?: number[];
  /** Kotak biru estimasi bahan dari BOM; kosong = tidak tampil. */
  estimasiBahan?: string;
  /** Bentuk live halaman Pesanan (PO) (Amir 2026-12-25 jangan diotak-atik):
   * judul tahapan polos, kepingan finishing teks polos, tanpa kotak
   * estimasi. Perbaikan yang dipertahankan hanya PO & Cek Bahan satu
   * titik + label utuh. Menu lain tetap bentuk pratinjau. */
  sederhana?: boolean;
}) {
  void variant;
  void detailed;
  const pic = holder && holder !== "—" ? holder : "";
  const selected = selectedStages ?? PIPELINE_STAGES.filter((s) => s.n >= 2 && s.n <= 8).map((s) => s.n);
  const cekBahan = selected.includes(2);

  type Point = { key: string; n: number; lines: string[]; title: string; weight: number };
  const points: Point[] = [
    cekBahan
      ? { key: "po-cek-bahan", n: 2, lines: ["PO &", "Cek Bahan"], title: "PO & Cek Bahan", weight: WEIGHT[2] }
      : { key: "po", n: 1, lines: ["PO"], title: "PO", weight: WEIGHT[1] },
    ...PIPELINE_STAGES.filter((s) => s.n >= 3 && s.n <= 8 && selected.includes(s.n)).map((s) => ({
      key: s.key,
      n: s.n,
      lines: LABEL_LINES[s.n] ?? [s.label],
      title: s.label,
      weight: WEIGHT[s.n],
    })),
    { key: "selesai", n: 9, lines: ["Selesai"], title: "Selesai", weight: WEIGHT[9] },
  ];
  const pointState = (p: Point): "lewat" | "aktif" | "berikutnya" => {
    if (p.n === 1 || p.n === 2) return stage <= 2 ? "aktif" : "lewat";
    return p.n < stage ? "lewat" : p.n === stage ? "aktif" : "berikutnya";
  };

  const chipState = finishingChips.map((c, i) => {
    const done = c.status === "selesai" || c.status === "lanjut";
    const running =
      !done &&
      c.status !== "rencana" &&
      finishingChips.slice(0, i).every((x) => x.status === "selesai" || x.status === "lanjut");
    return done ? "done" : running ? "now" : "wait";
  });
  const prosesBerjalan =
    stage === 5
      ? (finishingChips[chipState.indexOf("now")]?.process ??
        finishingChips.find((c) => c.status !== "selesai" && c.status !== "lanjut")?.process ??
        "")
      : "";
  const judul =
    stage <= 2
      ? cekBahan
        ? "PO & Cek Bahan"
        : "PO"
      : !sederhana && stage === 5 && prosesBerjalan
        ? `Finishing — ${prosesBerjalan}`
        : stageLabel(stage);

  return (
    <div>
      <p className="text-[14.5px] leading-snug font-extrabold text-slate-900">
        {judul}
        {pic ? (
          <>
            {" "}• <span className="font-bold text-[#1e40af]">PIC {pic}</span>
          </>
        ) : null}
      </p>
      {vendor && stage >= 4 && stage <= 6 && (
        <p className="mt-px text-[12.5px] text-slate-600">
          Vendor <strong className="text-slate-900">{vendor}</strong>
        </p>
      )}
      {!sederhana && estimasiBahan && (
        <p className="mt-[5px] w-fit max-w-full rounded-lg border border-blue-200 bg-blue-50 px-[9px] py-1.5 text-[12.5px] text-slate-700">
          <strong>Estimasi bahan:</strong> {estimasiBahan}
        </p>
      )}
      {finishingChips.length > 0 && (
        <p className="mt-[7px] flex flex-wrap items-center gap-1.5 text-[11.5px]">
          <span className="text-[11px] font-extrabold tracking-wide text-slate-500 uppercase max-[820px]:basis-full">
            Proses finishing{finishingChips.length > 1 ? ` (${finishingChips.length})` : ""}:
          </span>
          {finishingChips.map((c, i) => {
            const state = chipState[i];
            return (
              <span key={`${c.process}-${i}`} className="inline-flex max-w-full items-center gap-1.5">
                {i > 0 && <span className="text-slate-300">→</span>}
                <span
                  className={
                    sederhana
                      ? `max-w-full leading-[1.3] font-bold break-words ${
                          state === "done" ? "text-[#15803d]" : state === "now" ? "text-[#c2410c]" : "text-slate-400"
                        }`
                      : `max-w-full rounded-full border-[1.5px] px-2.5 py-[3px] leading-[1.3] font-bold break-words ${
                          state === "done"
                            ? "border-[#16a34a] bg-[#f0fdf4] text-[#15803d]"
                            : state === "now"
                              ? "border-[#ea580c] bg-[#fff7ed] text-[#c2410c] shadow-[0_0_0_3px_rgba(249,115,22,0.18)]"
                              : "border-slate-300 bg-white text-slate-400"
                        }`
                  }
                >
                  {state === "done" ? "✓ " : ""}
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
            <span className="text-[11.5px] text-slate-400">vendor ditentukan Koordinator Vendor</span>
          )}
        </p>
      )}
      <div
        className="mt-2 flex w-full items-start"
        role="img"
        aria-label={`Tahapan terakhir: ${judul}`}
      >
        {points.map((p, i) => {
          const state = pointState(p);
          return (
            <Fragment key={p.key}>
              <span
                className="flex min-w-0 flex-col items-center"
                style={{ flexGrow: p.weight, flexBasis: 0 }}
                title={p.title}
              >
                <span
                  className={`shrink-0 rounded-full border-2 ${
                    state === "aktif"
                      ? "h-[19px] w-[19px] border-[#ea580c] bg-[#f97316] shadow-[0_0_0_4px_rgba(249,115,22,0.22)]"
                      : state === "lewat"
                        ? "mt-0.5 h-[15px] w-[15px] border-[#16a34a] bg-[#16a34a]"
                        : "mt-0.5 h-[15px] w-[15px] border-slate-300 bg-slate-200"
                  }`}
                />
                <span
                  className={`mt-[3px] min-h-[22px] w-full text-center leading-[1.15] break-words ${
                    state === "aktif"
                      ? "text-[10.5px] font-extrabold text-[#ea580c] max-[820px]:text-[9px]"
                      : state === "lewat"
                        ? "text-[9.5px] font-bold text-[#15803d] max-[820px]:text-[8.5px]"
                        : "text-[9.5px] font-semibold text-slate-400 max-[820px]:text-[8.5px]"
                  }`}
                >
                  {p.lines.map((line, j) => (
                    <span key={j} className="block">
                      {line}
                    </span>
                  ))}
                </span>
              </span>
              {i < points.length - 1 && (
                <span
                  className={`mt-[7px] h-[3px] min-w-1 shrink basis-3 rounded-full ${
                    state === "lewat" ? "bg-[#16a34a]" : "bg-slate-200"
                  }`}
                />
              )}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
