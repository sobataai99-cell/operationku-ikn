import { isCetakProcess, isFinishingProcess, isPerakitanProcess, isPondProcess } from "@/lib/pipeline";

/**
 * Tipe + turunan bersama Antrean Cetak/Finishing/Pond/Perakitan (distribusi vendor
 * oleh Koordinator Vendor, pratinjau papan pantau 2026-12-26). Bentuk
 * StageLite mengikuti kontrak backend StageView (status belum_vendor,
 * kendala, equipment per tahap); VendorOption dari
 * lib/planned-stages loadVendorOptions (starred ★ tampil paling atas).
 */

export type VendorOption = { id: number; name: string; starred: boolean };

export type EquipmentOption = {
  id: number;
  sku: string;
  /** Klise / Film / Plat (Cetak) atau Pisau Pond (Pond). */
  jenis: string;
  name: string;
  customer: string;
  vendorId: number | null;
  /** "Gudang" | "Di Vendor X" — posisi terakhir perlengkapan. */
  positionLabel: string;
  condition: string;
};

export type StageEquipment = {
  id: number;
  equipmentId: number;
  sku: string;
  jenis: string;
  name: string;
  status: "menunggu" | "sudah";
  fromLabel: string;
  toLabel: string;
};

export type StageLite = {
  id: number;
  seq: number;
  process: string;
  kelompok?: string;
  vendor: string;
  vendorId: number | null;
  status: "belum_vendor" | "dikirim" | "diterima" | "dikerjakan" | "selesai" | "lanjut";
  qtyDone: number;
  qtyReject: number;
  dateOut: string;
  note: string;
  vendorNote: string;
  kendala: string;
  kendalaEta: string;
  equipment: StageEquipment[];
};

export type BomOption = {
  materialId: number;
  material: string;
  sku: string;
  qty: number;
  unit: string;
};

export type GambarKerja = { version: number; filename: string; url: string };

export type VendorTabKey = "cetak" | "finishing" | "pond" | "perakitan";

export const isVendorTab = (key: string): key is VendorTabKey =>
  key === "cetak" || key === "finishing" || key === "pond" || key === "perakitan";

/** Tahap vendor PO ini yang termasuk sub-menu antrean tersebut, urut seq. */
export function relevantStages(stages: StageLite[], tab: VendorTabKey): StageLite[] {
  const cocok =
    tab === "cetak" ? isCetakProcess
    : tab === "pond" ? isPondProcess
    : tab === "perakitan" ? isPerakitanProcess
    : isFinishingProcess;
  return [...stages].filter((s) => cocok(s.process, s.kelompok)).sort((a, b) => a.seq - b.seq);
}

/**
 * Tahap yang sedang berjalan di sub-menu ini: tahap terkait pertama
 * (urut seq) yang belum selesai — untuk Finishing/Perakitan kepingan berjalan
 * pertama yang belum selesai, kepingan lain tetap tampil sebagai chip.
 */
export function runningStage(stages: StageLite[], tab: VendorTabKey): StageLite | null {
  return (
    relevantStages(stages, tab).find((s) => s.status !== "selesai" && s.status !== "lanjut") ??
    null
  );
}

/** Label Status persis pratinjau untuk tahap berjalan. */
export function stageStatusText(tab: VendorTabKey, s: StageLite | null): string {
  if (!s) return "Menunggu vendor ditentukan Koordinator Vendor";
  if (tab === "finishing" || tab === "perakitan") {
    switch (s.status) {
      case "belum_vendor":
        return `${s.process} menunggu penentuan vendor`;
      case "dikirim":
        return `${s.process} menunggu diterima vendor`;
      case "diterima":
        return `${s.process} diterima vendor — siap dikerjakan`;
      default:
        return `${s.process} berjalan — Vendor ${s.vendor}`;
    }
  }
  switch (s.status) {
    case "belum_vendor":
      return "Menunggu penentuan vendor";
    case "dikirim":
      return "Menunggu diterima vendor";
    case "diterima":
      return "Diterima vendor — siap dikerjakan";
    default:
      return "Sedang dikerjakan vendor";
  }
}

/** Warna pill Status: oranye menunggu, biru berjalan (pratinjau .stlabel). */
export function stageStatusCls(s: StageLite | null): string {
  if (!s || s.status === "belum_vendor" || s.status === "dikirim")
    return "bg-[#ffedd5] text-[#c2410c]";
  return "bg-[#dbeafe] text-[#1e40af]";
}

/** Keadaan kepingan untuk label droplist Proses di pop-up Tentukan vendor. */
export function keadaanKepingan(s: StageLite, berjalanId: number | null): string {
  if (s.status === "selesai" || s.status === "lanjut") return "selesai";
  return s.id === berjalanId ? "berjalan" : "menunggu giliran";
}

/* Tombol aksi tabel antrean persis pratinjau (.actbtn). */
const actBase =
  "inline-block shrink-0 rounded-lg px-3 py-[7px] text-[12.5px] font-bold whitespace-nowrap text-white disabled:opacity-55";
export const actBlue = `${actBase} bg-gradient-to-br from-[#1d4ed8] to-[#1e40af] hover:from-[#1e40af] hover:to-[#1e3a8a]`;
export const actGreen = `${actBase} bg-gradient-to-br from-[#16a34a] to-[#15803d] hover:from-[#15803d] hover:to-[#166534]`;
export const actOrange = `${actBase} bg-gradient-to-br from-[#f97316] to-[#ea580c] hover:from-[#ea580c] hover:to-[#c2410c]`;
