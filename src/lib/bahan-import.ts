import * as XLSX from "xlsx";

/**
 * Upload Data stok bahan dari Kledo (Amir 2026-12-25): bentuk sama
 * seperti Pesanan (PO)/Invoice Vendor — templat Excel/CSV + pratinjau.
 * Upload adalah POTRET SALDO POSISI: qty posisi yang disebut di file
 * diganti sesuai file (bukan ditambah), dinyatakan jelas di pop-up.
 * Posisi yang tidak disebut di file tidak diubah. Nama Bahan HARUS
 * dari master Bahan terdaftar (Amir 2026-12-25) — bahan belum
 * terdaftar tidak dibuatkan otomatis, barisnya bermasalah di
 * pratinjau dan diarahkan mendaftar dulu di Data Master › Bahan.
 * Satuan mengikuti master bahan, tidak ada kolom satuan.
 */

export type ParsedBahanRow = {
  line: number;
  bahan: string;
  sku: string;
  qty: number;
  hargaSatuan: number | null; // null = tidak diisi, rata-rata lama dipertahankan
  supplier: string;
  posisi: string; // Kirim ke Mana: "Gudang" atau nama vendor (boleh berawalan "Di Vendor ")
  tanggal: string; // yyyy-mm-dd atau ""
  problem: string;
};

export const BAHAN_TEMPLATE_HEADERS = [
  "Nama Bahan *",
  "SKU",
  "Qty *",
  "Harga Satuan",
  "Supplier",
  "Kirim ke Mana *",
  "Tanggal",
] as const;

const EXAMPLE_ROW = ["Duplek 350gr", "DUP-350", 1500, 2150, "", "Gudang", "2026-12-25"];

const KETERANGAN: string[][] = [
  ["Cara mengisi templat Stok Bahan OperationKu (sinkron manual Kledo)"],
  [""],
  ["1. Isi satu posisi stok per baris di sheet \"Data Stok Bahan\", mulai baris ke-3 (baris ke-2 contoh, otomatis dilewati)."],
  ["2. Kolom bertanda * WAJIB: Nama Bahan, Qty, Kirim ke Mana. SKU, Harga Satuan, Supplier, Tanggal boleh kosong."],
  ["3. PENTING: upload ini POTRET SALDO POSISI — qty posisi yang disebut diganti sesuai file, bukan ditambah. Posisi yang tidak disebut tidak diubah."],
  ["4. Nama Bahan HARUS bahan yang sudah terdaftar di Data Master › Bahan. Bahan belum terdaftar tidak dibuatkan otomatis — daftarkan dulu di Data Master › Bahan. Satuan mengikuti master bahan."],
  ["5. Pencocokan bahan memakai SKU bila terisi; bila SKU kosong, nama bahan harus persis sama dengan master."],
  ["6. Kirim ke Mana: \"Gudang\" atau nama vendor terdaftar (droplist), mis. Dasa AOP. Boleh juga ditulis \"Di Vendor Dasa AOP\"."],
  ["7. Qty angka saja boleh pemisah ribuan, boleh 0 untuk mengosongkan posisi. Harga Satuan rupiah per satuan; kosong = harga rata-rata lama dipertahankan. Tanggal yyyy-mm-dd atau dd/mm/yyyy."],
  ["8. Satu bahan + posisi yang sama tidak boleh muncul dua kali dalam satu file."],
  ["9. Unggah kembali lewat tombol Upload Data di halaman Daftar Bahan."],
];

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Droplist Kirim ke Mana (kolom F): Gudang + vendor terdaftar.
 * Daftar pilihan TIDAK ditulis langsung di formula1: Excel membatasi
 * daftar langsung maksimal 255 karakter — 34 vendor = 273 karakter,
 * file dianggap rusak dan di-repair (keluhan Amir 2026-12-25).
 * Pilihan ditaruh di sheet tersembunyi "Pilihan Kirim" dan formula1
 * merujuk range-nya, jadi berapa pun vendornya tetap aman.
 */
