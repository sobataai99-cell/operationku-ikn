import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";

/**
 * Log sinkronisasi PO masuk (Amir 2026-12-24).
 *
 * Keterangan di halaman PO ("terakhir disinkron dengan APP Kledo kapan:
 * tanggal, jam, no PO terakhir") dibaca dari tabel sync_log — bukan
 * dikarang. Bahasa Amir (2026-12-24): upload templat = "sinkron manual",
 * sinkron API Kledo = "otomatis"; yang ditampilkan kejadian paling baru.
 * Sinkron otomatis BELUM terhubung (menunggu contoh export + subdomain
 * IKN), jadi selama belum ada baris sumber "kledo" keterangannya
 * sinkron manual dari log impor-file terakhir.
 *
 * Modul sinkron Kledo kelak cukup memanggil recordKledoSync() sesudah
 * sinkron berhasil; keterangan di halaman PO langsung terisi sendiri.
 * Impor file (Upload Data) memanggil recordSyncLog() sumber "impor-file".
 */

export type SyncSource = "kledo" | "impor-file";
export type SyncKind = "po" | "invoice-vendor" | "bahan";

export type SyncLogEntry = {
  source: SyncSource;
  kind: SyncKind;
  syncedAt: Date;
  poCount: number;
  lastPoNo: string;
  note: string;
  actor: string;
};

/** Catat satu kejadian sinkron/impor yang memasukkan PO. Gagal catat tidak menggagalkan proses utama. */
export async function recordSyncLog(entry: {
  source: SyncSource;
  kind?: SyncKind;
  poCount: number;
  lastPoNo: string;
  note?: string;
  actor?: string;
}): Promise<void> {
  if (!db) return;
  try {
    await db.insert(schema.syncLog).values({
      source: entry.source,
      kind: entry.kind ?? "po",
      syncedAt: new Date(),
      poCount: entry.poCount,
      lastPoNo: entry.lastPoNo,
      note: entry.note ?? "",
      actor: entry.actor ?? "",
    });
  } catch {
    // Log adalah keterangan, bukan data utama — jangan gagalkan impor/sinkron.
  }
}

/** Siap dipanggil modul sinkron Kledo kelak sesudah sinkron berhasil. */
export async function recordKledoSync(entry: {
  poCount: number;
  lastPoNo: string;
  note?: string;
  actor?: string;
}): Promise<void> {
  await recordSyncLog({ source: "kledo", ...entry });
}

async function latestBySource(source: SyncSource, kind: SyncKind = "po"): Promise<SyncLogEntry | null> {
  if (!db) return null;
  try {
    const rows = await db
      .select()
      .from(schema.syncLog)
      .where(and(eq(schema.syncLog.source, source), eq(schema.syncLog.kind, kind)))
      .orderBy(desc(schema.syncLog.syncedAt), desc(schema.syncLog.id))
      .limit(1);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      source,
      kind,
      syncedAt: r.syncedAt instanceof Date ? r.syncedAt : new Date(r.syncedAt),
      poCount: r.poCount,
      lastPoNo: r.lastPoNo,
      note: r.note,
      actor: r.actor,
    };
  } catch {
    return null; // tabel belum ada / database tak terjangkau → keterangan "belum pernah"
  }
}

/** Kejadian terakhir per sumber untuk keterangan di halaman PO. */
export async function loadLatestSync(kind: SyncKind = "po"): Promise<{
  kledo: SyncLogEntry | null;
  imporFile: SyncLogEntry | null;
}> {
  const [kledo, imporFile] = await Promise.all([latestBySource("kledo", kind), latestBySource("impor-file", kind)]);
  return { kledo, imporFile };
}

/** "24 Des 2026, 04.17 WIB" — tanggal + jam Indonesia, zona Asia/Jakarta. */
export function formatSyncTimeWib(d: Date): string {
  const s = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
  return `${s} WIB`;
}
