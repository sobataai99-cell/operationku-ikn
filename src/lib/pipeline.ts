/**
 * Rangkaian tahapan PO (keputusan Amir 2026-12-26, tahap Perakitan):
 * PO → Cek Bahan → Desain → Cetak → Finishing cetak (berkepingan) →
 * Pond → Perakitan (berkepingan, pengeleman/pemasangan box sesudah
 * Pond — bukan finishing cetak) → QC & Packing → Pengiriman → Selesai.
 * Tagihan pelanggan tidak diurus OperationKu (wilayah keuangan/Kledo);
 * Selesai = produksi + pengiriman tuntas. Validasi Register HPP tetap di
 * OperationKu tetapi bukan tahapan rangkaian.
 * Tahapan dihitung dari satu catatan PO + tahapan vendor yang sama —
 * tidak ada data dobel antar-menu.
 */

export const PIPELINE_STAGES = [
  { n: 1, key: "po", label: "PO", owner: "Purchasing" },
  { n: 2, key: "cek-bahan", label: "Cek Bahan", owner: "Purchasing" },
  { n: 3, key: "desain", label: "Desain", owner: "Desain / Admin SPK" },
  { n: 4, key: "cetak", label: "Cetak", owner: "Koordinator Vendor" },
  { n: 5, key: "finishing", label: "Finishing", owner: "Koordinator Vendor" },
  { n: 6, key: "pond", label: "Pond", owner: "Koordinator Vendor" },
  { n: 7, key: "perakitan", label: "Perakitan", owner: "Koordinator Vendor" },
  { n: 8, key: "qc-packing", label: "QC & Packing", owner: "Petugas QC ditunjuk" },
  { n: 9, key: "pengiriman", label: "Pengiriman", owner: "Pengiriman" },
  { n: 10, key: "selesai", label: "Selesai", owner: "Pengiriman" },
] as const;

export type PipelineStageKey = (typeof PIPELINE_STAGES)[number]["key"];

/**
 * Tahapan yang bisa dicentang sejak Input PO (Amir 2026-12-24 malam):
 * PO dan Selesai selalu ada; tahapan lain yang tidak dicentang tidak
 * dilalui, tidak tampil di rangkaian papan pantau, dan tidak masuk
 * antrean tahapannya. PO lama tanpa data tahapan = tahapan lengkap.
 */
export const SELECTABLE_STAGES = PIPELINE_STAGES.filter((s) => s.n >= 2 && s.n <= 9);
export const ALL_SELECTABLE_KEYS: string[] = SELECTABLE_STAGES.map((s) => s.key);

/** Baca tahapan terpilih tersimpan ("cek-bahan,desain,..."); kosong = lengkap. */
export function parseSelectedStages(raw: string | null | undefined): number[] {
  if (!raw || !raw.trim()) return SELECTABLE_STAGES.map((s) => s.n);
  // "-" = semua tahapan tidak dicentang (hanya PO + Selesai).
  if (raw.trim() === "-") return [];
  const keys = new Set(raw.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
  return SELECTABLE_STAGES.filter((s) => keys.has(s.key)).map((s) => s.n);
}

export function serializeSelectedStages(keys: string[]): string {
  const valid = ALL_SELECTABLE_KEYS.filter((k) => keys.includes(k));
  // Lengkap (termasuk Perakitan) disimpan kosong. PO lama lengkap
  // sebelum Perakitan dipetakan eksplisit oleh migrasi 0010 tanpa
  // kunci perakitan, jadi tidak tiba-tiba wajib Perakitan.
  if (valid.length === ALL_SELECTABLE_KEYS.length) return "";
  return valid.length === 0 ? "-" : valid.join(",");
}

export const stageSelected = (raw: string | null | undefined, n: number): boolean =>
  parseSelectedStages(raw).includes(n);

/** Rencana kepingan finishing sejak PO (JSON array nama proses; kosong = belum ditentukan). */
export function parseFinishingPlan(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  } catch { /* format lama dipisah titik koma */ }
  return raw.split(";").map((x) => x.trim()).filter(Boolean);
}

export const serializeFinishingPlan = (plan: string[]): string =>
  plan.length ? JSON.stringify(plan) : "";

/** Rencana kepingan perakitan sejak PO (JSON array nama proses). */
export const parsePerakitanPlan = parseFinishingPlan;
export const serializePerakitanPlan = serializeFinishingPlan;

