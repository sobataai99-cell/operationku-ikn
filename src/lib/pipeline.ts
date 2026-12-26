/**
 * Rangkaian tahapan PO (keputusan Amir 2026-12-24, paket papan pantau+BOM):
 * PO → Cek Bahan → Desain → Cetak → Finishing (berkepingan) → Pond →
 * QC & Packing → Pengiriman → Selesai.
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
  { n: 7, key: "qc-packing", label: "QC & Packing", owner: "Petugas QC ditunjuk" },
  { n: 8, key: "pengiriman", label: "Pengiriman", owner: "Pengiriman" },
  { n: 9, key: "selesai", label: "Selesai", owner: "Pengiriman" },
] as const;

export type PipelineStageKey = (typeof PIPELINE_STAGES)[number]["key"];

/**
 * Tahapan yang bisa dicentang sejak Input PO (Amir 2026-12-24 malam):
 * PO dan Selesai selalu ada; tahapan lain yang tidak dicentang tidak
 * dilalui, tidak tampil di rangkaian papan pantau, dan tidak masuk
 * antrean tahapannya. PO lama tanpa data tahapan = tahapan lengkap.
 */
export const SELECTABLE_STAGES = PIPELINE_STAGES.filter((s) => s.n >= 2 && s.n <= 8);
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
  // Lengkap disimpan kosong supaya PO lama dan PO lengkap sama persis.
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

export function stageLabel(n: number): string {
  return PIPELINE_STAGES.find((s) => s.n === n)?.label ?? "Selesai";
}

export function stageOwner(n: number, qcOfficerName = ""): string {
  if (n === 7 && qcOfficerName) return qcOfficerName;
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
  /** Rencana kepingan finishing sejak PO (JSON array nama proses). */
  finishingPlan?: string;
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

export type VendorStageLike = { process: string; status: string };

const VENDOR_DONE = new Set(["selesai", "lanjut"]);
export const isCetakProcess = (p: string) => p.trim().toLowerCase() === "cetak";
export const isPondProcess = (p: string) => p.trim().toLowerCase() === "pond";
export const isFinishingProcess = (p: string) => !isCetakProcess(p) && !isPondProcess(p);
export const materialReady = (s: string) => s === "siap" || s === "dititipkan";

/** Tahap aktif rangkaian (1-9), mengikuti tahapan yang dicentang sejak PO. */
export function computePipelineStage(p: PipelineFields, vendorStages: VendorStageLike[]): number {
  const selected = new Set(parseSelectedStages(p.selectedStages));
  const plan = parseFinishingPlan(p.finishingPlan);
  if (p.receivedAt || p.packingStatus === "diterima") return 9;
  if (p.qcStatus === "perbaikan") {
    const target = p.qcRejectTarget === "cetak" ? 4 : p.qcRejectTarget === "pond" ? 6 : p.qcRejectTarget === "qc" ? 7 : 5;
    if (selected.has(target)) return target;
    if (selected.has(7)) return 7;
  }
  if (p.qcStatus === "reject" && selected.has(7)) return 7;

  const doneOf = (pred: (x: VendorStageLike) => boolean) =>
    vendorStages.some((x) => pred(x) && VENDOR_DONE.has(x.status));
  // Baris rencana sejak PO (belum_vendor) bukan bukti tahap sebelumnya
  // sudah jalan/selesai — hanya tahap yang vendornya sudah ditentukan
  // (dikirim/diterima/dikerjakan/selesai/lanjut) yang boleh jadi bukti.
  const assignedOf = (pred: (x: VendorStageLike) => boolean) =>
    vendorStages.some((x) => pred(x) && x.status !== "belum_vendor");
  const packingDone = ["terjadwal", "surat_jalan", "terkirim", "diterima"].includes(p.packingStatus);
  const qcDone = p.qcStatus === "lolos" || packingDone;
  const pondDone = doneOf((x) => isPondProcess(x.process)) || qcDone;
  const finishingDone = (() => {
    if (qcDone) return true;
    if (plan.length > 0) {
      // Tiap kepingan rencana harus punya tahap vendor selesai;
      // baris Pond rencana/berjalan tidak melompati kepingan ini.
      const pool = vendorStages.filter((x) => isFinishingProcess(x.process) && VENDOR_DONE.has(x.status));
      return plan.every((proc) => {
        const i = pool.findIndex((x) => x.process.toLowerCase() === proc.toLowerCase());
        if (i < 0) return false;
        pool.splice(i, 1);
        return true;
      });
    }
    const fin = vendorStages.filter((x) => isFinishingProcess(x.process));
    if (fin.length > 0) return fin.every((x) => VENDOR_DONE.has(x.status));
    // PO lama tanpa catatan finishing: Pond yang sudah ditentukan
    // vendornya berarti finishing memang tidak ada/sudah lewat.
    return assignedOf((x) => isPondProcess(x.process));
  })();
  const cetakDone = (() => {
    if (doneOf((x) => isCetakProcess(x.process)) || qcDone) return true;
    // Ada baris Cetak (rencana/berjalan) = cetak belum selesai,
    // walau kepingan finishing/Pond rencana sudah dibuat sejak PO.
    if (vendorStages.some((x) => isCetakProcess(x.process))) return false;
    // PO lama tanpa baris Cetak: finishing/Pond yang vendornya sudah
    // ditentukan berarti cetak sudah lewat.
    return assignedOf((x) => isFinishingProcess(x.process) || isPondProcess(x.process));
  })();
  const desainDone = !!p.spkNo || cetakDone;
  const bahanDone = materialReady(p.materialStatus) || desainDone;

  for (const n of [2, 3, 4, 5, 6, 7, 8]) {
    if (!selected.has(n)) continue;
    if (n === 2 && !bahanDone) return 2;
    if (n === 3 && !desainDone) return 3;
    if (n === 4 && !cetakDone) return 4;
    if (n === 5 && !finishingDone) return 5;
    if (n === 6 && !pondDone) return 6;
    if (n === 7) {
      if (!qcDone) return 7;
      // QC lolos: packing masih di tahapan ini sampai packing selesai.
      if (!packingDone) return 7;
    }
    if (n === 8) return 8; // diterima sudah ditangani di atas -> 9
  }
  return 9;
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
      return "Koordinator Vendor";
    case 7:
      return qcOfficerName || "Petugas QC ditunjuk";
    case 8:
    case 9:
      return "Pengiriman";
    default:
      return "Purchasing";
  }
}

