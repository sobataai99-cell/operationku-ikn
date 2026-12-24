import type { BomItemView, PoView, StockPositionView } from "./data";
import { materialReady } from "./pipeline";

/**
 * Ketersediaan BOM terhadap stok universal (semua posisi).
 * Antrean konfirmasi urut deadline terdekat; kebutuhan PO yang antre
 * di atasnya diperhitungkan sebagai cadangan supaya stok yang sama
 * tidak dijanjikan dua kali. Satu hitungan dipakai halaman BOM dan
 * Stock, sub-menu Menunggu Bahan, dan gerbang ACC di server.
 */

export type BomLineCheck = {
  item: BomItemView;
  totalStock: number;
  reservedBefore: number;
  free: number;
  short: number;
  positions: StockPositionView[];
};

export type BomCheck = {
  po: PoView;
  lines: BomLineCheck[];
  state: "belum-bom" | "cukup" | "kurang" | "sebagian";
  canAcc: boolean;
};

/** PO yang menunggu konfirmasi bahan (tahapan Cek Bahan). */
export function confirmationQueue(pos: PoView[]): PoView[] {
  return pos
    .filter((p) => !materialReady(p.materialStatus) && p.pipelineStage <= 2)
    .sort(
      (a, b) =>
        (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31") ||
        a.poDate.localeCompare(b.poDate) ||
        a.id.localeCompare(b.id),
    );
}

export function checkBomQueue(queue: PoView[], positions: StockPositionView[]): BomCheck[] {
  const reserved = new Map<number, number>();
  return queue.map((po) => {
    const lines: BomLineCheck[] = po.bomItems.map((item) => {
      const posOf = positions
        .filter((x) => x.materialId === item.materialId)
        .sort((a, b) => (a.vendor === "" ? -1 : b.vendor === "" ? 1 : a.vendor.localeCompare(b.vendor, "id")));
      const totalStock = posOf.reduce((s, x) => s + x.qty, 0);
      const reservedBefore = reserved.get(item.materialId) ?? 0;
      const free = totalStock - reservedBefore;
      return {
        item,
        totalStock,
        reservedBefore,
        free,
        short: Math.max(item.qty - free, 0),
        positions: posOf,
      };
    });
    // Kebutuhan PO ini menjadi cadangan untuk PO di bawahnya.
    for (const l of lines) {
      reserved.set(l.item.materialId, (reserved.get(l.item.materialId) ?? 0) + l.item.qty);
    }
    const state: BomCheck["state"] =
      po.bomItems.length === 0
        ? "belum-bom"
        : lines.every((l) => l.short === 0)
          ? "cukup"
          : lines.every((l) => l.short > 0)
            ? "kurang"
            : "sebagian";
    return { po, lines, state, canAcc: state === "cukup" };
  });
}

export function checkOnePo(po: PoView, allPos: PoView[], positions: StockPositionView[]): BomCheck {
  const queue = confirmationQueue(allPos);
  const checks = checkBomQueue(queue, positions);
  return (
    checks.find((c) => c.po.id === po.id) ?? {
      po,
      lines: [],
      state: po.bomItems.length === 0 ? "belum-bom" : "kurang",
      canAcc: false,
    }
  );
}

/** Warna thumbnail posisi stok: Gudang biru, vendor warna tetap dari nama. */
const VENDOR_COLORS = [
  { bg: "#7c3aed", soft: "#ede9fe" },
  { bg: "#ea580c", soft: "#ffedd5" },
  { bg: "#0f766e", soft: "#ccfbf1" },
  { bg: "#db2777", soft: "#fce7f3" },
  { bg: "#b45309", soft: "#fef3c7" },
  { bg: "#15803d", soft: "#dcfce7" },
  { bg: "#be123c", soft: "#ffe4e6" },
  { bg: "#4338ca", soft: "#e0e7ff" },
] as const;

export function positionColor(vendor: string): { bg: string; soft: string } {
  if (!vendor) return { bg: "#1d4ed8", soft: "#dbeafe" };
  let h = 0;
  for (let i = 0; i < vendor.length; i++) h = (h * 31 + vendor.charCodeAt(i)) >>> 0;
  return VENDOR_COLORS[h % VENDOR_COLORS.length];
}

export function vendorInitials(vendor: string): string {
  if (!vendor) return "";
  return vendor
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}
