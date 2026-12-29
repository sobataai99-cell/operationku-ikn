import type { ReactNode } from "react";
import { STAGE_LABEL, STAGE_STYLE } from "@/lib/data";
import type { StageStatus } from "@/lib/seed-data";
import { rupiah } from "@/lib/format";

/**
 * Komponen UI bersama — mengikuti standar ERP 4 Pilar (Amir 2026-12-18/21):
 * warna tegas tiap kartu (kepala card gradien solid bergiliran, kartu
 * statistik warna penuh), compact rapat supaya halaman tidak panjang,
 * filter otomatis satu baris, kepala halaman menempel saat scroll.
 */

const HEADER_GRADIENTS = [
  "bg-gradient-to-r from-[#1d4ed8] to-[#1e40af]", // biru
  "bg-gradient-to-r from-[#ea580c] to-[#c2410c]", // oranye
  "bg-gradient-to-r from-[#7c3aed] to-[#6d28d9]", // ungu
  "bg-gradient-to-r from-[#059669] to-[#047857]", // hijau
  "bg-gradient-to-r from-[#0891b2] to-[#0e7490]", // cyan
  "bg-gradient-to-r from-[#e11d48] to-[#be123c]", // rose
  "bg-gradient-to-r from-[#4f46e5] to-[#4338ca]", // indigo
  "bg-gradient-to-r from-[#d97706] to-[#b45309]", // amber
] as const;

function hashOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-slate-300 bg-white shadow-[0_2px_8px_rgba(15,23,42,0.12)] ${className}`}>
      {children}
    </section>
  );
}

/** Warna kepala kartu eksplisit (pratinjau); tanpa color = hash judul lama. */
const HEADER_COLORS = {
  blue: "bg-gradient-to-r from-[#1d4ed8] to-[#1e40af]",
  orange: "bg-gradient-to-r from-[#ea580c] to-[#f97316]",
  purple: "bg-gradient-to-r from-[#7c3aed] to-[#8b5cf6]",
  green: "bg-gradient-to-r from-[#16a34a] to-[#22c55e]",
  cyan: "bg-gradient-to-r from-[#0891b2] to-[#0e7490]",
  teal: "bg-gradient-to-r from-[#0f766e] to-[#14b8a6]",
  rose: "bg-gradient-to-r from-[#e11d48] to-[#be123c]",
  indigo: "bg-gradient-to-r from-[#4f46e5] to-[#4338ca]",
  amber: "bg-gradient-to-r from-[#d97706] to-[#b45309]",
} as const;

export function CardHeader({
  title,
  sub,
  action,
  color,
  gradient: gradientProp,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  /** Warna kepala eksplisit; kosong = hash judul lama, kartu lain tak berubah. */
  color?: keyof typeof HEADER_COLORS;
  /** Kelas gradien Tailwind eksplisit (alternatif color). */
  gradient?: string;
}) {
  const gradient =
    (color ? HEADER_COLORS[color] : undefined) ??
    gradientProp ??
    HEADER_GRADIENTS[hashOf(title) % HEADER_GRADIENTS.length];
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-white ${gradient}`}>
      <div className="min-w-0">
        <h2 className="text-sm font-bold tracking-tight">{title}</h2>
        {sub && <p className="text-xs text-white/85">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** Isi kartu di bawah CardHeader (atau kartu tanpa kepala). */
export function CardBody({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`px-4 py-3 ${className}`}>{children}</div>;
}

export function PageTitle({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
        {sub && <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/**
 * Kepala halaman menempel saat isi di-scroll (standar ERP, Amir
 * 2026-12-21): judul/panel filter/statistik tetap di atas. Di HP
 * menempel di bawah bar atas, di desktop di tepi atas. Latar mengikuti
 * latar halaman (#e8eef7) supaya isi di bawahnya tidak tembus.
 */
export const stickyTopCls =
  "sticky top-[65px] z-30 -mx-3 bg-[#e8eef7]/95 px-3 pt-2 pb-2 shadow-[0_10px_16px_-12px_rgba(15,23,42,0.35)] backdrop-blur max-lg:[&_h1]:text-base max-lg:[&>div:first-child_p]:hidden sm:-mx-[22px] sm:px-[22px] lg:top-0";

/**
 * Kepala + filter + card ringkasan menempel saat scroll di PC
 * (pratinjau 2026-12-25); di HP blok tidak menempel, hanya kepala
 * halaman compact yang menempel (stickyHeadCls) supaya tidak berlebihan.
 */
export const stickySummaryCls =
  "lg:sticky lg:top-0 lg:z-30 lg:-mx-[22px] lg:bg-[#e8eef7]/95 lg:px-[22px] lg:pt-2 lg:pb-3 lg:shadow-[0_10px_16px_-12px_rgba(15,23,42,0.35)] lg:backdrop-blur";
export const stickyHeadCls =
  "sticky top-[65px] z-30 -mx-3 bg-[#e8eef7]/95 px-3 pt-2 pb-2 shadow-[0_10px_16px_-12px_rgba(15,23,42,0.35)] backdrop-blur max-lg:[&_h1]:text-base max-lg:[&>div:first-child_p]:hidden sm:-mx-[22px] sm:px-[22px] lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none";

/**
 * Bar filter compact satu baris (standar ERP, Amir 2026-12-21): Cari,
 * filter khusus tiap menu, dan Reset sejajar dalam satu baris — di HP
 * satu baris geser samping, di desktop membungkus hanya bila banyak.
 */
export const filterBarCls =
  "mb-2 flex flex-nowrap items-end gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white px-2.5 py-2 lg:flex-wrap lg:px-3 [&>*]:shrink-0";

/** Tombol Reset bar filter: compact, sejajar tinggi isian filter. */
export const resetBtnCls =
  "inline-block rounded-lg bg-white px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50";

/**
 * Statistik di kepala sticky: desktop grid seperti semula, HP satu
 * baris geser samping — kartu kecil, keterangan bawah disembunyikan.
 */
export const stickyStatsCls =
  "flex gap-1.5 overflow-x-auto pb-0.5 lg:grid lg:gap-2 lg:overflow-visible lg:pb-0 [&>*]:min-w-[7.5rem] [&>*]:shrink-0 [&>*]:p-2.5 lg:[&>*]:min-w-0 lg:[&>*]:p-5 [&_p:nth-child(3)]:hidden lg:[&_p:nth-child(3)]:block";

/** Gradien kartu statistik warna penuh tegas (standar ERP). */
const STAT_TONES = {
  blue: "bg-gradient-to-br from-[#2563eb] to-[#1e3a8a]",
  green: "bg-gradient-to-br from-[#16a34a] to-[#14532d]",
  orange: "bg-gradient-to-br from-[#f97316] to-[#9a3412]",
  red: "bg-gradient-to-br from-[#e11d48] to-[#881337]",
  cyan: "bg-gradient-to-br from-[#0891b2] to-[#164e63]",
  purple: "bg-gradient-to-br from-[#9333ea] to-[#581c87]",
} as const;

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
    <div className={`rounded-xl p-4 text-white shadow-[0_4px_14px_rgba(15,23,42,0.25)] sm:p-5 ${STAT_TONES[tone]}`}>
      <p className="text-[11px] font-semibold tracking-wide text-white/85 uppercase">{label}</p>
      {/* Angka mengecil otomatis di layar kecil (clamp mengikuti lebar layar),
          jadi nilai panjang tidak pernah keluar dari kartu di HP. */}
      <p className="mt-0.5 text-[clamp(1rem,5vw,1.25rem)] leading-tight font-bold break-words tracking-tight text-white">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-white/85">{sub}</p>}
    </div>
  );
}

export function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-sm font-bold tracking-tight text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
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
    status === "batal"
      ? "bg-rose-700 text-white"
      : status === "terkirim"
        ? "bg-emerald-700 text-white"
        : status === "selesai"
          ? "bg-emerald-100 text-emerald-900"
          : "bg-amber-100 text-amber-900";
  const label =
    status === "batal" ? "BATAL" : status === "terkirim" ? "Terkirim" : status === "selesai" ? "Selesai" : "Berjalan";
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${style}`}>{label}</span>;
}

export function Money({ value, className = "" }: { value: number; className?: string }) {
  return <span className={`font-mono text-sm tabular-nums ${className}`}>{rupiah(value)}</span>;
}

export function Empty({ text }: { text: string }) {
  return <p className="px-4 py-6 text-center text-sm text-slate-400">{text}</p>;
}

/** Field formulir. Bintang merah pada label = wajib diisi. */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const required = label.trimEnd().endsWith("*");
  const text = required ? label.trimEnd().slice(0, -1).trimEnd() : label;
  return (
    <label className="block">
      <span className="mb-0.5 block text-[11px] font-bold tracking-wide text-slate-600 uppercase">
        {text}
        {required && <span className="text-rose-600"> *</span>}
      </span>
      {children}
      {hint && <span className="mt-0.5 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200";

export const labelCls = "mb-0.5 block text-[11px] font-bold tracking-wide text-slate-600 uppercase";

/** Tombol utama (gradien oranye, standar ERP). */
export const btnPrimary =
  "rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3.5 py-1.5 text-sm font-bold text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)] hover:from-[#ea580c] hover:to-[#c2410c] disabled:opacity-50";

/** Tombol sekunder compact (gaya tombol Reset ERP). */
export const btnGhost =
  "inline-block rounded-lg bg-white px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 disabled:opacity-50";

export function SubmitButton({ label }: { label: string }) {
  return (
    <button type="submit" className={btnPrimary}>
      {label}
    </button>
  );
}
