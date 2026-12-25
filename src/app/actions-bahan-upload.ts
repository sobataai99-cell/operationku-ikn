"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { can, moduleLevel } from "@/lib/rbac";
import { parseBahanFile, type ParsedBahanRow } from "@/lib/bahan-import";
import { todayIso } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { recordSyncLog } from "@/lib/sync-log";

/**
 * Upload Data stok bahan dari Kledo (Amir 2026-12-25), bentuk sama
 * Pesanan (PO)/Invoice Vendor. Upload = POTRET SALDO POSISI: qty
 * posisi yang disebut diganti sesuai file, posisi lain tidak diubah.
 * Saldo yang diganti adalah saldo posisi yang sama dengan yang dibaca
 * Daftar Bahan/Bill Of Material — satu hitungan, tidak dobel.
 * Nama Bahan HARUS dari master Bahan terdaftar — belum terdaftar
 * tidak dibuatkan otomatis, barisnya bermasalah di pratinjau dengan
 * arahan ke Data Master › Bahan. Pencocokan memakai SKU bila terisi,
 * selain itu nama persis master; satuan mengikuti master. Vendor
 * posisi dicocokkan master vendor; baris bermasalah tidak masuk.
 * Log sinkron jenis "bahan" untuk kartu biru di Daftar Bahan.
 */

export type BahanImportPreviewRow = ParsedBahanRow & {
  state: "siap" | "bermasalah";
  posisiLabel: string;
  /** Bahan belum terdaftar di master — pratinjau menampilkan link Data Master › Bahan. */
  perluDaftarMaster: boolean;
};
export type BahanImportPreview = {
  ok: boolean;
  error?: string;
  total: number;
  siap: number;
  bermasalah: number;
  contohDilewati: number;
  rows: BahanImportPreviewRow[];
};
export type BahanImportResult = {
  ok: boolean;
  error?: string;
  masuk: number;
  gagal: number;
  contohDilewati: number;
  gagalDetail: string[];
};

async function bolehKelola(): Promise<boolean> {
  return can(await moduleLevel("Bahan"), "kelola");
}

async function readUpload(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { rows: [] as ParsedBahanRow[], contohDilewati: 0, error: "Pilih file templat dulu (.xlsx atau .csv)." };
  if (!/\.(xlsx|csv)$/i.test(file.name))
    return { rows: [] as ParsedBahanRow[], contohDilewati: 0, error: "File harus .xlsx atau .csv dari templat resmi." };
  return parseBahanFile(Buffer.from(await file.arrayBuffer()), file.name);
}

type MaterialRef = { id: number; sku: string; name: string; unit: string; avgCost: number };
type Refs = {
  materialBySku: Map<string, MaterialRef>;
  materialByName: Map<string, MaterialRef>;
  vendorByName: Map<string, { id: number; name: string }>;
};

/** "Gudang" → gudang; "Di Vendor X"/"X" → vendor X. null = tidak dikenal. */
function parsePosisi(posisi: string, refs: Refs): { vendorId: number | null; label: string } | null {
  const bersih = posisi.trim().replace(/^di\s+vendor\s+/i, "").trim();
  if (/^gudang$/i.test(bersih)) return { vendorId: null, label: "Gudang" };
  const v = refs.vendorByName.get(bersih.toLowerCase());
  return v ? { vendorId: v.id, label: `Di Vendor ${v.name}` } : null;
}

/** SKU terisi → cocokkan SKU saja; SKU kosong → nama persis master. */
function findMaterial(r: ParsedBahanRow, refs: Refs): MaterialRef | null {
  if (r.sku) return refs.materialBySku.get(r.sku.toLowerCase()) ?? null;
  return refs.materialByName.get(r.bahan.toLowerCase()) ?? null;
}

async function loadRefs(): Promise<Refs> {
  const [materials, vendors] = await Promise.all([
    db!.select().from(schema.materials),
    db!.select().from(schema.vendors),
  ]);
  const refs: MaterialRef[] = materials.map((m) => ({
    id: m.id, sku: m.sku, name: m.name, unit: m.unit, avgCost: m.avgCost,
  }));
  return {
    materialBySku: new Map(refs.map((m) => [m.sku.toLowerCase(), m])),
    materialByName: new Map(refs.map((m) => [m.name.toLowerCase(), m])),
    vendorByName: new Map(vendors.map((v) => [v.name.toLowerCase(), { id: v.id, name: v.name }])),
  };
}

