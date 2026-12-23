import * as XLSX from "xlsx";

/**
 * Impor PO dari templat resmi aplikasi (keputusan Amir 2026-12-23):
 * unduh templat → lengkapi → unggah ulang → PO otomatis masuk.
 * Parser membaca persis format templat; pemetaan kolom lentur dari baris
 * judul tetap diterima sebagai cadangan (mis. ekspor Kledo).
 */

export type ParsedPoRow = {
  line: number; // nomor baris di file (1 = judul)
  id: string; // nomor PO
  kledoNo: string;
  customer: string;
  product: string;
  qty: number;
  unit: string;
  poDate: string; // yyyy-mm-dd atau ""
  dueDate: string;
  notes: string;
  problem: string; // "" bila siap
};

export const TEMPLATE_HEADERS = [
  "Nomor PO *",
  "No. Kledo",
  "Pelanggan *",
  "Produk *",
  "Jumlah *",
  "Satuan",
  "Tanggal PO",
  "Harus Selesai",
  "Catatan",
] as const;

const EXAMPLE_ROW = [
  "CONTOH-001",
  "SO-2026-130",
  "Toko Kopi Senja",
  "Box Kopi 250gr",
  1000,
  "box",
  "2026-12-23",
  "2027-01-05",
  "Baris contoh — hapus, atau biarkan (otomatis dilewati)",
];

const KETERANGAN: string[][] = [
  ["Cara mengisi templat PO OperationKu"],
  [""],
  ["1. Isi satu PO per baris di sheet \"Data PO\", mulai baris ke-3 (baris ke-2 adalah contoh)."],
  ["2. Kolom bertanda * WAJIB diisi: Nomor PO, Pelanggan, Produk, Jumlah."],
  ["3. Kolom tanpa tanda * boleh dikosongkan: No. Kledo, Satuan (bawaan: box), Tanggal PO (bawaan: hari ini), Harus Selesai, Catatan."],
  ["4. Nomor PO harus unik. PO yang nomornya sudah ada di aplikasi akan dilewati, tidak menimpa data lama."],
  ["5. Jumlah angka saja, boleh pakai pemisah ribuan (mis. 1.000)."],
  ["6. Tanggal format yyyy-mm-dd (mis. 2026-12-23) atau dd/mm/yyyy (mis. 23/12/2026)."],
  ["7. Sesudah dilengkapi, unggah file ini kembali lewat tombol Upload Data di halaman Pesanan (PO). PO yang benar otomatis masuk dengan status Berjalan."],
];

/** File templat Excel: sheet Data PO (judul + contoh) dan sheet Keterangan. */
export function buildTemplateXlsx(): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([[...TEMPLATE_HEADERS], EXAMPLE_ROW]);
  ws["!cols"] = [16, 14, 24, 24, 12, 10, 14, 14, 30].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws, "Data PO");
  const ket = XLSX.utils.aoa_to_sheet(KETERANGAN);
  ket["!cols"] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, ket, "Keterangan");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** Templat CSV yang sama isinya (judul + contoh), keterangan sebagai komentar tidak bisa — contoh sudah menjelaskan. */
export function buildTemplateCsv(): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [TEMPLATE_HEADERS.join(","), EXAMPLE_ROW.map(esc).join(",")].join("\r\n") + "\r\n";
}

const ALIASES: Record<string, string[]> = {
  id: ["nomorpo", "nopo", "po", "nomorpesanan"],
  kledoNo: ["nokledo", "kledo", "so", "nomorkledo", "nosalesorder", "salesorder"],
  customer: ["pelanggan", "customer", "namapelanggan", "pembeli"],
  product: ["produk", "barang", "namaproduk", "item"],
  qty: ["jumlah", "qty", "quantity", "kuantitas"],
  unit: ["satuan", "unit", "uom"],
  poDate: ["tanggalpo", "tanggal", "tglpo", "tanggalpesanan"],
  dueDate: ["harusselesai", "jatuhtempo", "deadline", "tanggalharusselesai", "tgharusselesai"],
  notes: ["catatan", "keterangan", "note", "notes"],
};

