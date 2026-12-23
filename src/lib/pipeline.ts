/**
 * Pipeline 9 tahap PO (rancangan swimlane IKN, tahap 2 — 2026-12-23).
 * Keputusan Amir: mulai dari PO; Okta buat PO; Dhani desain + ACC
 * pelanggan & percetakan; Nella terbitkan SPK (nomor otomatis) + tagihan;
 * Basith & Humam distribusi SPK + tentukan tahapan; QC siapa pun yang
 * ditunjuk per PO (bawaan Humam), reject diputuskan Basith; surat jalan
 * dari OperationKu; faktur resmi Kledo, di sini status pantau saja.
 */

export const PIPELINE_STAGES = [
  { n: 1, key: "po", label: "PO tercatat", owner: "Okta (Purchasing)" },
  { n: 2, key: "desain", label: "Desain & SPK", owner: "Dhani (desain/ACC), Nella (SPK)" },
  { n: 3, key: "bahan", label: "Kesiapan bahan", owner: "Okta (Purchasing)" },
  { n: 4, key: "cetak", label: "Cetak", owner: "Basith/Humam + vendor cetak" },
  { n: 5, key: "finishing", label: "Finishing", owner: "Basith/Humam + vendor/internal" },
  { n: 6, key: "qc", label: "QC", owner: "Petugas QC yang ditunjuk" },
  { n: 7, key: "kirim", label: "Packing & kirim", owner: "Fatma/Humam" },
  { n: 8, key: "validasi", label: "Validasi HPP", owner: "Finance" },
  { n: 9, key: "faktur", label: "Faktur, tagih & bayar", owner: "Nella + Finance (pantau Kledo)" },
] as const;

export type PipelineStageKey = (typeof PIPELINE_STAGES)[number]["key"];

export function stageLabel(n: number): string {
  if (n >= 10) return "Selesai — lunas";
  return PIPELINE_STAGES.find((s) => s.n === n)?.label ?? `Tahap ${n}`;
}

export function stageOwner(n: number, qcOfficerName = ""): string {
  if (n >= 10) return "—";
  if (n === 6 && qcOfficerName) return `QC: ${qcOfficerName}`;
  return PIPELINE_STAGES.find((s) => s.n === n)?.owner ?? "";
}

export const MATERIAL_STATUS_LABEL: Record<string, string> = {
  cek_stok: "Cek stok",
  perlu_pesan: "Perlu pesan",
  stok_cukup: "Stok cukup",
  siap: "Bahan siap",
  dititipkan: "Dititipkan ke vendor cetak",
};

export const QC_STATUS_LABEL: Record<string, string> = {
  menunggu: "Menunggu QC",
  lolos: "QC lolos",
  reject: "QC reject — menunggu keputusan Basith",
  perbaikan: "Perbaikan sesudah reject QC",
};

export const PACKING_STATUS_LABEL: Record<string, string> = {
  belum: "Belum packing",
  packing: "Packing",
  terjadwal: "Terjadwal kirim",
  surat_jalan: "Surat jalan terbit",
  terkirim: "Terkirim",
  diterima: "Diterima pelanggan",
};

export const INVOICE_STATUS_LABEL: Record<string, string> = {
  belum: "Belum siap tagih",
  siap_tagih: "Siap tagih",
  terbit: "Faktur terbit (Kledo)",
  sebagian: "Terbayar sebagian",
  lunas: "Lunas",
};

/** Bidang pipeline pada baris pos (sebagian saja yang dipakai hitungan). */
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

type VendorStageLike = { process: string; status: string };

const VENDOR_DONE = new Set(["selesai", "lanjut"]);

/**
 * Tahap aktif pipeline (1-9, 10 = lunas/selesai semua).
 * Tahap vendor lama (po_stages) mengisi tahap 4 Cetak & 5 Finishing:
 * proses "Cetak" yang belum selesai = tahap 4; proses lain belum
 * selesai = tahap 5; semua tahap vendor selesai = lanjut QC.
 */
export function computePipelineStage(p: PipelineFields, vendorStages: VendorStageLike[]): number {
  if (p.invoiceStatus === "lunas") return 10;
  if (!p.spkNo) return 2;
  if (p.materialStatus !== "siap" && p.materialStatus !== "dititipkan") return 3;
  if (p.qcStatus === "perbaikan") {
    return p.qcRejectTarget === "cetak" ? 4 : 5;
  }
  const cetak = vendorStages.filter((s) => s.process.toLowerCase() === "cetak");
  const finishing = vendorStages.filter((s) => s.process.toLowerCase() !== "cetak");
  if (vendorStages.length === 0) return 4;
  if (cetak.length > 0 && cetak.some((s) => !VENDOR_DONE.has(s.status))) return 4;
  if (finishing.some((s) => !VENDOR_DONE.has(s.status))) return 5;
  if (cetak.length === 0 && finishing.length > 0 && finishing.every((s) => VENDOR_DONE.has(s.status))) {
    // tidak ada tahap cetak tercatat tapi finishing beres → QC
  } else if (vendorStages.some((s) => !VENDOR_DONE.has(s.status))) {
    return 5;
  }
  if (p.qcStatus !== "lolos") return 6;
  if (!p.receivedAt && p.packingStatus !== "diterima") return 7;
  if (!p.hppValidatedAt) return 8;
  return 9;
}

