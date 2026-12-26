"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { can, moduleLevel } from "@/lib/rbac";
import { parsePoFile, type ParsedPoRow } from "@/lib/po-import";
import { todayIso } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { recordSyncLog } from "@/lib/sync-log";
import { ensurePlannedStages } from "@/lib/planned-stages";
import {
  computePipelineStage,
  isCetakProcess,
  isPondProcess,
  selectedFromTemplate,
  serializeFinishingPlan,
} from "@/lib/pipeline";

/**
 * Aksi halaman Pesanan (PO): pratinjau + impor templat (Amir 2026-12-23).
 * Hanya level Pesanan (PO) ≥ kelola. File tidak disimpan; parsing di server.
 */

export type PoImportPreviewRow = ParsedPoRow & { state: "siap" | "sudah-ada" | "bermasalah" };
export type PoImportPreview = {
  ok: boolean;
  error?: string;
  total: number;
  siap: number;
  sudahAda: number;
  bermasalah: number;
  contohDilewati: number;
  rows: PoImportPreviewRow[]; // maks 10 baris pertama untuk pratinjau
};
export type PoImportResult = {
  ok: boolean;
  error?: string;
  masuk: number;
  dilewati: number;
  gagal: number;
  contohDilewati: number;
  gagalDetail: string[];
};

async function bolehKelolaPo(): Promise<boolean> {
  return can(await moduleLevel("Pesanan (PO)"), "kelola");
}

async function readUpload(formData: FormData): Promise<{ rows: ParsedPoRow[]; contohDilewati: number; error?: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { rows: [], contohDilewati: 0, error: "Pilih file templat dulu (.xlsx atau .csv)." };
  if (!/\.(xlsx|csv)$/i.test(file.name)) return { rows: [], contohDilewati: 0, error: "File harus .xlsx atau .csv dari templat resmi." };
  const buffer = Buffer.from(await file.arrayBuffer());
  return parsePoFile(buffer, file.name);
}

async function finishingValidNames(): Promise<string[]> {
  if (!db) return [];
  const procs = await db.select().from(schema.processes);
  return procs
    .filter((x) => x.active && !isCetakProcess(x.name) && !isPondProcess(x.name))
    .map((x) => x.name);
}

async function existingKeys(): Promise<Set<string>> {
  const keys = new Set<string>();
  if (!db) return keys;
  const all = await db.select({ id: schema.pos.id, kledoNo: schema.pos.kledoNo }).from(schema.pos);
  for (const p of all) {
    keys.add(p.id.toLowerCase());
    if (p.kledoNo) keys.add(p.kledoNo.toLowerCase());
  }
  return keys;
}

function annotate(rows: ParsedPoRow[], existing: Set<string>, finishingValid: string[] = []): PoImportPreviewRow[] {
  const seenInFile = new Set<string>();
  return rows.map((r) => {
    const finParts = r.finishingText.split(";").map((x) => x.trim()).filter(Boolean);
    const tanpaFinishing = finParts.length === 1 && finParts[0].toLowerCase() === "tidak ada";
    if (!r.problem && !tanpaFinishing && finParts.length > 0 && finishingValid.length > 0) {
      const tidakTerdaftar = finParts.filter(
        (x) => !finishingValid.some((v) => v.toLowerCase() === x.toLowerCase()),
      );
      if (tidakTerdaftar.length > 0) {
        return { ...r, state: "bermasalah" as const, problem: `Proses finishing tidak terdaftar: ${tidakTerdaftar.join(", ")}` };
      }
    }
    if (r.problem) return { ...r, state: "bermasalah" as const };
    const key = r.id.toLowerCase();
    if (existing.has(key) || seenInFile.has(key)) {
      return { ...r, state: "sudah-ada" as const, problem: "Nomor PO sudah ada — dilewati" };
    }
    seenInFile.add(key);
    return { ...r, state: "siap" as const };
  });
}

export async function previewPoImport(formData: FormData): Promise<PoImportPreview> {
  const empty = { total: 0, siap: 0, sudahAda: 0, bermasalah: 0, contohDilewati: 0, rows: [] };
  if (!db) return { ok: false, error: "Database belum terhubung.", ...empty };
  if (!(await bolehKelolaPo())) return { ok: false, error: "Hak aksesmu tidak bisa mengimpor PO.", ...empty };
  const { rows, contohDilewati, error } = await readUpload(formData);
  if (error) return { ok: false, error, ...empty };
  const annotated = annotate(rows, await existingKeys(), await finishingValidNames());
  return {
    ok: true,
    total: annotated.length,
    siap: annotated.filter((r) => r.state === "siap").length,
    sudahAda: annotated.filter((r) => r.state === "sudah-ada").length,
    bermasalah: annotated.filter((r) => r.state === "bermasalah").length,
    contohDilewati,
    rows: annotated.slice(0, 10),
  };
}

