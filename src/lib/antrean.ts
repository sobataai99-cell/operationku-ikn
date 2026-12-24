import { isFullAccessRole } from "./rbac";

/**
 * Antrean Produksi (Amir 2026-12-24, usulan 1 kajian PrintPoint):
 * layar kerja per tahap — tiap tahap dipegang orang berbeda-beda
 * meskipun divendorkan. Dashboard tetap layar pantau; antrean tempat
 * bekerja. Tab yang tampil mengikuti kewenangan tahap role yang login,
 * sama dengan hak ubah tahap di panel pipeline detail PO.
 */

export type AntreanTab = {
  key: string;
  label: string;
  /** Tahap pipeline 9 tahap yang masuk tab ini. */
  stages: number[];
  /** Role pemegang tahap ini (Admin/Konsultan Sistem selalu semua). */
  roles: string[];
  owner: string;
};

export const ANTREAN_TABS: AntreanTab[] = [
  { key: "desain", label: "Desain & SPK", stages: [2], roles: ["Desain", "Admin SPK & Tagih"], owner: "Dhani (ACC) • Nella (SPK)" },
  { key: "bahan", label: "Kesiapan Bahan", stages: [3], roles: ["Purchasing"], owner: "Okta" },
  { key: "cetak", label: "Cetak", stages: [4], roles: ["Koordinator Vendor"], owner: "Basith/Humam + vendor cetak" },
  { key: "finishing", label: "Finishing", stages: [5], roles: ["Koordinator Vendor"], owner: "Basith/Humam + vendor/internal" },
  { key: "qc", label: "QC", stages: [6], roles: ["Koordinator Vendor"], owner: "Petugas QC yang ditunjuk" },
  { key: "kirim", label: "Packing & Kirim", stages: [7], roles: ["Admin Produksi", "Koordinator Vendor"], owner: "Fatma/Humam" },
  { key: "tagih", label: "Tagih & Bayar", stages: [8, 9], roles: ["Finance", "Admin SPK & Tagih"], owner: "Finance (validasi HPP) • Nella (tagih)" },
];

export function antreanTabByKey(key: string): AntreanTab | null {
  return ANTREAN_TABS.find((t) => t.key === key) ?? null;
}

/**
 * Tab yang boleh dilihat pengguna: sesuai role pemegang tahap.
 * Petugas QC yang ditunjuk per PO juga melihat tab QC walau role-nya
 * bukan Koordinator (isQcOfficer dihitung dari PO tahap QC yang ada).
 */
export function visibleAntreanTabs(role: string, isQcOfficer = false): AntreanTab[] {
  if (isFullAccessRole(role)) return ANTREAN_TABS;
  return ANTREAN_TABS.filter(
    (t) => t.roles.includes(role) || (t.key === "qc" && isQcOfficer),
  );
}