/** Di tangan siapa sekarang (untuk daftar PO). */
export function pipelineHolder(stage: number, qcOfficerName: string, currentVendor: string): string {
  switch (stage) {
    case 2: return "Dhani/Nella";
    case 3: return "Okta";
    case 4:
    case 5: return currentVendor ? `Vendor: ${currentVendor}` : "Basith/Humam";
    case 6: return qcOfficerName || "Humam";
    case 7: return "Fatma/Humam";
    case 8: return "Finance";
    case 9: return "Nella/Finance";
    case 10: return "—";
    default: return "Okta";
  }
}

/* ── Papan 5 fase dashboard (tahap 3 swimlane, 2026-12-23) ─────────────
 * Meniru kolom bagan mulai PO (fase Permintaan tidak masuk aplikasi):
 * PO & SPK (1-2) → Bahan & cetak (3-4) → Finishing (5) →
 * QC & kirim (6-7) → Tagih & bayar (8-9). */

export const PHASES = [
  { key: "po-spk", label: "PO & SPK", stages: [1, 2], gradient: "from-[#2563eb] to-[#1e3a8a]" },
  { key: "bahan-cetak", label: "Bahan & cetak", stages: [3, 4], gradient: "from-[#0891b2] to-[#164e63]" },
  { key: "finishing", label: "Finishing", stages: [5], gradient: "from-[#9333ea] to-[#581c87]" },
  { key: "qc-kirim", label: "QC & kirim", stages: [6, 7], gradient: "from-[#f97316] to-[#9a3412]" },
  { key: "tagih-bayar", label: "Tagih & bayar", stages: [8, 9], gradient: "from-[#16a34a] to-[#14532d]" },
] as const;

export type PhaseKey = (typeof PHASES)[number]["key"];

export function phaseOfStage(stage: number): (typeof PHASES)[number] | null {
  return PHASES.find((p) => (p.stages as readonly number[]).includes(stage)) ?? null;
}

export function phaseByKey(key: string): (typeof PHASES)[number] | null {
  return PHASES.find((p) => p.key === key) ?? null;
}

/* ── Antrean penanggung jawab ("Perhatian hari ini") ────────────────────
 * Dari tahap aktif + sub-status PO ditentukan: ini antrean siapa,
 * menunggu apa. Kunci penanggung juga dipakai filter daftar PO
 * (?penanggung=...). usernames = akun yang antreannya ini (untuk
 * menonjolkan "Antrean kamu" bagi pengguna yang login). */

export const HOLDER_OPTIONS = [
  { key: "okta", label: "Okta (Purchasing)" },
  { key: "dhani", label: "Dhani (Desain)" },
  { key: "nella", label: "Nella (SPK & Tagih)" },
  { key: "koordinator", label: "Basith/Humam (Koordinator Vendor)" },
  { key: "qc", label: "Petugas QC yang ditunjuk" },
  { key: "fatma", label: "Fatma/Humam (Packing & kirim)" },
  { key: "finance", label: "Finance" },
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

/** Antrean siapa PO ini sekarang; null bila sudah selesai/lunas. */
export function queueOf(stage: number, p: QueueFields): QueueInfo | null {
  switch (stage) {
    case 1:
      return { holderKey: "okta", holderLabel: "Okta", action: "PO baru tercatat", usernames: ["okta"] };
    case 2: {
      const kurang: string[] = [];
      if (!p.designAccCustomerAt) kurang.push("ACC pelanggan");
      if (!p.designAccPrintAt) kurang.push("ACC percetakan");
      if (kurang.length > 0) {
        return { holderKey: "dhani", holderLabel: "Dhani", action: `desain menunggu ${kurang.join(" + ")}`, usernames: ["dhani"] };
      }
      return { holderKey: "nella", holderLabel: "Nella", action: "SPK menunggu diterbitkan", usernames: ["nella"] };
    }
    case 3:
      return {
        holderKey: "okta",
        holderLabel: "Okta",
        action: `kesiapan bahan (${(MATERIAL_STATUS_LABEL[p.materialStatus] ?? p.materialStatus).toLowerCase()})`,
        usernames: ["okta"],
      };
    case 4:
      return { holderKey: "koordinator", holderLabel: "Basith/Humam", action: "cetak di vendor berjalan", usernames: ["basith", "humam"] };
    case 5:
      return { holderKey: "koordinator", holderLabel: "Basith/Humam", action: "finishing berjalan", usernames: ["basith", "humam"] };
    case 6:
      if (p.qcStatus === "reject") {
        return { holderKey: "koordinator", holderLabel: "Basith", action: "keputusan reject QC menunggu", usernames: ["basith"] };
      }
      return {
        holderKey: "qc",
        holderLabel: p.qcOfficerName || "Humam",
        action: "menunggu QC",
        usernames: [p.qcOfficerUsername || "humam"],
      };
    case 7:
      return {
        holderKey: "fatma",
        holderLabel: "Fatma/Humam",
        action: `packing & kirim (${(PACKING_STATUS_LABEL[p.packingStatus] ?? p.packingStatus).toLowerCase()})`,
        usernames: ["fatma", "humam"],
      };
    case 8:
      return { holderKey: "finance", holderLabel: "Finance", action: "HPP menunggu validasi", usernames: ["finance"] };
    case 9:
      if (p.invoiceStatus === "siap_tagih") {
        return { holderKey: "nella", holderLabel: "Nella", action: "siap ditagih — faktur Kledo menunggu diterbitkan", usernames: ["nella"] };
      }
      return { holderKey: "nella", holderLabel: "Nella", action: "menunggu pembayaran pelanggan", usernames: ["nella"] };
    default:
      return null;
  }
}