function injectDroplist(xlsx: Buffer, pilihanCount: number): Buffer {
  const dv =
    `<dataValidations count="1">` +
    `<dataValidation type="list" allowBlank="1" showDropDown="0" sqref="F2:F500">` +
    `<formula1>'Pilihan Kirim'!$A$1:$A$${pilihanCount}</formula1></dataValidation>` +
    `</dataValidations>`;
  let eocd = -1;
  for (let i = xlsx.length - 22; i >= 0; i--) {
    if (xlsx.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return xlsx;
  const count = xlsx.readUInt16LE(eocd + 10);
  let off = xlsx.readUInt32LE(eocd + 16);
  const entries: { name: string; data: Buffer }[] = [];
  for (let n = 0; n < count; n++) {
    const method = xlsx.readUInt16LE(off + 10);
    const compSize = xlsx.readUInt32LE(off + 20);
    const nameLen = xlsx.readUInt16LE(off + 28);
    const extraLen = xlsx.readUInt16LE(off + 30);
    const commentLen = xlsx.readUInt16LE(off + 32);
    const localOff = xlsx.readUInt32LE(off + 42);
    const name = xlsx.toString("utf8", off + 46, off + 46 + nameLen);
    const lNameLen = xlsx.readUInt16LE(localOff + 26);
    const lExtraLen = xlsx.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = xlsx.subarray(dataStart, dataStart + compSize);
    let data: Buffer;
    if (method === 0) data = Buffer.from(comp);
    else if (method === 8) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      data = require("node:zlib").inflateRawSync(comp) as Buffer;
    } else return xlsx;
    if (name === "xl/worksheets/sheet1.xml") {
      const xml = data.toString("utf8");
      if (!xml.includes("dataValidations")) {
        // Urutan skema worksheet: dataValidations sebelum ignoredErrors.
        data = Buffer.from(
          xml.includes("<ignoredErrors>")
            ? xml.replace("<ignoredErrors>", `${dv}<ignoredErrors>`)
            : xml.replace("</worksheet>", `${dv}</worksheet>`),
          "utf8",
        );
      }
    }
    entries.push({ name, data });
    off += 46 + nameLen + extraLen + commentLen;
  }
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let pos = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.data.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, e.data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(e.data.length, 20);
    central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(pos, 42);
    centrals.push(central, nameBuf);
    pos += 30 + nameBuf.length + e.data.length;
  }
  const centralSize = centrals.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(pos, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

export function buildBahanTemplateXlsx(vendorNames: string[] = []): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([[...BAHAN_TEMPLATE_HEADERS], EXAMPLE_ROW]);
  ws["!cols"] = [26, 14, 14, 16, 22, 24, 14].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws, "Data Stok Bahan");
  const ket = XLSX.utils.aoa_to_sheet(KETERANGAN);
  ket["!cols"] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, ket, "Keterangan");
  const pilihan = ["Gudang", ...vendorNames.map((v) => v.trim()).filter(Boolean)];
  const pil = XLSX.utils.aoa_to_sheet(pilihan.map((v) => [v]));
  XLSX.utils.book_append_sheet(wb, pil, "Pilihan Kirim");
  // Sheet pilihan disembunyikan; droplist kolom F merujuk range ini.
  wb.Workbook = {
    Sheets: wb.SheetNames.map((name) => ({ name, Hidden: name === "Pilihan Kirim" ? 1 : 0 })),
  };
  return injectDroplist(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer, pilihan.length);
}

export function buildBahanTemplateCsv(): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /["\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (
    "\uFEFFsep=;\r\n" +
    [BAHAN_TEMPLATE_HEADERS.join(";"), EXAMPLE_ROW.map(esc).join(";")].join("\r\n") +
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
  bahan: ["namabahan", "bahan", "material", "produk", "nama"],
  sku: ["sku", "kode", "kodebahan", "kodeproduk"],
  qty: ["qty", "jumlah", "stok", "saldo", "qtyonhand", "kuantitas"],
  hargaSatuan: ["hargasatuan", "hargapersatuan", "hargaratarata", "ratarata", "avgcost", "harga"],
  supplier: ["supplier", "pemasok", "namasupplier"],
  posisi: ["kirimkemana", "posisi", "gudangvendor", "vendor", "gudang", "lokasi", "warehouse", "tujuan"],
  tanggal: ["tanggal", "tgl", "tanggalmasuk", "tanggalstok"],
};

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const cellStr = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

function parseNumber(v: unknown): number | null {
  if (v === null || v === undefined || cellStr(v) === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : null;
  const s = String(v).replace(/[^0-9.,-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(/,(\d{1,2})$/, "");
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n) : null;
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

export function parseBahanFile(
  buffer: Buffer,
  fileName: string,
): { rows: ParsedBahanRow[]; contohDilewati: number; error?: string } {
  let aoa: unknown[][];
  try {
    if (/\.csv$/i.test(fileName)) {
      aoa = parseCsvText(buffer.toString("utf-8"));
    } else {
      const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
      const sheetName = wb.SheetNames.includes("Data Stok Bahan") ? "Data Stok Bahan" : wb.SheetNames[0];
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
  if (cols.bahan < 0 || cols.posisi < 0 || cols.qty < 0) {
    return {
      rows: [],
      contohDilewati: 0,
      error: "Judul kolom tidak dikenali. Pakai templat resmi: Nama Bahan, SKU, Qty, Harga Satuan, Supplier, Kirim ke Mana, Tanggal.",
    };
  }
  const get = (row: unknown[], key: string) => (cols[key] >= 0 ? row[cols[key]] : "");

  const rows: ParsedBahanRow[] = [];
  let contohDilewati = 0;
  for (let i = 1; i < aoa.length; i++) {
    const raw = aoa[i] ?? [];
    if (raw.every((c) => cellStr(c) === "")) continue;
    const bahan = cellStr(get(raw, "bahan"));
    const sku = cellStr(get(raw, "sku")).toUpperCase();
    const posisi = cellStr(get(raw, "posisi"));
    if (bahan === String(EXAMPLE_ROW[0]) && sku === String(EXAMPLE_ROW[1]) && posisi === String(EXAMPLE_ROW[5])) {
      contohDilewati++;
      continue;
    }
    const qty = parseNumber(get(raw, "qty"));
    const hargaSatuan = parseNumber(get(raw, "hargaSatuan"));
    const tanggal = parseDate(get(raw, "tanggal"));
    const problems: string[] = [];
    if (!bahan) problems.push("Nama Bahan kosong");
    if (!posisi) problems.push("Kirim ke Mana kosong");
    if (qty === null) problems.push("Qty tidak terbaca");
    else if (qty < 0) problems.push("Qty tidak boleh minus");
    if (cellStr(get(raw, "hargaSatuan")) !== "" && (hargaSatuan === null || hargaSatuan < 0))
      problems.push("Harga Satuan tidak terbaca");
    if (tanggal === null) problems.push("Tanggal tidak terbaca");
    rows.push({
      line: i + 1,
      bahan,
      sku,
      qty: qty ?? 0,
      hargaSatuan: cellStr(get(raw, "hargaSatuan")) === "" ? null : hargaSatuan,
      supplier: cellStr(get(raw, "supplier")),
      posisi,
      tanggal: tanggal ?? "",
      problem: problems.join("; "),
    });
  }
  return { rows, contohDilewati };
}
