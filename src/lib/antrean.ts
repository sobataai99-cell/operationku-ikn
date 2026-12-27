import { isFullAccessRole } from "./rbac";

/**
 * Antrean Produksi sebagai sub-menu sidebar (Amir 2026-12-24):
 * Menunggu Bahan, Desain & SPK, Cetak, Finishing, Pond, Perakitan,
 * QC & Packing, Pengiriman. Tiap sub-menu halaman sendiri; yang tampil mengikuti
 * kewenangan tahapan role login (modul matriks tetap "Antrean").
 * Menunggu Bahan dikawal Purchasing tanpa tombol ACC —
 * konfirmasi BOM/ACC naik Desain di menu BOM dan Stock.
 */

export type AntreanTab = {
  key: string;
  label: string;
  href: string;
  stages: number[];
  roles: string[];
  owner: string;
};

export const ANTREAN_TABS: AntreanTab[] = [
  { key: "menunggu-bahan", label: "Menunggu Bahan", href: "/antrean/menunggu-bahan", stages: [1, 2], roles: ["Purchasing"], owner: "Purchasing" },
  { key: "desain", label: "Desain & SPK", href: "/antrean/desain", stages: [3], roles: ["Desain", "Admin SPK & Tagih"], owner: "Desain (ACC) • Admin SPK (SPK)" },
  { key: "cetak", label: "Cetak", href: "/antrean/cetak", stages: [4], roles: ["Koordinator Vendor"], owner: "Koordinator Vendor — vendor terpantau" },
  { key: "finishing", label: "Finishing", href: "/antrean/finishing", stages: [5], roles: ["Koordinator Vendor"], owner: "Koordinator Vendor — vendor terpantau" },
  { key: "pond", label: "Pond", href: "/antrean/pond", stages: [6], roles: ["Koordinator Vendor"], owner: "Koordinator Vendor — vendor terpantau" },
  { key: "perakitan", label: "Perakitan", href: "/antrean/perakitan", stages: [7], roles: ["Koordinator Vendor"], owner: "Koordinator Vendor — vendor terpantau" },
  { key: "qc-packing", label: "QC & Packing", href: "/antrean/qc-packing", stages: [8], roles: ["Koordinator Vendor", "Admin Produksi"], owner: "Petugas QC ditunjuk" },
  { key: "pengiriman", label: "Pengiriman", href: "/antrean/pengiriman", stages: [9], roles: ["Admin Produksi", "Koordinator Vendor"], owner: "Pengiriman" },
];

export function antreanTabByKey(key: string): AntreanTab | null {
  const alias: Record<string, string> = {
    bahan: "menunggu-bahan",
    qc: "qc-packing",
    kirim: "pengiriman",
  };
  const k = alias[key] ?? key;
  return ANTREAN_TABS.find((t) => t.key === k) ?? null;
}

export function visibleAntreanTabs(role: string | string[], isQcOfficer = false): AntreanTab[] {
  const roles = Array.isArray(role) ? role : [role];
  if (roles.some(isFullAccessRole)) return ANTREAN_TABS;
  return ANTREAN_TABS.filter(
    (t) => t.roles.some((r) => roles.includes(r)) || (t.key === "qc-packing" && isQcOfficer),
  );
}