/**
 * Dashboard: fase pratinjau papan pantau (Amir 2026-12-25) — PO & Cek
 * Bahan jadi satu titik awal, rangkaian 8 titik. Register HPP bukan
 * fase/tahapan (menunggu validasi Finance), kartunya terpisah ungu di
 * Dashboard dan tidak ikut filter fase daftar PO.
 */
export const PHASES = [
  { key: "po-cek-bahan", label: "PO & Cek Bahan", stages: [1, 2], gradient: "from-[#2563eb] to-[#1e3a8a]" },
  { key: "desain", label: "Desain", stages: [3], gradient: "from-[#0891b2] to-[#164e63]" },
  { key: "cetak", label: "Cetak", stages: [4], gradient: "from-[#4f46e5] to-[#312e81]" },
  { key: "finishing-pond", label: "Finishing & Pond", stages: [5, 6], gradient: "from-[#db2777] to-[#831843]" },
  { key: "qc-packing-kirim", label: "QC, Packing & Kirim", stages: [7, 8], gradient: "from-[#16a34a] to-[#14532d]" },
] as const;

/** Nomor titik rangkaian 8 titik: PO & Cek Bahan = titik 1, Selesai = titik 8. */
export const pointOfStage = (stage: number): number => (stage <= 2 ? 1 : stage - 1);

/**
 * Posisi PO dalam rangkaian titik yang dilaluinya (hitungan "/8" bila
 * tahapan lengkap): titik awal PO & Cek Bahan satu, tahapan tidak
 * dicentang tidak dihitung, Selesai titik terakhir.
 */
export function pipelinePoint(stage: number, selectedStages: number[]): { index: number; total: number } {
  const tengah = selectedStages.filter((n) => n >= 3 && n <= 8);
  const total = tengah.length + 2;
  if (stage <= 2) return { index: 1, total };
  if (stage >= 9) return { index: total, total };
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
  { key: "koordinator", label: "Koordinator Vendor (Cetak/Finishing/Pond)" },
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
    case 8:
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
  qc: "qc-packing",
  "qc & packing": "qc-packing",
  packing: "qc-packing",
  pengiriman: "pengiriman",
};

/**
 * Tahapan terpilih dari kolom templat Finishing + Tahapan dilewati.
 * Keduanya kosong = tahapan lengkap, rencana finishing belum ditentukan.
 */
export function selectedFromTemplate(
  finishingText: string,
  skippedText: string,
): { selectedStages: string; finishingPlan: string[] } {
  const keys = new Set(ALL_SELECTABLE_KEYS);
  for (const part of skippedText.split(";").map((x) => x.trim().toLowerCase()).filter(Boolean)) {
    const key = SKIPPED_ALIASES[part];
    if (key) keys.delete(key);
  }
  const finParts = finishingText.split(";").map((x) => x.trim()).filter(Boolean);
  const tanpaFinishing = finParts.length === 1 && finParts[0].toLowerCase() === "tidak ada";
  if (tanpaFinishing) keys.delete("finishing");
  const finishingPlan = tanpaFinishing ? [] : finParts;
  if (finishingPlan.length > 0) keys.add("finishing");
  return { selectedStages: serializeSelectedStages([...keys]), finishingPlan };
}
