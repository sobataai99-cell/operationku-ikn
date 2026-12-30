"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { getSessionUser, type SessionUser, hasRole } from "@/lib/auth";
import { can, isFullAccessRole, moduleLevel, hasFullAccess } from "@/lib/rbac";
import {
  catatanStageCore,
  selesaiStageCore,
  statusStageVendorCore,
  sudahSampaiPerlengkapanCore,
  tambahFinishingCore,
  tambahPerakitanCore,
  tentukanVendorCore,
  uploadGambarKerjaCore,
  type DistribusiResult,
} from "@/lib/distribusi";

/**
 * Aksi distribusi vendor (Amir 2026-12-26) untuk pop-up Tentukan
 * Vendor / Tambah Finishing/Perakitan / Catatan / Selesai tahap / Sudah sampai
 * perlengkapan / Unggah Gambar Kerja. Guard: Koordinator Vendor atau
 * Admin/Konsultan Sistem (full access). Unggah gambar kerja juga
 * boleh peran Input PO/Desain (Purchasing, Desain, Admin SPK) karena
 * gambar diunggah sekali di awal. Semua fungsi menerima FormData;
 * selain tentukanVendor juga menerima argumen posisional.
 * Return { ok, error?, message?, poId?, stageId?, version? }.
 */

export type { DistribusiResult };

function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}
function has(fd: FormData, ...names: string[]): boolean {
  return names.some((n) => fd.has(n));
}
function firstStr(fd: FormData, ...names: string[]): string {
  for (const n of names) {
    const v = str(fd.get(n));
    if (v) return v;
  }
  return "";
}
function firstNum(fd: FormData, ...names: string[]): number | undefined {
  for (const n of names) {
    if (!fd.has(n)) continue;
    const raw = str(fd.get(n));
    if (raw === "") continue;
    const v = Number(raw.replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(v)) return v;
  }
  return undefined;
}

async function guardKoordinator(): Promise<{ user: SessionUser } | { error: DistribusiResult }> {
  if (!db) return { error: { ok: false, error: "Database belum terhubung." } };
  const user = await getSessionUser();
  if (!user) return { error: { ok: false, error: "Kamu belum login." } };
  if (!hasFullAccess(user) && !hasRole(user, "Koordinator Vendor")) {
    return {
      error: {
        ok: false,
        error: "Distribusi vendor hanya bisa diubah Koordinator Vendor atau Admin/Konsultan Sistem.",
      },
    };
  }
  return { user: hasRole(user, "Koordinator Vendor") ? { ...user, role: "Koordinator Vendor" } : user };
}

async function guardUploadGambar(): Promise<{ user: SessionUser } | { error: DistribusiResult }> {
  if (!db) return { error: { ok: false, error: "Database belum terhubung." } };
  const user = await getSessionUser();
  if (!user) return { error: { ok: false, error: "Kamu belum login." } };
  const roles = ["Koordinator Vendor", "Purchasing", "Desain", "Admin SPK & Tagih", "Admin Produksi"];
  if (
    hasFullAccess(user) ||
    roles.some((r) => user.roles.includes(r)) ||
    can(await moduleLevel("Pesanan (PO)"), "kelola") ||
    can(await moduleLevel("Antrean"), "kelola")
  ) {
    return { user };
  }
  return {
    error: {
      ok: false,
      error: "Gambar kerja hanya bisa diunggah Purchasing, Desain, Admin SPK, Koordinator Vendor, atau Admin/Konsultan Sistem.",
    },
  };
}

function revalidateDistribusi(poId?: string) {
  for (const p of [
    "/", "/po", "/bahan", "/bahan/daftar", "/bahan/pisau-pond", "/master/pisau-pond",
    "/vendor/aktif", "/vendor/history", "/invoice", "/hpp", "/laporan",
    "/antrean/desain", "/antrean/cetak", "/antrean/finishing", "/antrean/pond", "/antrean/perakitan",
    "/antrean/qc-packing", "/antrean/pengiriman",
  ]) {
    revalidatePath(p);
  }
  if (poId) {
    revalidatePath(`/po/${poId}`);
    revalidatePath(`/po/${poId}/surat-jalan`);
  }
}

function finish(result: DistribusiResult): DistribusiResult {
  if (result.ok) revalidateDistribusi(result.poId);
  return result;
}

/** equipmentIds: JSON "[1,2]", koma "1,2", atau field berulang. */
function parseEquipmentIds(fd: FormData): number[] | undefined {
  if (!has(fd, "equipmentIds", "equipmentId", "perlengkapanIds")) return undefined;
  const raw = [
    ...fd.getAll("equipmentIds"),
    ...fd.getAll("equipmentId"),
    ...fd.getAll("perlengkapanIds"),
  ]
    .map((v) => str(v))
    .filter((v) => v !== "");
  const ids: number[] = [];
  for (const item of raw) {
    if (item.startsWith("[")) {
      try {
        const parsed = JSON.parse(item) as unknown;
        if (Array.isArray(parsed)) {
          for (const x of parsed) {
            const n = Number(x);
            if (Number.isInteger(n) && n > 0) ids.push(n);
          }
          continue;
        }
      } catch {
        return undefined;
      }
    }
    for (const part of item.split(",")) {
      const n = Number(part.trim());
      if (Number.isInteger(n) && n > 0) ids.push(n);
    }
  }
  return ids;
}

