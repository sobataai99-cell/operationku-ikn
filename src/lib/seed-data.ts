/**
 * Data contoh awal OperationKu IKN.
 *
 * Dipakai dua arah:
 * 1. Sebagai fallback halaman bila DATABASE_URL belum diisi (pola SuperTim),
 *    supaya `npm run build` berhasil tanpa Neon.
 * 2. Sebagai isi `src/db/seed.ts` untuk mengisi database Neon.
 *
 * SEMUA angka di sini contoh awal dari blueprint, BUKAN data asli IKN.
 * Contoh alur blueprint: kertas 1 rim -> Cetak 2 hari -> Laminasi 2 hari
 * -> Pond -> perakitan lem -> QC -> kirim.
 */

export type StageStatus =
  | "belum_vendor"
  | "dikirim"
  | "diterima"
  | "dikerjakan"
  | "selesai"
  | "lanjut"
  | "batal";
export type PoStatus = "berjalan" | "selesai" | "terkirim" | "batal";

export type MaterialSeed = {
  sku: string;
  name: string;
  unit: string;
  qtyOnHand: number;
  avgCost: number;
  totalValue: number;
};

export type MovementSeed = {
  materialSku: string;
  type: "masuk" | "pakai";
  qty: number;
  unitCost: number;
  avgBefore: number;
  avgAfter: number;
  qtyBefore: number;
  qtyAfter: number;
  poId: string;
  date: string;
  note: string;
};

export type ConsignmentSeed = {
  materialSku: string;
  vendor: string;
  qtyTitip: number;
  qtyTerpakai: number;
  date: string;
  note: string;
};

export type PoSeed = {
  id: string;
  kledoNo: string;
  customer: string;
  product: string;
  qty: number;
  unit: string;
  poDate: string;
  dueDate: string;
  shipDate: string;
  status: PoStatus;
  notes: string;
};

export type StageSeed = {
  poId: string;
  seq: number;
  process: string;
  vendor: string;
  status: StageStatus;
  dateIn: string;
  dateOut: string;
  qtyIn: number;
  qtyDone: number;
  qtyReject: number;
  note: string;
  vendorNote: string;
};

export type UsageSeed = {
  poId: string;
  materialSku: string;
  vendor: string;
  qty: number;
  unitCost: number;
  note: string;
};

export type InvoiceSeed = {
  invoiceNo: string;
  vendor: string;
  poId: string;
  stageSeq: number;
  date: string;
  amount: number;
  status: "belum" | "lunas";
  note: string;
};

export type HppSeed = { poId: string; shippingCost: number; otherCost: number; note: string };

export const COMPANY = { id: "IKN", name: "IKN — Percetakan Box", domain: "operationku-ikn.vercel.app" };

/**
 * Duplek 350gr — bukti sistem average (lihat src/lib/average.ts):
 *   masuk 1000 lembar @ Rp100 -> stok 1000, rata-rata Rp100
 *   masuk 1000 lembar @ Rp200 -> stok 2000, rata-rata Rp150
 *   dipakai 1000 (PO-001) + 500 (PO-002) -> stok 500, rata-rata tetap Rp150
 */
export const MATERIALS: MaterialSeed[] = [
  { sku: "DUPLEK-350", name: "Duplek 350gr", unit: "lembar", qtyOnHand: 500, avgCost: 150, totalValue: 75_000 },
  { sku: "IVORY-310", name: "Karton Ivory 310gr", unit: "lembar", qtyOnHand: 2000, avgCost: 500, totalValue: 1_000_000 },
  { sku: "MIKA-025", name: "Mika Bening 0,25mm", unit: "lembar", qtyOnHand: 500, avgCost: 2000, totalValue: 1_000_000 },
];

