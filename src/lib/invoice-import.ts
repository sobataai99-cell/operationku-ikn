import * as XLSX from "xlsx";

/**
 * Impor Invoice Vendor dari templat resmi (Amir 2026-12-24): tombol
 * Upload Data oranye seperti PO, karena invoice resmi ada di Kledo —
 * OperationKu mencatat/menyamakan nomor + nilai untuk Register HPP
 * dan Vendor History. Nomor invoice sama dilewati, tidak dobel.
 */

export type ParsedInvoiceRow = {
  line: number;
  invoiceNo: string;
  vendor: string;
  poRef: string; // nomor PO atau SO Kledo terkait
  process: string;
  amount: number;
  date: string;
  problem: string;
};

export const INVOICE_TEMPLATE_HEADERS = [
  "No. Invoice Vendor *",
  "Vendor *",
  "PO/SO Terkait *",
  "Proses",
  "Nilai *",
  "Tanggal",
] as const;

const EXAMPLE_ROW = ["INV-VND-001", "Dasa AOP", "SO-2026-130", "Cetak", 1500000, "2026-12-24"];

const KETERANGAN: string[][] = [
  ["Cara mengisi templat Invoice Vendor OperationKu"],
  [""],
  ["1. Isi satu invoice vendor per baris di sheet \"Data Invoice Vendor\", mulai baris ke-3 (baris ke-2 contoh, otomatis dilewati)."],
  ["2. Kolom bertanda * WAJIB: No. Invoice Vendor, Vendor, PO/SO Terkait, Nilai."],
  ["3. Vendor ditulis persis nama vendor terdaftar. PO/SO Terkait boleh nomor PO atau nomor SO Kledo."],
  ["4. Proses mis. Cetak, Laminating Doff, Pond — mengisi komponen proses Register HPP."],
  ["5. Nilai angka rupiah saja, boleh pemisah ribuan. Tanggal yyyy-mm-dd atau dd/mm/yyyy."],
  ["6. Nomor invoice yang sudah tercatat dilewati (tidak dobel). Invoice resmi tetap di Kledo."],
  ["7. Unggah kembali lewat tombol Upload Data di halaman Invoice Vendor."],
];

export function buildInvoiceTemplateXlsx(): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([[...INVOICE_TEMPLATE_HEADERS], EXAMPLE_ROW]);
  ws["!cols"] = [22, 24, 18, 20, 16, 14].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws, "Data Invoice Vendor");
  const ket = XLSX.utils.aoa_to_sheet(KETERANGAN);
  ket["!cols"] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, ket, "Keterangan");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function buildInvoiceTemplateCsv(): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /["\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (
    "\uFEFFsep=;\r\n" +
    [INVOICE_TEMPLATE_HEADERS.join(";"), EXAMPLE_ROW.map(esc).join(";")].join("\r\n") +
    "\r\n"
  );
}

function parseCsvText(text: string): unknown[][] {
  let body = text.replace(/^\uFEFF/, "");
  let sep: string | null = null;
  const sepLine = body.match(/^sep=(.)\r?\n/i);
  if (sepLine) {
    sep = sepLine[1];
    body = body.slice(sepLine[0].length);
  }
  if (!sep) {
    const firstLine = body.split(/\r?\n/, 1)[0] ?? "";
    sep = (firstLine.match(/;/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? ";" : ",";
  }
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inQuotes) {
      if (ch === '"') {
        if (body[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      row.push(cell); cell = ""; rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

const ALIASES: Record<string, string[]> = {
  invoiceNo: ["noinvoicevendor", "invoicevendor", "noinvoice", "nomorinvoice", "invoice"],
  vendor: ["vendor", "namavendor", "pemasok", "supplier"],
  poRef: ["posoterkait", "po", "so", "nomorpo", "nokledo", "salesorder"],
  process: ["proses", "pekerjaan", "jenisproses"],
  amount: ["nilai", "jumlah", "total", "nominal", "amount"],
  date: ["tanggal", "tgl", "tanggalinvoice"],
};

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const cellStr = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

function parseAmount(v: unknown): number {
  if (typeof v === "number") return Math.round(v);
  const s = String(v ?? "").replace(/[^0-9.,-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(/,(\d{1,2})$/, "");
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function parseDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export function parseInvoiceFile(
  buffer: Buffer,
  fileName: string,
): { rows: ParsedInvoiceRow[]; contohDilewati: number; error?: string } {
  let aoa: unknown[][];
  try {
    if (/\.csv$/i.test(fileName)) {
      aoa = parseCsvText(buffer.toString("utf-8"));
    } else {
      const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
      const sheetName = wb.SheetNames.includes("Data Invoice Vendor") ? "Data Invoice Vendor" : wb.SheetNames[0];
      const ws = wb.Sheets[sheetName];
      if (!ws) return { rows: [], contohDilewati: 0, error: "File tidak punya sheet data." };
      aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }) as unknown[][];
    }
  } catch {
    return { rows: [], contohDilewati: 0, error: `File ${fileName} tidak terbaca. Pakai templat resmi (.xlsx atau .csv).` };
  }
  if (aoa.length === 0) return { rows: [], contohDilewati: 0, error: "File kosong." };

  const header = (aoa[0] ?? []).map(norm);
  const col = (key: string) => header.findIndex((h) => ALIASES[key].includes(h));
  const cols = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, col(k)]));
  if (cols.invoiceNo < 0 || cols.vendor < 0 || cols.poRef < 0 || cols.amount < 0) {
    return {
      rows: [],
      contohDilewati: 0,
      error: "Judul kolom tidak dikenali. Pakai templat resmi: No. Invoice Vendor, Vendor, PO/SO Terkait, Proses, Nilai, Tanggal.",
    };
  }
  const get = (row: unknown[], key: string) => (cols[key] >= 0 ? row[cols[key]] : "");

  const rows: ParsedInvoiceRow[] = [];
  let contohDilewati = 0;
  for (let i = 1; i < aoa.length; i++) {
    const raw = aoa[i] ?? [];
    if (raw.every((c) => cellStr(c) === "")) continue;
    const invoiceNo = cellStr(get(raw, "invoiceNo"));
    if (invoiceNo === String(EXAMPLE_ROW[0]) && cellStr(get(raw, "poRef")) === String(EXAMPLE_ROW[2])) {
      contohDilewati++;
      continue;
    }
    const amount = parseAmount(get(raw, "amount"));
    const date = parseDate(get(raw, "date"));
    const problems: string[] = [];
    if (!invoiceNo) problems.push("No. Invoice Vendor kosong");
    if (!cellStr(get(raw, "vendor"))) problems.push("Vendor kosong");
    if (!cellStr(get(raw, "poRef"))) problems.push("PO/SO Terkait kosong");
    if (amount <= 0) problems.push("Nilai tidak terbaca");
    if (date === null) problems.push("Tanggal tidak terbaca");
    rows.push({
      line: i + 1,
      invoiceNo,
      vendor: cellStr(get(raw, "vendor")),
      poRef: cellStr(get(raw, "poRef")),
      process: cellStr(get(raw, "process")),
      amount,
      date: date ?? "",
      problem: problems.join("; "),
    });
  }
  return { rows, contohDilewati };
}