/**
 * Tentukan/ganti vendor satu tahap + perlengkapan cetaknya.
 * FormData: poId, stageId (atau processName), vendorId,
 * equipmentIds (JSON/berulang; tidak dikirim = pilihan lama tetap,
 * dikirim kosong = tanpa perlengkapan), alasan (wajib bila ganti
 * vendor), catatanVendor.
 */
export async function tentukanVendor(formData: FormData): Promise<DistribusiResult> {
  const g = await guardKoordinator();
  if ("error" in g) return g.error;
  const equipmentIds = parseEquipmentIds(formData);
  if (has(formData, "equipmentIds", "equipmentId", "perlengkapanIds") && equipmentIds === undefined) {
    return { ok: false, error: "Daftar perlengkapan tidak terbaca — kirim equipmentIds sebagai JSON atau field berulang." };
  }
  return finish(
    await tentukanVendorCore(g.user, {
      poId: firstStr(formData, "poId"),
      stageId: firstNum(formData, "stageId") || undefined,
      processName: firstStr(formData, "processName", "proses") || undefined,
      vendorId: firstNum(formData, "vendorId") ?? 0,
      equipmentIds,
      alasan: firstStr(formData, "alasan"),
      catatanVendor: has(formData, "catatanVendor", "vendorNote")
        ? firstStr(formData, "catatanVendor", "vendorNote")
        : undefined,
    }),
  );
}

export async function tambahFinishing(formData: FormData): Promise<DistribusiResult>;
export async function tambahFinishing(
  poId: string,
  processName: string,
  vendorId?: number | null,
  alasan?: string,
): Promise<DistribusiResult>;
export async function tambahFinishing(
  a: FormData | string,
  processName?: string,
  vendorId?: number | null,
  alasan?: string,
): Promise<DistribusiResult> {
  const g = await guardKoordinator();
  if ("error" in g) return g.error;
  if (a instanceof FormData) {
    return finish(
      await tambahFinishingCore(g.user, {
        poId: firstStr(a, "poId"),
        processName: firstStr(a, "processName", "proses", "finishingProcess"),
        vendorId: firstNum(a, "vendorId") || null,
        alasan: firstStr(a, "alasan"),
      }),
    );
  }
  return finish(
    await tambahFinishingCore(g.user, { poId: a, processName: processName ?? "", vendorId, alasan }),
  );
}

export async function tambahPerakitan(formData: FormData): Promise<DistribusiResult>;
export async function tambahPerakitan(
  poId: string,
  processName: string,
  vendorId?: number | null,
  alasan?: string,
): Promise<DistribusiResult>;
export async function tambahPerakitan(
  a: FormData | string,
  processName?: string,
  vendorId?: number | null,
  alasan?: string,
): Promise<DistribusiResult> {
  const g = await guardKoordinator();
  if ("error" in g) return g.error;
  if (a instanceof FormData) {
    return finish(
      await tambahPerakitanCore(g.user, {
        poId: firstStr(a, "poId"),
        processName: firstStr(a, "processName", "proses", "perakitanProcess"),
        vendorId: firstNum(a, "vendorId") || null,
        alasan: firstStr(a, "alasan"),
      }),
    );
  }
  return finish(
    await tambahPerakitanCore(g.user, { poId: a, processName: processName ?? "", vendorId, alasan }),
  );
}

export async function catatanStage(formData: FormData): Promise<DistribusiResult>;
export async function catatanStage(
  stageId: number,
  qtyDone?: number,
  qtyReject?: number,
  dateOut?: string,
  note?: string,
  vendorNote?: string,
  kendala?: string,
  kendalaEta?: string,
): Promise<DistribusiResult>;
export async function catatanStage(
  a: FormData | number,
  qtyDone?: number,
  qtyReject?: number,
  dateOut?: string,
  note?: string,
  vendorNote?: string,
  kendala?: string,
  kendalaEta?: string,
): Promise<DistribusiResult> {
  const g = await guardKoordinator();
  if ("error" in g) return g.error;
  if (a instanceof FormData) {
    return finish(
      await catatanStageCore(g.user, {
        stageId: firstNum(a, "stageId") ?? 0,
        // Isian hadir tapi dikosongkan pengguna = 0, bukan nilai lama.
        qtyDone: has(a, "qtyDone", "qtyRiil") ? (firstNum(a, "qtyDone", "qtyRiil") ?? 0) : undefined,
        qtyReject: has(a, "qtyReject", "waste") ? (firstNum(a, "qtyReject", "waste") ?? 0) : undefined,
        dateOut: has(a, "dateOut") ? str(a.get("dateOut")) : undefined,
        note: has(a, "note", "catatan") ? firstStr(a, "note", "catatan") : undefined,
        vendorNote: has(a, "vendorNote", "catatanVendor")
          ? firstStr(a, "vendorNote", "catatanVendor")
          : undefined,
        kendala: has(a, "kendala") ? str(a.get("kendala")) : undefined,
        kendalaEta: has(a, "kendalaEta", "etaKendala")
          ? firstStr(a, "kendalaEta", "etaKendala")
          : undefined,
      }),
    );
  }
  return finish(
    await catatanStageCore(g.user, {
      stageId: a,
      qtyDone,
      qtyReject,
      dateOut,
      note,
      vendorNote,
      kendala,
      kendalaEta,
    }),
  );
}