export function stageLabel(n: number): string {
  return PIPELINE_STAGES.find((s) => s.n === n)?.label ?? "Selesai";
}

export function stageOwner(n: number, qcOfficerName = ""): string {
  if (n === 8 && qcOfficerName) return qcOfficerName;
  return PIPELINE_STAGES.find((s) => s.n === n)?.owner ?? "Pengiriman";
}

export const MATERIAL_STATUS_LABEL: Record<string, string> = {
  cek_stok: "Menunggu konfirmasi bahan",
  perlu_pesan: "Perlu pesan bahan",
  stok_cukup: "Stok cukup — menunggu ACC",
  siap: "Bahan siap (sudah ACC)",
  dititipkan: "Bahan siap (sudah ACC)",
};

export const PURCHASING_STATUS_LABEL: Record<string, string> = {
  belum_dipesan: "Belum dipesan",
  dipesan: "Sudah dipesan — menunggu bahan datang",
  siap: "Bahan siap",
};

export const QC_STATUS_LABEL: Record<string, string> = {
  menunggu: "Menunggu QC",
  lolos: "QC lolos",
  reject: "QC reject — menunggu keputusan Koordinator Vendor",
  perbaikan: "Perbaikan sesudah reject QC",
};

export const PACKING_STATUS_LABEL: Record<string, string> = {
  belum: "Belum packing",
  packing: "Packing",
  terjadwal: "Packing selesai — siap kirim",
  surat_jalan: "Surat jalan terbit",
  terkirim: "Terkirim",
  diterima: "Diterima pelanggan",
};

/** Label lama dipertahankan untuk data historis; tagihan pelanggan bukan lagi tahapan. */
export const INVOICE_STATUS_LABEL: Record<string, string> = {
  belum: "Belum",
  siap_tagih: "Siap tagih",
  terbit: "Faktur terbit (Kledo)",
  sebagian: "Terbayar sebagian",
  lunas: "Lunas",
};

export type PipelineFields = {
  spkNo: string;
  materialStatus: string;
  qcStatus: string;
  qcRejectTarget: string;
  packingStatus: string;
  receivedAt: string;
  hppValidatedAt: string;
  invoiceStatus: string;
  /** Tahapan terpilih sejak PO (koma kunci); kosong = lengkap. */
  selectedStages?: string;
  /** Rencana kepingan finishing cetak sejak PO (JSON array nama proses). */
  finishingPlan?: string;
  /** Rencana kepingan perakitan sejak PO (JSON array nama proses). */
  perakitanPlan?: string;
};

export const EMPTY_PIPELINE: PipelineFields = {
  spkNo: "",
  materialStatus: "cek_stok",
  qcStatus: "menunggu",
  qcRejectTarget: "",
  packingStatus: "belum",
  receivedAt: "",
  hppValidatedAt: "",
  invoiceStatus: "belum",
};

export type VendorStageLike = { process: string; status: string; kelompok?: string };

/**
 * Kelompok Jenis Proses (Amir 2026-12-26): nilai resmi dari kolom
 * processes.kelompok di Data Master. Steaching ikut nilai master —
 * bawaan Finishing Cetak (pratinjau), bila master diubah ke
 * Perakitan maka kepingannya pindah antrean Perakitan. Rajang /
 * Potong Mika / Pengerajin Pisau berkelompok Lainnya di master,
 * tetapi pengerjaannya sebelum Pond sehingga kepingannya tetap
 * di antrean Finishing (bukan Perakitan).
 */
export const PROCESS_GROUPS = [
  { key: "cetak", label: "Cetak" },
  { key: "finishing", label: "Finishing Cetak" },
  { key: "pond", label: "Pond" },
  { key: "perakitan", label: "Perakitan" },
  { key: "lainnya", label: "Lainnya" },
] as const;
export type ProcessGroupKey = (typeof PROCESS_GROUPS)[number]["key"];

const PERAKITAN_NAMES = new Set([
  "lem box", "lem samping", "lem hangtag", "lem manual", "vendor packing",
]);
const LAINNYA_NAMES = new Set(["rajang", "potong mika", "pengerajin pisau"]);

