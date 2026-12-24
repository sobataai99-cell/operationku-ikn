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

/** Tahap aktif rangkaian baru (1-9). */
export function computePipelineStage(p: PipelineFields, vendorStages: VendorStageLike[]): number {
  if (p.receivedAt || p.packingStatus === "diterima") return 9;
  if (["terjadwal", "surat_jalan", "terkirim"].includes(p.packingStatus)) return 8;
  if (p.qcStatus === "lolos") return 7;
  if (p.qcStatus === "perbaikan") {
    return p.qcRejectTarget === "cetak" ? 4 : p.qcRejectTarget === "pond" ? 6 : 5;
  }
  if (p.qcStatus === "reject") return 7;
  const open = vendorStages.filter((s) => !VENDOR_DONE.has(s.status));
  if (open.some((s) => isCetakProcess(s.process))) return 4;
  if (open.some((s) => isFinishingProcess(s.process))) return 5;
  if (open.some((s) => isPondProcess(s.process))) return 6;
  if (vendorStages.length > 0 && vendorStages.every((s) => VENDOR_DONE.has(s.status))) {
    // Semua tahapan vendor yang tercatat selesai. Bila Pond belum pernah
    // tercatat padahal Cetak/Finishing sudah jalan, PO menunggu Pond
    // ditentukan Koordinator Vendor; bila Pond sudah selesai, lanjut QC & Packing.
    const adaPond = vendorStages.some((s) => isPondProcess(s.process));
    const adaCetak = vendorStages.some((s) => isCetakProcess(s.process));
    const adaFinishing = vendorStages.some((s) => isFinishingProcess(s.process));
    if (!adaPond && adaCetak && adaFinishing) return 6;
    if (!adaFinishing && adaCetak && !adaPond) return 5;
    return 7;
  }
  if (!materialReady(p.materialStatus)) return 2;
  if (!p.spkNo) return 3;
  return 4;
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

/* Dashboard: fase mengikuti rangkaian baru, tanpa Tagih & Bayar. */
export const PHASES = [
  { key: "po-cek-bahan", label: "PO & Cek Bahan", stages: [1, 2], gradient: "from-[#2563eb] to-[#1e3a8a]" },
  { key: "desain-cetak", label: "Desain & Cetak", stages: [3, 4], gradient: "from-[#0891b2] to-[#164e63]" },
  { key: "finishing-pond", label: "Finishing & Pond", stages: [5, 6], gradient: "from-[#9333ea] to-[#581c87]" },
  { key: "qc-packing", label: "QC & Packing", stages: [7], gradient: "from-[#f97316] to-[#9a3412]" },
  { key: "pengiriman", label: "Pengiriman", stages: [8], gradient: "from-[#16a34a] to-[#14532d]" },
] as const;

export type PhaseKey = (typeof PHASES)[number]["key"];

export function phaseOfStage(stage: number): (typeof PHASES)[number] | null {
  return PHASES.find((p) => (p.stages as readonly number[]).includes(stage)) ?? null;
}

export function phaseByKey(key: string): (typeof PHASES)[number] | null {
  // Tautan fase lama tetap diarahkan ke fase terdekat.
  const alias: Record<string, string> = {
    "po-spk": "po-cek-bahan",
    "bahan-cetak": "desain-cetak",
    finishing: "finishing-pond",
    "qc-kirim": "qc-packing",
    "tagih-bayar": "pengiriman",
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
