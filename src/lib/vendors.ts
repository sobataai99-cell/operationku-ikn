/**
 * Data master vendor & proses IKN — disalin dari daftar sementara yang
 * dikirim Amir 2026-12-05 (19 jenis proses, 34 vendor unik,
 * 66 hubungan proses-vendor). Ejaan "Laminasi Efload" dan "Steaching"
 * ditulis persis seperti daftar aslinya; perbaikannya cukup sekali
 * di Data Master. Kelompok tiap proses (Cetak/Finishing Cetak/Pond/
 * Perakitan/Lainnya) ada di kolom processes.kelompok — Lem Box, Lem
 * Samping, Lem Hangtag, Lem Manual, Vendor Packing berkelompok
 * Perakitan (sesudah Pond), Steaching bawaan Finishing Cetak.
 *
 * Bintang 5: Dasa AOP (Cetak) dan Dasa 157 (Laminating Glossy,
 * Laminating Doff, UV Varnish, Pond).
 */

export const PROCESSES: string[] = [
  "Cetak",
  "Laminasi Efload",
  "Laminating Glossy",
  "Laminating Doff",
  "Laminating Metalize",
  "Hotprint",
  "Spot UV",
  "UV Varnish",
  "Pond",
  "Microembos",
  "Steaching",
  "Lem Samping",
  "Lem Box",
  "Lem Hangtag",
  "Lem Manual",
  "Vendor Packing",
  "Rajang",
  "Potong Mika",
  "Pengerajin Pisau",
];

/** [nama proses, daftar vendor; nama diawali "★ " bila bintang 5] */
export const VENDOR_PROCESS_MAP: [string, string[]][] = [
  ["Cetak", ["MMM", "Jaya Madinah", "CMS", "Tama", "★ Dasa AOP", "Pak Jito", "Win", "Bobby", "Cipta", "Asti"]],
  ["Laminasi Efload", ["Golden", "Panen"]],
  ["Laminating Glossy", ["Golden", "Pelangi", "Mulya", "★ Dasa 157", "Pak Sabar", "Globalindo"]],
  ["Laminating Doff", ["Golden", "Pelangi", "Mulya", "★ Dasa 157", "Pak Sabar", "Globalindo"]],
  ["Laminating Metalize", ["Pelangi", "Mulya"]],
  ["Hotprint", ["Golden", "Pelangi", "Pak Jumadi", "Kevin"]],
  ["Spot UV", ["Golden", "Pelangi", "Pak Sabar", "Kevin"]],
  ["UV Varnish", ["Golden", "★ Dasa 157", "Globalindo", "Pak Saiful"]],
  ["Pond", ["Golden", "Pelangi", "MMM", "★ Dasa 157", "Angkasa", "Busum", "Panen", "Pak Sis", "Jagiran", "Pak Jumadi"]],
  ["Microembos", ["Pelangi"]],
  ["Steaching", ["MMM"]],
  ["Lem Samping", ["Angkasa", "Bu Endang"]],
  ["Lem Box", ["Busum", "Bu Endang"]],
  ["Lem Hangtag", ["Pak Wasis"]],
  ["Lem Manual", ["Pak Inung", "Suryati", "Hafid", "Surono", "Pendik"]],
  ["Vendor Packing", ["Bu Endang"]],
  ["Rajang", ["Jagiran"]],
  ["Potong Mika", ["Djumiran"]],
  ["Pengerajin Pisau", ["Jagiran", "Pak Wayan", "Pak Ketut"]],
];

export function vendorName(entry: string): string {
  return entry.replace(/^★ /, "");
}

export function isStarred(entry: string): boolean {
  return entry.startsWith("★ ");
}

/** Daftar vendor unik (34 nama), urut abjad. */
export function uniqueVendors(): string[] {
  const set = new Set<string>();
  for (const [, list] of VENDOR_PROCESS_MAP) {
    for (const v of list) set.add(vendorName(v));
  }
  return [...set].sort((a, b) => a.localeCompare(b, "id"));
}

/** Apakah vendor ini berbintang 5 untuk proses tersebut? */
export function starredFor(processName: string, vendor: string): boolean {
  const row = VENDOR_PROCESS_MAP.find(([p]) => p === processName);
  if (!row) return false;
  return row[1].some((v) => vendorName(v) === vendor && isStarred(v));
}

export const VENDOR_COUNT = 34;
export const PROCESS_COUNT = 19;
export const LINK_COUNT = 66;