/** Kelompok bawaan dari nama proses (data lama / kolom kosong). */
export function defaultProcessGroup(name: string): ProcessGroupKey {
  const n = name.trim().toLowerCase();
  if (n === "cetak") return "cetak";
  if (n === "pond") return "pond";
  if (PERAKITAN_NAMES.has(n)) return "perakitan";
  if (LAINNYA_NAMES.has(n)) return "lainnya";
  return "finishing";
}

/** Kelompok proses: nilai master bila dikenal, selain itu dari nama. */
export function processGroupOf(name: string, kelompok?: string | null): ProcessGroupKey {
  const k = (kelompok ?? "").trim().toLowerCase();
  if ((PROCESS_GROUPS as readonly { key: string }[]).some((g) => g.key === k)) {
    return k as ProcessGroupKey;
  }
  return defaultProcessGroup(name);
}

export const processGroupLabel = (name: string, kelompok?: string | null): string =>
  PROCESS_GROUPS.find((g) => g.key === processGroupOf(name, kelompok))?.label ?? "Lainnya";

/** Label proses berkelompok untuk invoice/Register/laporan. */
export function processLabelWithGroup(name: string, kelompok?: string | null): string {
  const g = processGroupOf(name, kelompok);
  if (g === "perakitan") return `Perakitan — ${name}`;
  if (g === "finishing") return `Finishing — ${name}`;
  return name;
}

/** Daftar proses berkelompok: "Perakitan — Lem Box, Lem Samping; Finishing — Spot UV". */
export function groupedProcessNames(
  processes: { name: string; kelompok?: string | null; starred?: boolean }[],
): string {
  const parts: string[] = [];
  for (const g of PROCESS_GROUPS) {
    const items = processes.filter((p) => processGroupOf(p.name, p.kelompok) === g.key);
    if (items.length === 0) continue;
    const names = items.map((p) => p.name + (p.starred ? " ★" : "")).join(", ");
    parts.push(g.key === "finishing" ? `Finishing — ${names}` : g.key === "perakitan" ? `Perakitan — ${names}` : names);
  }
  return parts.join("; ");
}

const VENDOR_DONE = new Set(["selesai", "lanjut"]);
export const isCetakProcess = (p: string, kelompok?: string | null) =>
  processGroupOf(p, kelompok) === "cetak";
export const isPondProcess = (p: string, kelompok?: string | null) =>
  processGroupOf(p, kelompok) === "pond";
export const isPerakitanProcess = (p: string, kelompok?: string | null) =>
  processGroupOf(p, kelompok) === "perakitan";
/** Kepingan sebelum Pond: Finishing Cetak + Lainnya (rajang/potong mika). */
export const isFinishingProcess = (p: string, kelompok?: string | null) => {
  const g = processGroupOf(p, kelompok);
  return g === "finishing" || g === "lainnya";
};
export const materialReady = (s: string) => s === "siap" || s === "dititipkan";

/** Nomor tahapan pipeline satu proses vendor: Cetak 4, Finishing 5, Pond 6, Perakitan 7. */
export function processStageNumber(name: string, kelompok?: string | null): 4 | 5 | 6 | 7 {
  const g = processGroupOf(name, kelompok);
  return g === "cetak" ? 4 : g === "pond" ? 6 : g === "perakitan" ? 7 : 5;
}
export const processStageKey = (name: string, kelompok?: string | null): string =>
  ["cetak", "finishing", "pond", "perakitan"][processStageNumber(name, kelompok) - 4];