function normHeader(v: unknown): string {
  return String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function cellStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return isoOf(v);
  return String(v).trim();
}

function isoOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Terima yyyy-mm-dd, dd/mm/yyyy, dd-mm-yyyy, atau sel tanggal Excel. "" bila kosong, null bila tidak terbaca. */
function parseDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return isoOf(v);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Jumlah: angka, atau teks dengan pemisah ribuan 1.000 / 1,000. 0 bila tidak terbaca. */
function parseQty(v: unknown): number {
  if (typeof v === "number") {
    // CSV "1.500" (pemisah ribuan Indonesia) terbaca SheetJS sebagai 1,5.
    if (!Number.isInteger(v) && Number.isInteger(v * 1000)) return v * 1000;
    return Math.round(v);
  }
  const s = String(v ?? "").replace(/[.\s]/g, "").replace(/,(\d{1,2})$/, "");
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/**
 * Baca file .xlsx/.csv menjadi baris PO + masalah per baris.
 * Baris contoh templat (nomor PO diawali CONTOH) dan baris kosong dilewati diam-diam.
 */
export function parsePoFile(buffer: Buffer, fileName: string): { rows: ParsedPoRow[]; error?: string } {
  let aoa: unknown[][];
  try {
    const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
    const sheetName = wb.SheetNames.includes("Data PO") ? "Data PO" : wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    if (!ws) return { rows: [], error: "File tidak punya sheet data." };
    aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }) as unknown[][];
  } catch {
    return { rows: [], error: `File ${fileName} tidak terbaca. Pakai templat resmi (.xlsx atau .csv) lalu unggah ulang.` };
  }
  if (aoa.length === 0) return { rows: [], error: "File kosong." };

  const header = (aoa[0] ?? []).map(normHeader);
  const col: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(ALIASES)) {
    const idx = header.findIndex((h) => aliases.includes(h));
    if (idx >= 0) col[field] = idx;
  }
  const missing = ["id", "customer", "product", "qty"].filter((f) => col[f] === undefined);
  if (missing.length > 0) {
    return {
      rows: [],
      error: "Kolom wajib tidak ditemukan di baris judul. Unduh templat resmi, lengkapi, lalu unggah ulang.",
    };
  }
  const get = (row: unknown[], field: string) => (col[field] === undefined ? "" : row[col[field]]);

  const rows: ParsedPoRow[] = [];
  for (let i = 1; i < aoa.length; i++) {
    const raw = aoa[i] ?? [];
    if (raw.every((c) => cellStr(c) === "")) continue;
    const id = cellStr(get(raw, "id"));
    if (/^contoh/i.test(id)) continue; // baris contoh templat
    const customer = cellStr(get(raw, "customer"));
    const product = cellStr(get(raw, "product"));
    const qty = parseQty(get(raw, "qty"));
    const poDate = parseDate(get(raw, "poDate"));
    const dueDate = parseDate(get(raw, "dueDate"));
    const problems: string[] = [];
    if (!id) problems.push("Nomor PO kosong");
    if (!customer) problems.push("Pelanggan kosong");
    if (!product) problems.push("Produk kosong");
    if (qty <= 0) problems.push("Jumlah kosong/tidak terbaca");
    if (poDate === null) problems.push("Tanggal PO tidak terbaca");
    if (dueDate === null) problems.push("Harus Selesai tidak terbaca");
    rows.push({
      line: i + 1,
      id,
      kledoNo: cellStr(get(raw, "kledoNo")),
      customer,
      product,
      qty,
      unit: cellStr(get(raw, "unit")) || "box",
      poDate: poDate ?? "",
      dueDate: dueDate ?? "",
      notes: cellStr(get(raw, "notes")),
      problem: problems.join("; "),
    });
  }
  return { rows };
}