export const MOVEMENTS: MovementSeed[] = [
  { materialSku: "DUPLEK-350", type: "masuk", qty: 1000, unitCost: 100, avgBefore: 0, avgAfter: 100, qtyBefore: 0, qtyAfter: 1000, poId: "", date: "2026-11-20", note: "Pembelian awal — Kledo" },
  { materialSku: "DUPLEK-350", type: "masuk", qty: 1000, unitCost: 200, avgBefore: 100, avgAfter: 150, qtyBefore: 1000, qtyAfter: 2000, poId: "", date: "2026-11-28", note: "Pembelian kedua — Kledo" },
  { materialSku: "DUPLEK-350", type: "pakai", qty: 1000, unitCost: 150, avgBefore: 150, avgAfter: 150, qtyBefore: 2000, qtyAfter: 1000, poId: "PO-2026-001", date: "2026-12-01", note: "Dipakai PO-001 di Dasa AOP" },
  { materialSku: "DUPLEK-350", type: "pakai", qty: 500, unitCost: 150, avgBefore: 150, avgAfter: 150, qtyBefore: 1000, qtyAfter: 500, poId: "PO-2026-002", date: "2026-12-03", note: "Dipakai PO-002 di MMM" },
  { materialSku: "IVORY-310", type: "masuk", qty: 2000, unitCost: 500, avgBefore: 0, avgAfter: 500, qtyBefore: 0, qtyAfter: 2000, poId: "", date: "2026-12-02", note: "Pembelian awal — Kledo" },
  { materialSku: "MIKA-025", type: "masuk", qty: 500, unitCost: 2000, avgBefore: 0, avgAfter: 2000, qtyBefore: 0, qtyAfter: 500, poId: "", date: "2026-12-02", note: "Pembelian awal — Kledo" },
];

export const CONSIGNMENTS: ConsignmentSeed[] = [
  { materialSku: "DUPLEK-350", vendor: "Dasa AOP", qtyTitip: 1500, qtyTerpakai: 1500, date: "2026-11-29", note: "Titip untuk PO-001 dan PO-002" },
  { materialSku: "DUPLEK-350", vendor: "MMM", qtyTitip: 500, qtyTerpakai: 0, date: "2026-11-21", note: "Sisa titipan, siap dipakai PO berikutnya" },
  { materialSku: "IVORY-310", vendor: "Jaya Madinah", qtyTitip: 2000, qtyTerpakai: 0, date: "2026-12-03", note: "Titip untuk PO-003" },
];

export const POS: PoSeed[] = [
  {
    id: "PO-2026-001",
    kledoNo: "SO-2026-114",
    customer: "Toko Kopi Senja",
    product: "Box Kopi 250gr",
    qty: 1000,
    unit: "box",
    poDate: "2026-11-28",
    dueDate: "2026-12-10",
    shipDate: "",
    status: "berjalan",
    notes: "Contoh alur blueprint: Cetak 2 hari, Laminasi 2 hari, Pond, lalu perakitan Lem Box.",
  },
  {
    id: "PO-2026-002",
    kledoNo: "SO-2026-098",
    customer: "Dapur Rasa",
    product: "Box Kue Lapis 500gr",
    qty: 500,
    unit: "box",
    poDate: "2026-11-20",
    dueDate: "2026-11-28",
    shipDate: "2026-11-27",
    status: "terkirim",
    notes: "Sudah selesai dan terkirim.",
  },
  {
    id: "PO-2026-003",
    kledoNo: "SO-2026-121",
    customer: "Teh Nusantara",
    product: "Box Teh Melati 100gr",
    qty: 2000,
    unit: "box",
    poDate: "2026-12-02",
    dueDate: "2026-12-20",
    shipDate: "",
    status: "berjalan",
    notes: "Baru masuk tahap cetak.",
  },
];