/** Tahap aktif rangkaian (1-10), mengikuti tahapan yang dicentang sejak PO. */
export function computePipelineStage(p: PipelineFields, vendorStages: VendorStageLike[]): number {
  const selected = new Set(parseSelectedStages(p.selectedStages));
  const plan = parseFinishingPlan(p.finishingPlan);
  const planPerakitan = parsePerakitanPlan(p.perakitanPlan);
  if (p.receivedAt || p.packingStatus === "diterima") return 10;
  if (p.qcStatus === "perbaikan") {
    const target =
      p.qcRejectTarget === "cetak" ? 4
      : p.qcRejectTarget === "pond" ? 6
      : p.qcRejectTarget === "perakitan" ? 7
      : p.qcRejectTarget === "qc" ? 8
      : 5;
    if (selected.has(target)) return target;
    if (selected.has(8)) return 8;
  }
  if (p.qcStatus === "reject" && selected.has(8)) return 8;

  const doneOf = (pred: (x: VendorStageLike) => boolean) =>
    vendorStages.some((x) => pred(x) && VENDOR_DONE.has(x.status));
  // Baris rencana sejak PO (belum_vendor) bukan bukti tahap sebelumnya
  // sudah jalan/selesai — hanya tahap yang vendornya sudah ditentukan
  // (dikirim/diterima/dikerjakan/selesai/lanjut) yang boleh jadi bukti.
  const assignedOf = (pred: (x: VendorStageLike) => boolean) =>
    vendorStages.some((x) => pred(x) && x.status !== "belum_vendor");
  const packingDone = ["terjadwal", "surat_jalan", "terkirim", "diterima"].includes(p.packingStatus);
  const qcDone = p.qcStatus === "lolos" || packingDone;
  const kepinganDone = (
    rencana: string[],
    pred: (x: VendorStageLike) => boolean,
    bypass: () => boolean,
  ): boolean => {
    if (qcDone) return true;
    if (rencana.length > 0) {
      // Tiap kepingan rencana harus punya tahap vendor selesai;
      // baris tahap berikutnya rencana/berjalan tidak melompati ini.
      const pool = vendorStages.filter((x) => pred(x) && VENDOR_DONE.has(x.status));
      return rencana.every((proc) => {
        const i = pool.findIndex((x) => x.process.toLowerCase() === proc.toLowerCase());
        if (i < 0) return false;
        pool.splice(i, 1);
        return true;
      });
    }
    const rows = vendorStages.filter(pred);
    if (rows.length > 0) return rows.every((x) => VENDOR_DONE.has(x.status));
    return bypass();
  };
  const perakitanDone = kepinganDone(
    planPerakitan,
    (x) => isPerakitanProcess(x.process, x.kelompok),
    // Perakitan dicentang tetapi kepingan belum ditentukan: PO
    // berhenti di Perakitan (Koordinator Vendor menambah prosesnya
    // di antrean) — kecuali QC sudah lolos (ditangani qcDone).
    () => false,
  );
  const pondDone =
    doneOf((x) => isPondProcess(x.process, x.kelompok)) ||
    qcDone ||
    // PO lama tanpa baris Pond: Perakitan yang sudah ditentukan
    // vendornya berarti Pond memang tidak ada/lewat. Baris Pond yang
    // ada tetapi belum selesai TIDAK dilompati vendor Perakitan
    // perencanaan di muka.
    (!vendorStages.some((x) => isPondProcess(x.process, x.kelompok)) &&
      assignedOf((x) => isPerakitanProcess(x.process, x.kelompok)));
  const finishingDone = kepinganDone(
    plan,
    (x) => isFinishingProcess(x.process, x.kelompok),
    // PO lama tanpa catatan finishing: Pond/Perakitan yang sudah
    // ditentukan vendornya berarti finishing memang tidak ada/lewat.
    () =>
      assignedOf(
        (x) => isPondProcess(x.process, x.kelompok) || isPerakitanProcess(x.process, x.kelompok),
      ),
  );
  const cetakDone = (() => {
    if (doneOf((x) => isCetakProcess(x.process, x.kelompok)) || qcDone) return true;
    // Ada baris Cetak (rencana/berjalan) = cetak belum selesai,
    // walau kepingan finishing/Pond/Perakitan rencana sudah dibuat.
    if (vendorStages.some((x) => isCetakProcess(x.process, x.kelompok))) return false;
    // PO lama tanpa baris Cetak: tahap sesudahnya yang vendornya
    // sudah ditentukan berarti cetak sudah lewat.
    return assignedOf((x) => !isCetakProcess(x.process, x.kelompok));
  })();
  const desainDone = !!p.spkNo || cetakDone;
  const bahanDone = materialReady(p.materialStatus) || desainDone;

  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    if (!selected.has(n)) continue;
    if (n === 2 && !bahanDone) return 2;
    if (n === 3 && !desainDone) return 3;
    if (n === 4 && !cetakDone) return 4;
    if (n === 5 && !finishingDone) return 5;
    if (n === 6 && !pondDone) return 6;
    if (n === 7 && !perakitanDone) return 7;
    if (n === 8) {
      if (!qcDone) return 8;
      // QC lolos: packing masih di tahapan ini sampai packing selesai.
      if (!packingDone) return 8;
    }
    if (n === 9) return 9; // diterima sudah ditangani di atas -> 10
  }
  return 10;
}

