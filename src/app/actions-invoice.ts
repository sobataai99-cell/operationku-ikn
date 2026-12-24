"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { can, moduleLevel } from "@/lib/rbac";
import { parseInvoiceFile, type ParsedInvoiceRow } from "@/lib/invoice-import";
import { todayIso } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { recordSyncLog } from "@/lib/sync-log";

/**
 * Upload Data Invoice Vendor (Amir 2026-12-24): pratinjau + impor
 * templat, sama pola PO. Nomor invoice sama dilewati (tidak dobel);
 * vendor dicocokkan nama, PO/SO dicocokkan nomor PO atau SO Kledo,
 * proses dicocokkan tahapan vendor PO itu bila ada. Log sinkron
 * jenis invoice-vendor untuk card biru di halaman Invoice Vendor.
 */

export type InvoiceImportPreviewRow = ParsedInvoiceRow & {
  state: "siap" | "sudah-ada" | "bermasalah";
};
export type InvoiceImportPreview = {
  ok: boolean;
  error?: string;
  total: number;
  siap: number;
  sudahAda: number;
  bermasalah: number;
  contohDilewati: number;
  rows: InvoiceImportPreviewRow[];
};
export type InvoiceImportResult = {
  ok: boolean;
  error?: string;
  masuk: number;
  dilewati: number;
  gagal: number;
  contohDilewati: number;
  gagalDetail: string[];
};

async function bolehKelola(): Promise<boolean> {
  return can(await moduleLevel("Invoice"), "kelola");
}

async function readUpload(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { rows: [] as ParsedInvoiceRow[], contohDilewati: 0, error: "Pilih file templat dulu (.xlsx atau .csv)." };
  if (!/\.(xlsx|csv)$/i.test(file.name))
    return { rows: [] as ParsedInvoiceRow[], contohDilewati: 0, error: "File harus .xlsx atau .csv dari templat resmi." };
  return parseInvoiceFile(Buffer.from(await file.arrayBuffer()), file.name);
}

type Refs = {
  vendorByName: Map<string, number>;
  poByRef: Map<string, string>;
  existingInvoices: Set<string>;
  stageByPoProcess: Map<string, number>;
};

async function loadRefs(): Promise<Refs> {
  const [vendors, pos, invoices, stages, processes] = await Promise.all([
    db!.select().from(schema.vendors),
    db!.select({ id: schema.pos.id, kledoNo: schema.pos.kledoNo }).from(schema.pos),
    db!.select({ invoiceNo: schema.vendorInvoices.invoiceNo }).from(schema.vendorInvoices),
    db!.select().from(schema.poStages),
    db!.select().from(schema.processes),
  ]);
  const procName = new Map(processes.map((p) => [p.id, p.name.toLowerCase()]));
  return {
    vendorByName: new Map(vendors.map((v) => [v.name.toLowerCase(), v.id])),
    poByRef: new Map(
      pos.flatMap((p) => [
        [p.id.toLowerCase(), p.id] as const,
        ...(p.kledoNo ? [[p.kledoNo.toLowerCase(), p.id] as const] : []),
      ]),
    ),
    existingInvoices: new Set(invoices.map((i) => i.invoiceNo.toLowerCase())),
    stageByPoProcess: new Map(
      stages.map((s) => [`${s.poId}|${procName.get(s.processId) ?? ""}|${s.vendorId}`, s.id]),
    ),
  };
}

function annotate(rows: ParsedInvoiceRow[], refs: Refs): InvoiceImportPreviewRow[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    if (r.problem) return { ...r, state: "bermasalah" as const };
    if (!refs.vendorByName.has(r.vendor.toLowerCase()))
      return { ...r, state: "bermasalah" as const, problem: `Vendor "${r.vendor}" tidak terdaftar` };
    if (!refs.poByRef.has(r.poRef.toLowerCase()))
      return { ...r, state: "bermasalah" as const, problem: `PO/SO "${r.poRef}" tidak ditemukan` };
    const key = r.invoiceNo.toLowerCase();
    if (refs.existingInvoices.has(key) || seen.has(key))
      return { ...r, state: "sudah-ada" as const, problem: "Nomor invoice sudah tercatat — dilewati, tidak dobel" };
    seen.add(key);
    return { ...r, state: "siap" as const };
  });
}

export async function previewInvoiceImport(formData: FormData): Promise<InvoiceImportPreview> {
  const empty = { total: 0, siap: 0, sudahAda: 0, bermasalah: 0, contohDilewati: 0, rows: [] };
  if (!db) return { ok: false, error: "Database belum terhubung.", ...empty };
  if (!(await bolehKelola())) return { ok: false, error: "Hak aksesmu tidak bisa mengimpor invoice vendor.", ...empty };
  const { rows, contohDilewati, error } = await readUpload(formData);
  if (error) return { ok: false, error, ...empty };
  const annotated = annotate(rows, await loadRefs());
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

export async function importInvoices(formData: FormData): Promise<InvoiceImportResult> {
  const base = { masuk: 0, dilewati: 0, gagal: 0, contohDilewati: 0, gagalDetail: [] as string[] };
  if (!db) return { ok: false, error: "Database belum terhubung.", ...base };
  if (!(await bolehKelola())) return { ok: false, error: "Hak aksesmu tidak bisa mengimpor invoice vendor.", ...base };
  const { rows, contohDilewati, error } = await readUpload(formData);
  if (error) return { ok: false, error, ...base, contohDilewati };
  const refs = await loadRefs();
  const annotated = annotate(rows, refs);
  const result: InvoiceImportResult = { ok: true, ...base, contohDilewati };
  let lastInvoiceNo = "";
  for (const r of annotated) {
    if (r.state === "sudah-ada") { result.dilewati++; continue; }
    if (r.state === "bermasalah") {
      result.gagal++;
      result.gagalDetail.push(`Baris ${r.line} (${r.invoiceNo || "?"}): ${r.problem}`);
      continue;
    }
    try {
      const vendorId = refs.vendorByName.get(r.vendor.toLowerCase())!;
      const poId = refs.poByRef.get(r.poRef.toLowerCase())!;
      const stageId = r.process
        ? (refs.stageByPoProcess.get(`${poId}|${r.process.toLowerCase()}|${vendorId}`) ?? null)
        : null;
      await db.insert(schema.vendorInvoices).values({
        invoiceNo: r.invoiceNo,
        vendorId,
        poId,
        stageId,
        date: r.date || todayIso(),
        amount: r.amount,
        status: "belum",
        note: "Sinkron manual dari templat (invoice resmi di Kledo)",
        processName: r.process,
        source: "impor-file",
      });
      result.masuk++;
      lastInvoiceNo = r.invoiceNo;
    } catch (e) {
      result.gagal++;
      result.gagalDetail.push(`Baris ${r.line} (${r.invoiceNo}): ${e instanceof Error ? e.message : "gagal"}`);
    }
  }
  if (result.masuk > 0) {
    const user = await getSessionUser();
    await recordSyncLog({
      source: "impor-file",
      kind: "invoice-vendor",
      poCount: result.masuk,
      lastPoNo: lastInvoiceNo,
      note: "Upload Data templat invoice vendor",
      actor: user?.name ?? "",
    });
  }
  for (const p of ["/invoice", "/hpp", "/vendor/history", "/"]) revalidatePath(p);
  return result;
}
