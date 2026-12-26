/**
 * Format tanggal/jam OperationKu — semua waktu kejadian ditampilkan
 * tanggal + jam:menit WIB (Amir 2026-12-24: "lengkapi log ini sampai
 * ke jam nya"). Tanggal murni bisnis (tanggal PO, harus selesai,
 * tanggal invoice) tetap tanggal saja.
 *
 * Nilai waktu kejadian disimpan sebagai ISO instant
 * (mis. "2026-12-23T21:19:10.964Z") di kolom teks *_at. Data lama yang
 * hanya tanggal ("2026-12-23") tetap ditampilkan tanggal saja — jam
 * tidak dikarang; panel melengkapinya dari riwayat kejadian bila ada.
 */

const WIB = "Asia/Jakarta";

export function rupiah(n: number): string {
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

/** Ukuran file bahasa awam: "850 KB", "2,4 MB" (koma desimal Indonesia). */
export function formatUkuranFile(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb).toLocaleString("id-ID")} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1).replace(".", ",")} MB`;
  return `${(mb / 1024).toFixed(2).replace(".", ",")} GB`;
}

/** Tanggal saja dd/mm/yyyy. Nilai berjam dikonversi ke tanggal WIB-nya. */
export function formatDate(iso: string): string {
  if (!iso) return "—";
  if (iso.includes("T")) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return wibParts(d).date;
  }
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function wibParts(d: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    date: `${get("day")}/${get("month")}/${get("year")}`,
    time: `${get("hour")}.${get("minute")}`,
  };
}

/**
 * Tanggal + jam WIB: "24/12/2026 04.19 WIB".
 * Nilai lama yang hanya tanggal ditampilkan tanggal saja (tanpa jam karangan).
 */
export function formatDateTimeWib(value: string | Date): string {
  if (!value) return "—";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "—";
    const p = wibParts(value);
    return `${p.date} ${p.time} WIB`;
  }
  if (!value.includes("T")) return formatDate(value);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return formatDate(value);
  const p = wibParts(d);
  return `${p.date} ${p.time} WIB`;
}

/** Stamp waktu kejadian sekarang (ISO instant) untuk kolom *_at. */
export function nowStampIso(): string {
  return new Date().toISOString();
}

/** Tanggal hari ini menurut WIB (server berjalan di UTC — jangan pakai tanggal server). */
export function todayIso(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: WIB,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Selisih hari antara dua tanggal YYYY-MM-DD (selesai - masuk). Nilai berjam dipotong tanggalnya. */
export function daysBetween(fromIso: string, toIso: string): number | null {
  if (!fromIso || !toIso) return null;
  const a = new Date(fromIso.slice(0, 10) + "T00:00:00");
  const b = new Date(toIso.slice(0, 10) + "T00:00:00");
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Berapa hari sudah berjalan sejak tanggal masuk sampai hari ini. */
export function daysSince(fromIso: string): number | null {
  if (!fromIso) return null;
  return daysBetween(fromIso, todayIso());
}

/**
 * Tampilkan waktu kejadian lengkap sampai jam. Nilai baru sudah berjam;
 * nilai lama hanya tanggal dilengkapi jam dari kejadian riwayat yang
 * cocok (eventIso = created_at kejadian itu) — hanya bila tanggalnya
 * berdekatan (≤1 hari, menoleransi selisih UTC/WIB data lama), supaya
 * kejadian pemetaan data contoh tidak mengarang jam untuk tanggal lama.
 */
export function formatStamp(value: string, eventIso?: string): string {
  if (!value) return "—";
  if (value.includes("T")) return formatDateTimeWib(value);
  if (eventIso) {
    const diff = daysBetween(value, eventIso.slice(0, 10));
    if (diff !== null && Math.abs(diff) <= 1) return formatDateTimeWib(eventIso);
  }
  return formatDate(value);
}