/** PIC tahapan (papan pantau). Vendor ditampilkan terpisah sebagai Vendor <b>nama</b>. */
export function pipelineHolder(stage: number, qcOfficerName: string, _currentVendor = ""): string {
  void _currentVendor;
  switch (stage) {
    case 1:
    case 2:
      return "Purchasing";
    case 3:
      return "Desain / Admin SPK";
    case 4:
    case 5:
    case 6:
    case 7:
      return "Koordinator Vendor";
    case 8:
      return qcOfficerName || "Petugas QC ditunjuk";
    case 9:
    case 10:
      return "Pengiriman";
    default:
      return "Purchasing";
  }
}

/**
 * Dashboard: fase pratinjau papan pantau (Amir 2026-12-26) — PO & Cek
 * Bahan jadi satu titik awal, Perakitan fase sendiri sesudah Pond.
 * Register HPP bukan
 * fase/tahapan (menunggu validasi Finance), kartunya terpisah ungu di
 * Dashboard dan tidak ikut filter fase daftar PO.
 */
export const PHASES = [
  { key: "po-cek-bahan", label: "PO & Cek Bahan", stages: [1, 2], gradient: "from-[#2563eb] to-[#1e3a8a]" },
  { key: "desain", label: "Desain", stages: [3], gradient: "from-[#0891b2] to-[#164e63]" },
  { key: "cetak", label: "Cetak", stages: [4], gradient: "from-[#4f46e5] to-[#312e81]" },
  { key: "finishing-pond", label: "Finishing & Pond", stages: [5, 6], gradient: "from-[#db2777] to-[#831843]" },
  { key: "perakitan", label: "Perakitan", stages: [7], gradient: "from-[#9333ea] to-[#581c87]" },
  { key: "qc-packing-kirim", label: "QC, Packing & Kirim", stages: [8, 9], gradient: "from-[#16a34a] to-[#14532d]" },
] as const;

/** Nomor titik rangkaian 9 titik: PO & Cek Bahan = titik 1, Selesai = titik 9. */
export const pointOfStage = (stage: number): number => (stage <= 2 ? 1 : stage - 1);

/**
 * Posisi PO dalam rangkaian titik yang dilaluinya (hitungan "/9" bila
 * tahapan lengkap): titik awal PO & Cek Bahan satu, tahapan tidak
 * dicentang tidak dihitung, Selesai titik terakhir.
 */
export function pipelinePoint(stage: number, selectedStages: number[]): { index: number; total: number } {
  const tengah = selectedStages.filter((n) => n >= 3 && n <= 9);
  const total = tengah.length + 2;
  if (stage <= 2) return { index: 1, total };
  if (stage >= 10) return { index: total, total };
  return { index: 2 + tengah.filter((n) => n < stage).length, total };
}

export type PhaseKey = (typeof PHASES)[number]["key"];

export function phaseOfStage(stage: number): (typeof PHASES)[number] | null {
  return PHASES.find((p) => (p.stages as readonly number[]).includes(stage)) ?? null;
}

export function phaseByKey(key: string): (typeof PHASES)[number] | null {
  // Tautan fase lama tetap diarahkan ke fase terdekat.
  const alias: Record<string, string> = {
    "po-spk": "po-cek-bahan",
    "bahan-cetak": "desain",
    "desain-cetak": "desain",
    finishing: "finishing-pond",
    "qc-packing": "qc-packing-kirim",
    pengiriman: "qc-packing-kirim",
    "qc-kirim": "qc-packing-kirim",
    "tagih-bayar": "qc-packing-kirim",
  };
  const k = alias[key] ?? key;
  return PHASES.find((p) => p.key === k) ?? null;
}

export const HOLDER_OPTIONS = [
  { key: "okta", label: "Purchasing (Cek Bahan)" },
  { key: "dhani", label: "Desain" },
  { key: "nella", label: "Admin SPK" },
  { key: "koordinator", label: "Koordinator Vendor (Cetak/Finishing/Pond/Perakitan)" },
  { key: "qc", label: "Petugas QC yang ditunjuk" },
  { key: "humam", label: "Pengiriman" },
  { key: "finance", label: "Finance (Register HPP)" },
] as const;

export type QueueInfo = {
  holderKey: string;
  holderLabel: string;
  action: string;
  usernames: string[];
};