function annotate(rows: ParsedBahanRow[], refs: Refs): BahanImportPreviewRow[] {
  const seenPosisi = new Set<string>();
  const seenAvg = new Map<string, number>();
  return rows.map((r) => {
    const posisi = parsePosisi(r.posisi, refs);
    const posisiLabel = posisi?.label ?? r.posisi;
    if (r.problem) return { ...r, state: "bermasalah" as const, posisiLabel, perluDaftarMaster: false };
    if (!posisi)
      return {
        ...r, state: "bermasalah" as const, posisiLabel, perluDaftarMaster: false,
        problem: `Kirim ke Mana "${r.posisi}" tidak dikenal — isi Gudang atau nama vendor terdaftar`,
      };
    const material = findMaterial(r, refs);
    if (!material)
      return {
        ...r, state: "bermasalah" as const, posisiLabel, perluDaftarMaster: true,
        problem: r.sku
          ? `SKU "${r.sku}" belum terdaftar di master Bahan — daftarkan dulu di Data Master › Bahan`
          : `Nama Bahan "${r.bahan}" belum terdaftar di master Bahan — daftarkan dulu di Data Master › Bahan`,
      };
    const bahanKey = `id:${material.id}`;
    const posisiKey = `${bahanKey}|${posisi.vendorId ?? "gudang"}`;
    if (seenPosisi.has(posisiKey))
      return {
        ...r, state: "bermasalah" as const, posisiLabel, perluDaftarMaster: false,
        problem: "Bahan + posisi yang sama muncul dua kali dalam file — gabungkan jadi satu baris",
      };
    seenPosisi.add(posisiKey);
    if (r.hargaSatuan !== null) {
      const prev = seenAvg.get(bahanKey);
      if (prev !== undefined && prev !== r.hargaSatuan)
        return {
          ...r, state: "bermasalah" as const, posisiLabel, perluDaftarMaster: false,
          problem: "Harga Satuan bahan ini beda antarbaris dalam file — samakan dulu",
        };
      seenAvg.set(bahanKey, r.hargaSatuan);
    }
    return { ...r, state: "siap" as const, posisiLabel, perluDaftarMaster: false };
  });
}

export async function previewBahanImport(formData: FormData): Promise<BahanImportPreview> {
  const empty = { total: 0, siap: 0, bermasalah: 0, contohDilewati: 0, rows: [] };
  if (!db) return { ok: false, error: "Database belum terhubung.", ...empty };
  if (!(await bolehKelola())) return { ok: false, error: "Hak aksesmu tidak bisa mengimpor stok bahan.", ...empty };
  const { rows, contohDilewati, error } = await readUpload(formData);
  if (error) return { ok: false, error, ...empty };
  const annotated = annotate(rows, await loadRefs());
  return {
    ok: true,
    total: annotated.length,
    siap: annotated.filter((r) => r.state === "siap").length,
    bermasalah: annotated.filter((r) => r.state === "bermasalah").length,
    contohDilewati,
    rows: annotated.slice(0, 10),
  };
}

