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