export type QueueFields = PipelineFields & {
  designAccCustomerAt: string;
  designAccPrintAt: string;
  qcOfficerUsername: string;
  qcOfficerName: string;
};

/** Antrean siapa PO ini sekarang; null bila Selesai. */
export function queueOf(stage: number, p: QueueFields): QueueInfo | null {
  switch (stage) {
    case 1:
      return { holderKey: "okta", holderLabel: "Purchasing", action: "PO baru tercatat", usernames: ["okta"] };
    case 2:
      return { holderKey: "okta", holderLabel: "Purchasing", action: "menunggu bahan / konfirmasi BOM", usernames: ["okta"] };
    case 3: {
      const kurang: string[] = [];
      if (!p.designAccCustomerAt) kurang.push("ACC pelanggan");
      if (!p.designAccPrintAt) kurang.push("ACC percetakan");
      if (kurang.length > 0) {
        return { holderKey: "dhani", holderLabel: "Desain", action: `desain menunggu ${kurang.join(" + ")}`, usernames: ["dhani"] };
      }
      return { holderKey: "nella", holderLabel: "Admin SPK", action: "SPK menunggu diterbitkan", usernames: ["nella"] };
    }
    case 4:
      return { holderKey: "koordinator", holderLabel: "Koordinator Vendor", action: "cetak di vendor berjalan", usernames: ["basith", "humam"] };
    case 5:
      return { holderKey: "koordinator", holderLabel: "Koordinator Vendor", action: "finishing berjalan", usernames: ["basith", "humam"] };
    case 6:
      return { holderKey: "koordinator", holderLabel: "Koordinator Vendor", action: "pond berjalan", usernames: ["basith", "humam"] };
    case 7:
      return { holderKey: "koordinator", holderLabel: "Koordinator Vendor", action: "perakitan berjalan", usernames: ["basith", "humam"] };
    case 8:
      if (p.qcStatus === "reject") {
        return { holderKey: "koordinator", holderLabel: "Koordinator Vendor", action: "keputusan reject QC menunggu", usernames: ["basith"] };
      }
      if (p.qcStatus === "lolos") {
        return { holderKey: "humam", holderLabel: "Pengiriman", action: "packing berjalan", usernames: ["humam", "fatma"] };
      }
      return {
        holderKey: "qc",
        holderLabel: p.qcOfficerName || "Petugas QC ditunjuk",
        action: "menunggu QC",
        usernames: [p.qcOfficerUsername || "humam"],
      };
    case 9:
      return { holderKey: "humam", holderLabel: "Pengiriman", action: "pengiriman berjalan", usernames: ["humam", "fatma"] };
    default:
      return null;
  }
}

const SKIPPED_ALIASES: Record<string, string> = {
  "cek bahan": "cek-bahan",
  desain: "desain",
  "desain & spk": "desain",
  spk: "desain",
  cetak: "cetak",
  finishing: "finishing",
  pond: "pond",
  perakitan: "perakitan",
  qc: "qc-packing",
  "qc & packing": "qc-packing",
  packing: "qc-packing",
  pengiriman: "pengiriman",
};

/**
 * Tahapan terpilih dari kolom templat Finishing + Perakitan +
 * Tahapan dilewati. Semua kosong = tahapan lengkap, rencana
 * kepingan belum ditentukan. "Tidak ada" = tahap itu tidak dilalui.
 */
export function selectedFromTemplate(
  finishingText: string,
  skippedText: string,
  perakitanText = "",
): { selectedStages: string; finishingPlan: string[]; perakitanPlan: string[] } {
  const keys = new Set(ALL_SELECTABLE_KEYS);
  for (const part of skippedText.split(";").map((x) => x.trim().toLowerCase()).filter(Boolean)) {
    const key = SKIPPED_ALIASES[part];
    if (key) keys.delete(key);
  }
  const planOf = (text: string, key: string): string[] => {
    const parts = text.split(";").map((x) => x.trim()).filter(Boolean);
    const tanpa = parts.length === 1 && parts[0].toLowerCase() === "tidak ada";
    if (tanpa) keys.delete(key);
    const plan = tanpa ? [] : parts;
    if (plan.length > 0) keys.add(key);
    return plan;
  };
  const finishingPlan = planOf(finishingText, "finishing");
  const perakitanPlan = planOf(perakitanText, "perakitan");
  return { selectedStages: serializeSelectedStages([...keys]), finishingPlan, perakitanPlan };
}
