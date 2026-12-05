import { STAGE_LABEL, STAGE_STYLE } from "@/lib/data";
import type { StageStatus } from "@/lib/seed-data";
import { rupiah } from "@/lib/format";

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-stone-200 bg-white p-5 shadow-sm ${className}`}>{children}</section>;
}

export function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-bold text-stone-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-stone-500">{sub}</p>}
    </div>
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-bold tracking-tight text-stone-900">{title}</h1>
      {sub && <p className="mt-1 text-sm text-stone-500">{sub}</p>}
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
  "w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500";

export const labelCls = "mb-1 block text-xs font-semibold tracking-wide text-stone-500 uppercase";

export const btnPrimary =
  "rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-700 disabled:opacity-50";

export const btnGhost =
  "rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100";

export function SubmitButton({ label }: { label: string }) {
  return (
    <button type="submit" className={btnPrimary}>
      {label}
    </button>
  );
}
