import { STAGE_LABEL, STAGE_STYLE } from "@/lib/data";
import type { StageStatus } from "@/lib/seed-data";
import { rupiah } from "@/lib/format";

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_10px_rgba(10,15,56,0.07)] ${className}`}>
      {children}
    </section>
  );
}

/** Kartu statistik berwarna (gaya ERP Blue, sedikit digelapkan): teks putih di atas gradien. */
const STAT_TONES: Record<string, string> = {
  blue: "bg-gradient-to-br from-[#172554] to-[#1e3a8a]",
  green: "bg-gradient-to-br from-[#14532d] to-[#166534]",
  orange: "bg-gradient-to-br from-[#9a3412] to-[#c2410c]",
  red: "bg-gradient-to-br from-[#7f1d1d] to-[#991b1b]",
};

export function StatCard({
  tone = "blue",
  label,
  value,
  sub,
}: {
  tone?: keyof typeof STAT_TONES;
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className={`rounded-2xl p-4 text-white shadow-[0_4px_14px_rgba(10,15,56,0.20)] sm:p-5 ${STAT_TONES[tone]}`}>
      <p className="text-xs font-semibold tracking-wide text-white/85 uppercase">{label}</p>
      {/* Angka mengecil otomatis di layar kecil (clamp mengikuti lebar layar),
          jadi nilai panjang tidak pernah keluar dari kartu di HP. */}
      <p className="mt-1 text-[clamp(1rem,5vw,1.875rem)] leading-tight font-bold break-words text-white">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-white/85">{sub}</p>}
    </div>
  );
}

export function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
    </div>
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-bold tracking-tight text-[#0a0f38]">{title}</h1>
      {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
    </div>
  );
}

export function StageBadge({ status }: { status: StageStatus }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${STAGE_STYLE[status]}`}>{STAGE_LABEL[status]}</span>
  );
}

export function PoStatusBadge({ status }: { status: string }) {
  const style =
    status === "terkirim"
      ? "bg-emerald-700 text-white"
      : status === "selesai"
        ? "bg-emerald-100 text-emerald-900"
        : "bg-amber-100 text-amber-900";
  const label = status === "terkirim" ? "Terkirim" : status === "selesai" ? "Selesai" : "Berjalan";
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${style}`}>{label}</span>;
}

export function Money({ value, className = "" }: { value: number; className?: string }) {
  return <span className={className}>{rupiah(value)}</span>;
}

export const inputCls =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-800 focus:ring-2 focus:ring-blue-800/20";

export const labelCls = "mb-1 block text-xs font-semibold tracking-wide text-slate-500 uppercase";

export const btnPrimary =
  "rounded-xl bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-50";

export const btnGhost =
  "rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-blue-100 hover:text-blue-900";

export function SubmitButton({ label }: { label: string }) {
  return (
    <button type="submit" className={btnPrimary}>
      {label}
    </button>
  );
}
