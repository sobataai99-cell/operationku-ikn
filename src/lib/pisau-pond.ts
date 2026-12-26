import { asc, desc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { isPondProcess } from "./pipeline";
import { formatDateTimeWib } from "./format";

/**
 * Pelacakan Pisau Pond (Amir 2026-12-25): pisau pond milik IKN sendiri
 * yang berpindah-pindah antar vendor pond. Satu data yang sama dibaca
 * dua halaman: Data Master › Pisau Pond (mendaftarkan/mengubah master
 * aset: SKU, nama/produk, pelanggan, ukuran, kondisi) dan BOM dan
 * Stock › Pisau Pond dalam daftar "Stok Bahan dan Peralatan"
 * (memantau posisi terakhir + riwayat + pindah). Tidak dobel tabel.
 */

export const PISAU_CONDITIONS = [
  { id: "baik", label: "Baik" },
  { id: "perlu_servis", label: "Perlu servis" },
  { id: "rusak", label: "Rusak" },
] as const;

export function pisauConditionLabel(condition: string): string {
  return PISAU_CONDITIONS.find((c) => c.id === condition)?.label ?? condition;
}

export type PisauMoveView = {
  id: number;
  fromLabel: string; // "Gudang" | "Di Vendor X" | "—" (baru terdaftar)
  toLabel: string;
  poId: string;
  poLabel: string; // SO utama / nomor PO
  note: string;
  actorName: string;
  actorRole: string;
  createdAt: string; // ISO instant
};

export type PisauView = {
  id: number;
  sku: string;
  /** Jenis perlengkapan: Pisau Pond | Plat | Film | Klise | ... */
  jenis: string;
  name: string;
  customer: string;
  size: string;
  condition: string;
  vendorId: number | null;
  vendor: string; // "" = Gudang
  positionLabel: string; // "Gudang" | "Di Vendor X"
  positionSince: string; // ISO instant
  positionSinceLabel: string; // tanggal + jam WIB
  note: string;
  isExample: boolean;
  /** PO yang sedang memakai pisau ini (tahap Pond masih berjalan). */
  currentPo: { id: string; label: string; vendor: string } | null;
  moves: PisauMoveView[];
};

export type PondVendorOption = { id: number; name: string };

const OPEN_STAGE = ["dikirim", "diterima", "dikerjakan"];

export const PERLENGKAPAN_JENIS = ["Pisau Pond", "Plat", "Film", "Klise"] as const;

export type EquipmentOption = {
  id: number;
  sku: string;
  jenis: string;
  name: string;
  customer: string;
  size: string;
  condition: string;
  vendorId: number | null;
  positionLabel: string;
  /** PO lain yang sedang memakai (tahap belum selesai), "" bila bebas. */
  busyPoId: string;
  busyPoLabel: string;
};

/** Pilihan perlengkapan cetak untuk pop-up Tentukan Vendor. */
export async function loadEquipmentOptions(): Promise<EquipmentOption[]> {
  const all = await loadPisauPond();
  return all.map((x) => ({
    id: x.id,
    sku: x.sku,
    jenis: x.jenis,
    name: x.name,
    customer: x.customer,
    size: x.size,
    condition: x.condition,
    vendorId: x.vendorId,
    positionLabel: x.positionLabel,
    busyPoId: x.currentPo?.id ?? "",
    busyPoLabel: x.currentPo?.label ?? "",
  }));
}

/** Vendor yang bisa mengerjakan Pond (tujuan posisi Di Vendor). */
export async function loadPondVendors(): Promise<PondVendorOption[]> {
  if (!db) return [];
  try {
    const [vends, procs, links] = await Promise.all([
      db.select().from(schema.vendors).orderBy(asc(schema.vendors.name)),
      db.select().from(schema.processes),
      db.select().from(schema.vendorProcesses),
    ]);
    const pondProcIds = new Set(procs.filter((p) => isPondProcess(p.name)).map((p) => p.id));
    const pondVendorIds = new Set(links.filter((l) => pondProcIds.has(l.processId)).map((l) => l.vendorId));
    return vends.filter((v) => v.active && pondVendorIds.has(v.id)).map((v) => ({ id: v.id, name: v.name }));
  } catch {
    return [];
  }
}

export async function loadPisauPond(): Promise<PisauView[]> {
  if (!db) return [];
  try {
    const [rows, moves, vends, stages, pos, stageEquipment] = await Promise.all([
      db.select().from(schema.pisauPond).orderBy(asc(schema.pisauPond.sku)),
      db.select().from(schema.pisauPondMoves).orderBy(desc(schema.pisauPondMoves.id)),
      db.select().from(schema.vendors),
      db.select().from(schema.poStages),
      db.select().from(schema.pos),
      db.select().from(schema.stageEquipment).catch(() => []),
    ]);
    const vName = (id: number | null) => (id ? (vends.find((v) => v.id === id)?.name ?? "") : "");
    const posLabel = (id: number | null) => (id ? `Di Vendor ${vName(id)}` : "Gudang");
    const poLabel = (poId: string) => {
      const p = pos.find((x) => x.id === poId);
      return p && p.kledoNo && p.kledoNo !== p.id ? p.kledoNo : poId;
    };
    return rows.map((r) => {
      const openStage =
        stages
          .filter(
            (s) =>
              OPEN_STAGE.includes(s.status) &&
              (s.pisauPondId === r.id ||
                stageEquipment.some((e) => e.stageId === s.id && e.equipmentId === r.id)),
          )
          .sort((a, b) => b.id - a.id)[0];
      return {
        id: r.id,
        sku: r.sku,
        jenis: r.jenis ?? "Pisau Pond",
        name: r.name,
        customer: r.customer,
        size: r.size,
        condition: r.condition,
        vendorId: r.vendorId,
        vendor: vName(r.vendorId),
        positionLabel: posLabel(r.vendorId),
        positionSince: r.positionSince.toISOString(),
        positionSinceLabel: formatDateTimeWib(r.positionSince),
        note: r.note,
        isExample: r.isExample,
        currentPo: openStage
          ? { id: openStage.poId, label: poLabel(openStage.poId), vendor: vName(openStage.vendorId) }
          : null,
        moves: moves
          .filter((m) => m.pisauId === r.id)
          .map((m) => ({
            id: m.id,
            fromLabel: m.note.startsWith("Pisau terdaftar") && m.fromVendorId === m.toVendorId ? "—" : posLabel(m.fromVendorId),
            toLabel: posLabel(m.toVendorId),
            poId: m.poId ?? "",
            poLabel: m.poId ? poLabel(m.poId) : "",
            note: m.note,
            actorName: m.actorName,
            actorRole: m.actorRole,
            createdAt: m.createdAt.toISOString(),
          })),
      };
    });
  } catch {
    return [];
  }
}