export async function statusStageVendor(formData: FormData): Promise<DistribusiResult>;
export async function statusStageVendor(
  stageId: number,
  aksi: "diterima" | "mulai",
): Promise<DistribusiResult>;
export async function statusStageVendor(
  a: FormData | number,
  aksi?: "diterima" | "mulai",
): Promise<DistribusiResult> {
  const g = await guardKoordinator();
  if ("error" in g) return g.error;
  if (a instanceof FormData) {
    return finish(
      await statusStageVendorCore(g.user, {
        stageId: firstNum(a, "stageId") ?? 0,
        aksi: firstStr(a, "aksi", "action", "status"),
      }),
    );
  }
  return finish(await statusStageVendorCore(g.user, { stageId: a, aksi: aksi ?? "" }));
}

export async function selesaiStage(formData: FormData): Promise<DistribusiResult>;
export async function selesaiStage(
  stageId: number,
  qtyReal: number,
  waste: number,
  materialId?: number | null,
  note?: string,
): Promise<DistribusiResult>;
export async function selesaiStage(
  a: FormData | number,
  qtyReal?: number,
  waste?: number,
  materialId?: number | null,
  note?: string,
): Promise<DistribusiResult> {
  const g = await guardKoordinator();
  if ("error" in g) return g.error;
  if (a instanceof FormData) {
    const riil = firstNum(a, "qtyReal", "qtyRiil", "riil", "qtyDone");
    const wst = firstNum(a, "waste", "qtyReject");
    if (riil === undefined || wst === undefined) {
      return { ok: false, error: "Jumlah tercetak riil dan waste wajib diisi (waste isi 0 bila tidak ada)." };
    }
    return finish(
      await selesaiStageCore(g.user, {
        stageId: firstNum(a, "stageId") ?? 0,
        qtyReal: riil,
        waste: wst,
        materialId: firstNum(a, "materialId") || null,
        note: firstStr(a, "note", "catatan"),
      }),
    );
  }
  if (qtyReal === undefined || waste === undefined) {
    return { ok: false, error: "Jumlah tercetak riil dan waste wajib diisi (waste isi 0 bila tidak ada)." };
  }
  return finish(
    await selesaiStageCore(g.user, { stageId: a, qtyReal, waste, materialId, note }),
  );
}

export async function sudahSampaiPerlengkapan(formData: FormData): Promise<DistribusiResult>;
export async function sudahSampaiPerlengkapan(
  stageEquipmentId: number,
): Promise<DistribusiResult>;
export async function sudahSampaiPerlengkapan(
  a: FormData | number,
): Promise<DistribusiResult> {
  const g = await guardKoordinator();
  if ("error" in g) return g.error;
  const id = a instanceof FormData ? (firstNum(a, "stageEquipmentId", "id") ?? 0) : a;
  return finish(await sudahSampaiPerlengkapanCore(g.user, { stageEquipmentId: id }));
}

export async function uploadGambarKerja(formData: FormData): Promise<DistribusiResult>;
export async function uploadGambarKerja(poId: string, file: File): Promise<DistribusiResult>;
export async function uploadGambarKerja(
  a: FormData | string,
  file?: File,
): Promise<DistribusiResult> {
  const g = await guardUploadGambar();
  if ("error" in g) return g.error;
  if (a instanceof FormData) {
    const f = a.get("file") ?? a.get("gambar") ?? a.get("gambarKerja");
    if (!(f instanceof File)) {
      return { ok: false, error: "Pilih file gambar kerja dulu (JPG/PNG/PDF, maks 10 MB)." };
    }
    return finish(
      await uploadGambarKerjaCore(g.user, { poId: firstStr(a, "poId", "poNo", "kledoNo"), file: f }),
    );
  }
  if (!file) return { ok: false, error: "Pilih file gambar kerja dulu (JPG/PNG/PDF, maks 10 MB)." };
  return finish(await uploadGambarKerjaCore(g.user, { poId: a, file }));
}