export const STAGES: StageSeed[] = [
  // PO-001 — contoh blueprint
  { poId: "PO-2026-001", seq: 1, process: "Cetak", vendor: "Dasa AOP", status: "lanjut", dateIn: "2026-11-29", dateOut: "2026-12-01", qtyIn: 1000, qtyDone: 1000, qtyReject: 0, note: "Cetak 1 rim, selesai 2 hari", vendorNote: "" },
  { poId: "PO-2026-001", seq: 2, process: "Laminating Glossy", vendor: "Dasa 157", status: "lanjut", dateIn: "2026-12-01", dateOut: "2026-12-03", qtyIn: 1000, qtyDone: 995, qtyReject: 5, note: "Laminasi 2 hari", vendorNote: "5 lembar sobek di ujung" },
  { poId: "PO-2026-001", seq: 3, process: "Pond", vendor: "Dasa 157", status: "lanjut", dateIn: "2026-12-03", dateOut: "2026-12-04", qtyIn: 995, qtyDone: 990, qtyReject: 5, note: "Pond / plong", vendorNote: "" },
  { poId: "PO-2026-001", seq: 4, process: "Lem Box", vendor: "Bu Endang", status: "dikerjakan", dateIn: "2026-12-04", dateOut: "", qtyIn: 990, qtyDone: 0, qtyReject: 0, note: "Sedang dilem", vendorNote: "" },
  // PO-002 — selesai
  { poId: "PO-2026-002", seq: 1, process: "Cetak", vendor: "MMM", status: "lanjut", dateIn: "2026-11-21", dateOut: "2026-11-23", qtyIn: 500, qtyDone: 500, qtyReject: 0, note: "", vendorNote: "" },
  { poId: "PO-2026-002", seq: 2, process: "Pond", vendor: "Golden", status: "lanjut", dateIn: "2026-11-23", dateOut: "2026-11-24", qtyIn: 500, qtyDone: 498, qtyReject: 2, note: "", vendorNote: "" },
  { poId: "PO-2026-002", seq: 3, process: "Lem Box", vendor: "Busum", status: "lanjut", dateIn: "2026-11-24", dateOut: "2026-11-26", qtyIn: 498, qtyDone: 498, qtyReject: 0, note: "", vendorNote: "" },
  { poId: "PO-2026-002", seq: 4, process: "Vendor Packing", vendor: "Bu Endang", status: "selesai", dateIn: "2026-11-26", dateOut: "2026-11-27", qtyIn: 498, qtyDone: 498, qtyReject: 0, note: "Dikemas dan dikirim 27 Nov", vendorNote: "" },
  // PO-003 — baru mulai
  { poId: "PO-2026-003", seq: 1, process: "Cetak", vendor: "Jaya Madinah", status: "dikerjakan", dateIn: "2026-12-03", dateOut: "", qtyIn: 2000, qtyDone: 0, qtyReject: 0, note: "", vendorNote: "" },
  { poId: "PO-2026-003", seq: 2, process: "Laminating Doff", vendor: "Pelangi", status: "dikirim", dateIn: "", dateOut: "", qtyIn: 0, qtyDone: 0, qtyReject: 0, note: "Menunggu hasil cetak", vendorNote: "" },
  { poId: "PO-2026-003", seq: 3, process: "Pond", vendor: "Golden", status: "dikirim", dateIn: "", dateOut: "", qtyIn: 0, qtyDone: 0, qtyReject: 0, note: "", vendorNote: "" },
  { poId: "PO-2026-003", seq: 4, process: "Lem Manual", vendor: "Pak Inung", status: "dikirim", dateIn: "", dateOut: "", qtyIn: 0, qtyDone: 0, qtyReject: 0, note: "", vendorNote: "" },
];

export const USAGES: UsageSeed[] = [
  { poId: "PO-2026-001", materialSku: "DUPLEK-350", vendor: "Dasa AOP", qty: 1000, unitCost: 150, note: "1 rim untuk 1000 box" },
  { poId: "PO-2026-002", materialSku: "DUPLEK-350", vendor: "MMM", qty: 500, unitCost: 150, note: "" },
];

export const INVOICES: InvoiceSeed[] = [
  { invoiceNo: "INV-DA-101", vendor: "Dasa AOP", poId: "PO-2026-001", stageSeq: 1, date: "2026-12-01", amount: 800_000, status: "lunas", note: "Cetak" },
  { invoiceNo: "INV-DS-201", vendor: "Dasa 157", poId: "PO-2026-001", stageSeq: 2, date: "2026-12-03", amount: 450_000, status: "belum", note: "Laminating Glossy" },
  { invoiceNo: "INV-DS-202", vendor: "Dasa 157", poId: "PO-2026-001", stageSeq: 3, date: "2026-12-04", amount: 350_000, status: "belum", note: "Pond" },
  { invoiceNo: "INV-MMM-077", vendor: "MMM", poId: "PO-2026-002", stageSeq: 1, date: "2026-11-23", amount: 400_000, status: "lunas", note: "Cetak" },
  { invoiceNo: "INV-GLD-088", vendor: "Golden", poId: "PO-2026-002", stageSeq: 2, date: "2026-11-24", amount: 175_000, status: "lunas", note: "Pond" },
  { invoiceNo: "INV-BSM-091", vendor: "Busum", poId: "PO-2026-002", stageSeq: 3, date: "2026-11-26", amount: 150_000, status: "lunas", note: "Lem Box" },
  { invoiceNo: "INV-BE-095", vendor: "Bu Endang", poId: "PO-2026-002", stageSeq: 4, date: "2026-11-27", amount: 100_000, status: "belum", note: "Packing" },
];

export const HPP: HppSeed[] = [
  { poId: "PO-2026-001", shippingCost: 150_000, otherCost: 50_000, note: "Ongkir kirim bahan ke vendor dan kirim barang jadi" },
  { poId: "PO-2026-002", shippingCost: 75_000, otherCost: 0, note: "" },
  { poId: "PO-2026-003", shippingCost: 0, otherCost: 0, note: "" },
];

export const SETTINGS: Record<string, string> = {
  kledo_subdomain: "",
  kledo_api_status: "belum-disambung",
};