export async function importBahan(formData: FormData): Promise<BahanImportResult> {
  const base = { masuk: 0, gagal: 0, contohDilewati: 0, gagalDetail: [] as string[] };
  if (!db) return { ok: false, error: "Database belum terhubung.", ...base };
  if (!(await bolehKelola())) return { ok: false, error: "Hak aksesmu tidak bisa mengimpor stok bahan.", ...base };
  const { rows, contohDilewati, error } = await readUpload(formData);
  if (error) return { ok: false, error, ...base, contohDilewati };
  const refs = await loadRefs();
  const annotated = annotate(rows, refs);
  const result: BahanImportResult = { ok: true, ...base, contohDilewati };
  let lastBahan = "";

  for (const r of annotated) {
    if (r.state === "bermasalah") {
      result.gagal++;
      result.gagalDetail.push(`Baris ${r.line} (${r.bahan || "?"}): ${r.problem}`);
      continue;
    }
    try {
      const posisi = parsePosisi(r.posisi, refs)!;
      const material = findMaterial(r, refs)!; // annotate memastikan terdaftar di master

      // Potret saldo posisi: saldo posisi ini diganti sesuai file.
      const key = posisi.vendorId ? `vendor:${posisi.vendorId}` : "gudang";
      const posRows = await db
        .select()
        .from(schema.materialStockPositions)
        .where(and(
          eq(schema.materialStockPositions.materialId, material.id),
          eq(schema.materialStockPositions.positionKey, key),
        ))
        .limit(1);
      const saldoLama = posRows[0]?.qty ?? 0;
      const delta = r.qty - saldoLama;
      if (posRows[0]) {
        await db
          .update(schema.materialStockPositions)
          .set({ qty: r.qty, updatedAt: new Date() })
          .where(eq(schema.materialStockPositions.id, posRows[0].id));
      } else {
        await db.insert(schema.materialStockPositions).values({
          materialId: material.id, vendorId: posisi.vendorId, positionKey: key, qty: r.qty,
        });
      }

      // Riwayat titipan mengikuti saldo Di Vendor supaya sisa = posisi.
      if (posisi.vendorId && delta > 0) {
        await db.insert(schema.consignments).values({
          materialId: material.id, vendorId: posisi.vendorId, qtyTitip: delta, qtyTerpakai: 0,
          date: r.tanggal || todayIso(), note: `Sinkron manual stok Kledo (potret saldo posisi)${r.supplier ? ` • Supplier ${r.supplier}` : ""}`,
        });
      } else if (posisi.vendorId && delta < 0) {
        const cons = await db
          .select()
          .from(schema.consignments)
          .where(and(
            eq(schema.consignments.materialId, material.id),
            eq(schema.consignments.vendorId, posisi.vendorId),
          ))
          .orderBy(asc(schema.consignments.id));
        let sisaKurangi = -delta;
        for (const c of cons) {
          if (sisaKurangi <= 0) break;
          const bisa = Math.min(c.qtyTitip - c.qtyTerpakai, sisaKurangi);
          if (bisa <= 0) continue;
          await db
            .update(schema.consignments)
            .set({ qtyTerpakai: c.qtyTerpakai + bisa })
            .where(eq(schema.consignments.id, c.id));
          sisaKurangi -= bisa;
        }
      }

      // Total bahan = jumlah semua posisi (satu hitungan Daftar Bahan).
      const semuaPosisi = await db
        .select()
        .from(schema.materialStockPositions)
        .where(eq(schema.materialStockPositions.materialId, material.id));
      const qtyBaru = semuaPosisi.reduce((s, x) => s + x.qty, 0);
      const mRows = await db.select().from(schema.materials).where(eq(schema.materials.id, material.id)).limit(1);
      const mLama = mRows[0];
      const avgBaru = r.hargaSatuan ?? mLama.avgCost;
      await db
        .update(schema.materials)
        .set({
          qtyOnHand: qtyBaru,
          avgCost: avgBaru,
          totalValue: qtyBaru * avgBaru,
        })
        .where(eq(schema.materials.id, material.id));
      material.avgCost = avgBaru;
      if (delta !== 0) {
        await db.insert(schema.materialMovements).values({
          materialId: material.id,
          type: delta > 0 ? "masuk" : "pakai",
          qty: Math.abs(delta),
          unitCost: avgBaru,
          avgBefore: mLama.avgCost,
          avgAfter: avgBaru,
          qtyBefore: mLama.qtyOnHand,
          qtyAfter: qtyBaru,
          vendorId: posisi.vendorId,
          note: `Sinkron manual stok Kledo — saldo ${posisi.label} diganti ${saldoLama.toLocaleString("id-ID")} → ${r.qty.toLocaleString("id-ID")}${r.supplier ? ` • Supplier ${r.supplier}` : ""}${r.tanggal ? ` • Tanggal ${r.tanggal}` : ""}`,
        });
      }
      result.masuk++;
      lastBahan = material.name;
    } catch (e) {
      result.gagal++;
      result.gagalDetail.push(`Baris ${r.line} (${r.bahan}): ${e instanceof Error ? e.message : "gagal"}`);
    }
  }

  if (result.masuk > 0) {
    const user = await getSessionUser();
    await recordSyncLog({
      source: "impor-file",
      kind: "bahan",
      poCount: result.masuk,
      lastPoNo: lastBahan,
      note: "Upload Data templat stok bahan (potret saldo posisi)",
      actor: user?.name ?? "",
    });
  }
  for (const p of ["/bahan", "/bahan/daftar", "/master/bahan", "/antrean/menunggu-bahan", "/"]) revalidatePath(p);
  return result;
}