export async function importPos(formData: FormData): Promise<PoImportResult> {
  const base = { masuk: 0, dilewati: 0, gagal: 0, contohDilewati: 0, gagalDetail: [] as string[] };
  if (!db) return { ok: false, error: "Database belum terhubung.", ...base };
  if (!(await bolehKelolaPo())) return { ok: false, error: "Hak aksesmu tidak bisa mengimpor PO.", ...base };
  const { rows, contohDilewati, error } = await readUpload(formData);
  if (error) return { ok: false, error, ...base };
  const annotated = annotate(rows, await existingKeys(), await finishingValidNames());
  const result: PoImportResult = { ok: true, ...base, contohDilewati, gagalDetail: [] };
  const actor = await getSessionUser();
  let lastImportedPoNo = "";
  for (const r of annotated) {
    if (r.state === "sudah-ada") {
      result.dilewati++;
      continue;
    }
    if (r.state === "bermasalah") {
      result.gagal++;
      result.gagalDetail.push(`Baris ${r.line}: ${r.problem}`);
      continue;
    }
    try {
      const validNames = await finishingValidNames();
      const dariTemplat = selectedFromTemplate(r.finishingText, r.skippedText);
      const finishingPlan = validNames.filter((nama) =>
        dariTemplat.finishingPlan.some((x) => x.toLowerCase() === nama.toLowerCase()),
      );
      await db.insert(schema.pos).values({
        id: r.id,
        kledoNo: r.kledoNo || r.id,
        customer: r.customer,
        product: r.product,
        qty: r.qty,
        unit: r.unit,
        poDate: r.poDate || todayIso(),
        dueDate: r.dueDate,
        status: "berjalan",
        notes: r.notes,
        isExample: false,
        selectedStages: dariTemplat.selectedStages,
        finishingPlan: serializeFinishingPlan(finishingPlan),
        pipelineStage: computePipelineStage(
          {
            spkNo: "", materialStatus: "cek_stok", qcStatus: "menunggu", qcRejectTarget: "",
            packingStatus: "belum", receivedAt: "", hppValidatedAt: "", invoiceStatus: "belum",
            selectedStages: dariTemplat.selectedStages,
            finishingPlan: serializeFinishingPlan(finishingPlan),
          },
          [],
        ),
      });
      await db.insert(schema.hppRegisters).values({ poId: r.id, shippingCost: 0, otherCost: 0 });
      if (r.bomText) {
        const mats = await db.select().from(schema.materials);
        for (const part of r.bomText.split(";")) {
          const [namePart, qtyPart] = part.split(":").map((x) => x?.trim() ?? "");
          const qty = Number(String(qtyPart).replace(/[^0-9]/g, ""));
          const mat = mats.find(
            (m) => m.name.toLowerCase() === namePart.toLowerCase() || m.sku.toLowerCase() === namePart.toLowerCase(),
          );
          if (!mat || qty <= 0) throw new Error(`BOM "${part.trim()}" tidak terbaca / bahan tidak terdaftar`);
          await db
            .insert(schema.poBomItems)
            .values({ poId: r.id, materialId: mat.id, qty, unit: mat.unit })
            .onConflictDoNothing();
        }
      }
      await db.insert(schema.poStageEvents).values({
        poId: r.id, stage: 1, stageKey: "po",
        event: "PO tercatat dari impor templat — tahapan mengikuti kolom Finishing/Tahapan dilewati",
        actorName: actor?.name ?? "", actorRole: actor?.role ?? "",
      });
      await ensurePlannedStages(r.id).catch(() => undefined);
      result.masuk++;
      lastImportedPoNo = r.id;
    } catch (e) {
      result.gagal++;
      result.gagalDetail.push(`Baris ${r.line} (${r.id}): ${e instanceof Error ? e.message : "gagal disimpan"}`);
    }
  }
  // Log history untuk keterangan sinkron di halaman PO (Amir 2026-12-24).
  // Hanya impor yang benar-benar memasukkan PO yang dicatat — impor
  // 0 masuk tidak menggeser keterangan "impor file terakhir".
  if (result.masuk > 0) {
    await recordSyncLog({
      source: "impor-file",
      poCount: result.masuk,
      lastPoNo: lastImportedPoNo,
      note: `Impor templat: ${result.masuk} masuk, ${result.dilewati} dilewati, ${result.gagal} gagal`,
      actor: actor?.name ?? "",
    });
  }
  revalidatePath("/");
  revalidatePath("/po");
  revalidatePath("/bahan");
  revalidatePath("/bahan/daftar");
  revalidatePath("/antrean/menunggu-bahan");
  return result;
}
