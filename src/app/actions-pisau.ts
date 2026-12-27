"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getSessionUser, type SessionUser, hasRole } from "@/lib/auth";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";
import { isPondProcess, stageSelected } from "@/lib/pipeline";
import { nowStampIso } from "@/lib/format";
import { refreshPipelineStage } from "@/app/actions-pipeline";
import { PISAU_CONDITIONS } from "@/lib/pisau-pond";
import { resolveSku, skuPrefixPerlengkapan } from "@/lib/sku";

/**
 * Aksi Pisau Pond (Amir 2026-12-25): satu data pisau yang sama untuk
 * Data Master › Pisau Pond (daftar/ubah master aset) dan BOM dan
 * Stock › Pisau Pond (posisi terakhir, riwayat, pindah). Hak akses
 * mengikuti modul Bahan; aksi hanya Purchasing, Koordinator Vendor,
 * Admin/Konsultan Sistem. Di antrean Pond pisau bisa dipilih untuk PO
 * yang sedang dikerjakan vendor — posisi otomatis ke vendor itu.
 */

export type PisauResult = { ok: boolean; error?: string; message?: string };

function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

async function guardPisau(): Promise<{ user: SessionUser } | { error: PisauResult }> {
  if (!db) return { error: { ok: false, error: "Database belum terhubung." } };
  const user = await getSessionUser();
  if (!user) return { error: { ok: false, error: "Kamu belum login." } };
  if (!hasFullAccess(user) && !hasRole(user, "Purchasing") && !hasRole(user, "Koordinator Vendor")) {
    return {
      error: {
        ok: false,
        error: "Pisau Pond hanya bisa diubah Purchasing, Koordinator Vendor, atau Admin/Konsultan Sistem.",
      },
    };
  }
  return { user };
}

function revalidatePisau(poId?: string) {
  for (const p of ["/bahan", "/bahan/daftar", "/bahan/pisau-pond", "/master", "/master/pisau-pond", "/antrean/pond"]) {
    revalidatePath(p);
  }
  if (poId) revalidatePath(`/po/${poId}`);
}

async function vendorName(id: number | null): Promise<string> {
  if (!id) return "Gudang";
  const rows = await db!.select().from(schema.vendors).where(eq(schema.vendors.id, id)).limit(1);
  return rows[0] ? `Di Vendor ${rows[0].name}` : "Di Vendor";
}

/**
 * Tujuan posisi harus Gudang atau vendor terdaftar. Pisau Pond hanya
 * ke vendor Pond; perlengkapan lain (Plat/Film/Klise) boleh ke vendor
 * mana pun yang aktif (biasanya vendor Cetak).
 */
async function checkPondVendor(vendorId: number | null, jenis = "Pisau Pond"): Promise<string | null> {
  if (!vendorId) return null;
  const [vends, procs, links] = await Promise.all([
    db!.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1),
    db!.select().from(schema.processes),
    db!.select().from(schema.vendorProcesses).where(eq(schema.vendorProcesses.vendorId, vendorId)),
  ]);
  if (!vends[0] || !vends[0].active) return "Vendor tujuan tidak ditemukan / tidak aktif.";
  if (jenis.trim().toLowerCase() !== "pisau pond") return null;
  const pondIds = new Set(procs.filter((p) => isPondProcess(p.name)).map((p) => p.id));
  if (!links.some((l) => pondIds.has(l.processId))) {
    return `Vendor ${vends[0].name} bukan vendor Pond — pisau pond hanya berpindah ke vendor pond atau kembali ke Gudang.`;
  }
  return null;
}

async function recordMove(
  pisauId: number,
  fromVendorId: number | null,
  toVendorId: number | null,
  user: SessionUser,
  opts: { poId?: string; stageId?: number; note?: string } = {},
) {
  await db!.insert(schema.pisauPondMoves).values({
    pisauId,
    fromVendorId,
    toVendorId,
    poId: opts.poId ?? null,
    stageId: opts.stageId ?? null,
    note: opts.note ?? "",
    actorName: user.name,
    actorRole: user.role,
  });
}

/**
 * Daftar/ubah master pisau. Form Data Master tanpa kolom posisi
 * (posisi tidak disentuh); form halaman stok peralatan menyertakan
 * vendorId — bila posisinya berubah, riwayat perpindahan tercatat.
 */
export async function savePisau(formData: FormData): Promise<PisauResult> {
  const g = await guardPisau();
  if ("error" in g) return g.error;
  const id = Number(formData.get("id")) || 0;
  const requestedSku = str(formData.get("sku")).toUpperCase();
  const jenisInput = str(formData.get("jenis"));
  const name = str(formData.get("name"));
  const customer = str(formData.get("customer"));
  const size = str(formData.get("size"));
  const condition = str(formData.get("condition")) || "baik";
  const note = str(formData.get("note"));
  const hasPosition = formData.has("vendorId");
  const vendorId = hasPosition ? Number(formData.get("vendorId")) || null : null;
  if (!name) return { ok: false, error: "Nama perlengkapan + spek wajib diisi." };
  if (!PISAU_CONDITIONS.some((c) => c.id === condition)) {
    return { ok: false, error: "Kondisi pisau tidak dikenal." };
  }
  const all = await db!.select().from(schema.pisauPond);
  const existingRow = id ? all.find((p) => p.id === id) : undefined;
  const jenis = jenisInput || existingRow?.jenis || "Pisau Pond";
  if (hasPosition) {
    const vendorError = await checkPondVendor(vendorId, jenis);
    if (vendorError) return { ok: false, error: vendorError };
  }
  // SKU otomatis meneruskan nomor jenisnya (PP/KL/FL/PL/PLG) untuk
  // input baru — kosong pun server mengisinya. Ubah: kosong = SKU lama.
  const existingRowForSku = id ? all.find((p) => p.id === id) : undefined;
  const sku = id
    ? requestedSku || existingRowForSku?.sku || ""
    : resolveSku(skuPrefixPerlengkapan(jenis), requestedSku, all.map((p) => p.sku));
  if (!sku) {
    return { ok: false, error: `SKU ${requestedSku} sudah dipakai perlengkapan lain — kosongkan untuk SKU otomatis berikutnya.` };
  }
  if (all.some((p) => p.id !== id && p.sku.toLowerCase() === sku.toLowerCase())) {
    return { ok: false, error: `SKU ${sku} sudah dipakai perlengkapan lain — SKU harus unik.` };
  }

  if (!id) {
    const inserted = await db!
      .insert(schema.pisauPond)
      .values({
        sku,
        jenis,
        name,
        customer,
        size,
        condition,
        note,
        vendorId: hasPosition ? vendorId : null,
        positionSince: new Date(),
        updatedAt: new Date(),
      })
      .returning({ id: schema.pisauPond.id });
    const newId = inserted[0].id;
    await recordMove(newId, hasPosition ? vendorId : null, hasPosition ? vendorId : null, g.user, {
      note: `Pisau terdaftar — posisi awal ${await vendorName(hasPosition ? vendorId : null)}`,
    });
    revalidatePisau();
    return { ok: true, message: `Perlengkapan ${sku} terdaftar.` };
  }

  const existing = all.find((p) => p.id === id);
  if (!existing) return { ok: false, error: "Pisau tidak ditemukan." };
  const positionChanged = hasPosition && existing.vendorId !== vendorId;
  await db!
    .update(schema.pisauPond)
    .set({
      sku,
      jenis,
      name,
      customer,
      size,
      condition,
      note,
      ...(hasPosition ? { vendorId } : {}),
      ...(positionChanged ? { positionSince: new Date() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.pisauPond.id, id));
  if (positionChanged) {
    await recordMove(id, existing.vendorId, vendorId, g.user, { note: "Posisi diubah lewat Ubah Pisau" });
  }
  revalidatePisau();
  return { ok: true, message: `Perlengkapan ${sku} tersimpan.` };
}

/** Pindah posisi pisau (Gudang ↔ Di Vendor pond), riwayat tercatat. */
export async function movePisau(formData: FormData): Promise<PisauResult> {
  const g = await guardPisau();
  if ("error" in g) return g.error;
  const id = Number(formData.get("id")) || 0;
  const vendorId = Number(formData.get("vendorId")) || null;
  const note = str(formData.get("note"));
  const rows = await db!.select().from(schema.pisauPond).where(eq(schema.pisauPond.id, id)).limit(1);
  const pisau = rows[0];
  if (!pisau) return { ok: false, error: "Perlengkapan tidak ditemukan." };
  const vendorError = await checkPondVendor(vendorId, pisau.jenis);
  if (vendorError) return { ok: false, error: vendorError };
  if (pisau.vendorId === vendorId) {
    return { ok: false, error: `Pisau ${pisau.sku} sudah berada di ${await vendorName(vendorId)}.` };
  }
  await db!
    .update(schema.pisauPond)
    .set({ vendorId, positionSince: new Date(), updatedAt: new Date() })
    .where(eq(schema.pisauPond.id, id));
  await recordMove(id, pisau.vendorId, vendorId, g.user, { note });
  revalidatePisau();
  return { ok: true, message: `Pisau ${pisau.sku} pindah ke ${await vendorName(vendorId)}.` };
}

/**
 * Pilih pisau yang dipakai tahap Pond satu PO di antrean Pond
 * (pisauId kosong = lepas pilihan). Posisi pisau otomatis berubah ke
 * vendor pond PO itu dan riwayatnya terhubung PO. Tanpa pisau pun
 * alur pond tetap jalan — pilihan ini tidak menghalangi.
 */
export async function assignPisauPond(formData: FormData): Promise<PisauResult> {
  const g = await guardPisau();
  if ("error" in g) return g.error;
  const stageId = Number(formData.get("stageId")) || 0;
  const pisauId = Number(formData.get("pisauId")) || 0;
  const stageRows = await db!.select().from(schema.poStages).where(eq(schema.poStages.id, stageId)).limit(1);
  const stage = stageRows[0];
  if (!stage) return { ok: false, error: "Tahap pond PO tidak ditemukan." };
  const procRows = await db!.select().from(schema.processes).where(eq(schema.processes.id, stage.processId)).limit(1);
  if (!isPondProcess(procRows[0]?.name ?? "")) {
    return { ok: false, error: "Pisau pond hanya bisa dipilih untuk tahapan Pond." };
  }
  const poRows = await db!.select().from(schema.pos).where(eq(schema.pos.id, stage.poId)).limit(1);
  const poLabel = poRows[0]?.kledoNo && poRows[0].kledoNo !== stage.poId ? poRows[0].kledoNo : stage.poId;

  if (!pisauId) {
    if (!stage.pisauPondId) return { ok: true, message: "PO ini memang tanpa pisau pond tercatat." };
    const oldRows = await db!.select().from(schema.pisauPond).where(eq(schema.pisauPond.id, stage.pisauPondId)).limit(1);
    await db!.update(schema.poStages).set({ pisauPondId: null, updatedAt: new Date() }).where(eq(schema.poStages.id, stageId));
    if (oldRows[0]) {
      await recordMove(oldRows[0].id, oldRows[0].vendorId, oldRows[0].vendorId, g.user, {
        poId: stage.poId,
        stageId,
        note: `Dilepas dari PO ${poLabel} — posisi tetap ${await vendorName(oldRows[0].vendorId)}`,
      });
    }
    revalidatePisau(stage.poId);
    return { ok: true, message: `Pilihan pisau PO ${poLabel} dilepas.` };
  }

  const pisauRows = await db!.select().from(schema.pisauPond).where(eq(schema.pisauPond.id, pisauId)).limit(1);
  const pisau = pisauRows[0];
  if (!pisau) return { ok: false, error: "Pisau tidak ditemukan." };
  if (pisau.condition === "rusak") {
    return { ok: false, error: `Pisau ${pisau.sku} kondisinya rusak — perbaiki dulu atau pilih pisau lain.` };
  }
  const openStages = await db!.select().from(schema.poStages).where(eq(schema.poStages.pisauPondId, pisauId));
  const busy = openStages.find(
    (s) => s.id !== stageId && ["dikirim", "diterima", "dikerjakan"].includes(s.status),
  );
  if (busy) {
    return { ok: false, error: `Pisau ${pisau.sku} sedang dipakai PO ${busy.poId} — lepas dulu dari sana.` };
  }
  await db!.update(schema.poStages).set({ pisauPondId: pisauId, updatedAt: new Date() }).where(eq(schema.poStages.id, stageId));
  const positionChanged = pisau.vendorId !== stage.vendorId;
  if (positionChanged) {
    await db!
      .update(schema.pisauPond)
      .set({ vendorId: stage.vendorId, positionSince: new Date(), updatedAt: new Date() })
      .where(eq(schema.pisauPond.id, pisauId));
  }
  await recordMove(pisauId, pisau.vendorId, stage.vendorId, g.user, {
    poId: stage.poId,
    stageId,
    note: `Dipakai PO ${poLabel} di ${await vendorName(stage.vendorId)}`,
  });
  await db!.insert(schema.poStageEvents).values({
    poId: stage.poId,
    stage: 6,
    stageKey: "pond",
    event: `Pisau pond ${pisau.sku} (${pisau.name}) dipakai di ${await vendorName(stage.vendorId)}`,
    actorName: g.user.name,
    actorRole: g.user.role,
  });
  revalidatePisau(stage.poId);
  return {
    ok: true,
    message: `Pisau ${pisau.sku} dipakai PO ${poLabel} — posisi terakhir ${await vendorName(stage.vendorId)}.`,
  };
}

/** Ubah master bahan (Data Master › Bahan) — stoknya satu sumber yang sama. */
export async function updateMaterial(formData: FormData): Promise<PisauResult> {
  const g = await guardPisau();
  if ("error" in g) return g.error;
  const id = Number(formData.get("id")) || 0;
  const sku = str(formData.get("sku")).toUpperCase();
  const name = str(formData.get("name"));
  const unit = str(formData.get("unit")) || "lembar";
  if (!id || !sku || !name) return { ok: false, error: "SKU dan nama bahan wajib diisi." };
  const all = await db!.select().from(schema.materials);
  if (!all.some((m) => m.id === id)) return { ok: false, error: "Bahan tidak ditemukan." };
  if (all.some((m) => m.id !== id && m.sku.toLowerCase() === sku.toLowerCase())) {
    return { ok: false, error: `SKU ${sku} sudah dipakai bahan lain — SKU bahan harus unik.` };
  }
  await db!.update(schema.materials).set({ sku, name, unit }).where(eq(schema.materials.id, id));
  for (const p of ["/master/bahan", "/master", "/bahan"]) revalidatePath(p);
  return { ok: true, message: `Bahan ${name} tersimpan.` };
}

/**
 * Tentukan vendor Pond + pisau pond dalam satu pop-up di Antrean Pond
 * (Amir 2026-12-25): Koordinator Vendor memilih vendor pond, sekaligus
 * pisau yang dipakai (boleh kosong). Simpan: tahap Pond tercatat ke
 * vendor itu (dibuat bila belum ada, vendor diganti bila sudah ada),
 * posisi pisau berubah otomatis ke vendor itu, riwayat perpindahan
 * terhubung PO. Pisau rusak / sedang dipakai PO lain ditolak server.
 * Pond selesai pisau tetap di vendor terakhir (tidak diutak-atik).
 */
export async function assignPondVendorPisau(formData: FormData): Promise<PisauResult> {
  const g = await guardPisau();
  if ("error" in g) return g.error;
  if (!hasFullAccess(g.user) && !hasRole(g.user, "Koordinator Vendor")) {
    return { ok: false, error: "Vendor pond hanya bisa ditentukan Koordinator Vendor atau Admin/Konsultan Sistem." };
  }
  const poId = str(formData.get("poId"));
  const stageId = Number(formData.get("stageId")) || 0;
  const vendorId = Number(formData.get("vendorId")) || 0;
  const pisauId = Number(formData.get("pisauId")) || 0;
  if (!poId || !vendorId) return { ok: false, error: "PO dan vendor pond wajib dipilih." };
  const vendorError = await checkPondVendor(vendorId);
  if (vendorError) return { ok: false, error: vendorError };
  const poRows = await db!.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  const po = poRows[0];
  if (!po) return { ok: false, error: "PO tidak ditemukan." };
  if (!stageSelected(po.selectedStages, 6)) {
    return { ok: false, error: "PO ini tidak melalui tahapan Pond (tidak dicentang sejak PO)." };
  }
  const poLabel = po.kledoNo && po.kledoNo !== poId ? po.kledoNo : poId;
  const procs = await db!.select().from(schema.processes);
  const pondProc = procs.find((x) => isPondProcess(x.name));
  if (!pondProc) return { ok: false, error: "Jenis proses Pond belum terdaftar." };

  // Pisau divalidasi dulu sebelum apa pun diubah.
  let pisau: typeof schema.pisauPond.$inferSelect | undefined;
  if (pisauId) {
    pisau = (await db!.select().from(schema.pisauPond).where(eq(schema.pisauPond.id, pisauId)).limit(1))[0];
    if (!pisau) return { ok: false, error: "Pisau tidak ditemukan." };
    if (pisau.condition === "rusak") {
      return { ok: false, error: `Pisau ${pisau.sku} kondisinya rusak — perbaiki dulu atau pilih pisau lain.` };
    }
    const stagesPisau = await db!.select().from(schema.poStages).where(eq(schema.poStages.pisauPondId, pisauId));
    const busy = stagesPisau.find(
      (x) => x.id !== stageId && x.poId !== poId && ["dikirim", "diterima", "dikerjakan"].includes(x.status),
    );
    if (busy) {
      return { ok: false, error: `Pisau ${pisau.sku} sedang dipakai PO ${busy.poId} — lepas dulu dari sana.` };
    }
  }

  const existingStages = await db!.select().from(schema.poStages).where(eq(schema.poStages.poId, poId));
  let stage = stageId ? existingStages.find((x) => x.id === stageId) : undefined;
  if (stageId && !stage) return { ok: false, error: "Tahap pond PO tidak ditemukan." };
  if (!stage) {
    stage = existingStages.find(
      (x) => x.processId === pondProc.id && ["dikirim", "diterima", "dikerjakan"].includes(x.status),
    );
  }
  const vendorLabel = await vendorName(vendorId);
  let stageDbId: number;
  if (stage) {
    stageDbId = stage.id;
    await db!.update(schema.poStages)
      .set({ vendorId, pisauPondId: pisauId || null, updatedAt: new Date() })
      .where(eq(schema.poStages.id, stage.id));
    if (stage.vendorId !== vendorId) {
      await db!.insert(schema.poStageEvents).values({
        poId, stage: 6, stageKey: "pond",
        event: `Vendor Pond ditentukan: ${vendorLabel.replace(/^Di Vendor /, "")} (SPK didistribusikan)`,
        fromValue: await vendorName(stage.vendorId), toValue: vendorLabel,
        actorName: g.user.name, actorRole: g.user.role,
      });
    }
    if (!pisauId && stage.pisauPondId) {
      const old = (await db!.select().from(schema.pisauPond).where(eq(schema.pisauPond.id, stage.pisauPondId)).limit(1))[0];
      if (old) {
        await recordMove(old.id, old.vendorId, old.vendorId, g.user, {
          poId, stageId: stage.id,
          note: `Dilepas dari PO ${poLabel} — posisi tetap ${await vendorName(old.vendorId)}`,
        });
      }
    }
  } else {
    const seq = existingStages.reduce((m, x) => Math.max(m, x.seq), 0) + 1;
    const inserted = await db!.insert(schema.poStages).values({
      poId, seq, processId: pondProc.id, vendorId,
      pisauPondId: pisauId || null, status: "dikirim", dateIn: nowStampIso(), qtyIn: 0,
    }).returning({ id: schema.poStages.id });
    stageDbId = inserted[0].id;
    await db!.insert(schema.poStageEvents).values({
      poId, stage: 6, stageKey: "pond",
      event: `Vendor Pond ditentukan: ${vendorLabel.replace(/^Di Vendor /, "")} (SPK didistribusikan)`,
      actorName: g.user.name, actorRole: g.user.role,
    });
  }

  let pisauPesan = " Tanpa pisau pond tercatat.";
  if (pisau) {
    const dariLabel = await vendorName(pisau.vendorId);
    if (pisau.vendorId !== vendorId) {
      await db!.update(schema.pisauPond)
        .set({ vendorId, positionSince: new Date(), updatedAt: new Date() })
        .where(eq(schema.pisauPond.id, pisau.id));
    }
    await recordMove(pisau.id, pisau.vendorId, vendorId, g.user, {
      poId, stageId: stageDbId,
      note: `Dipakai PO ${poLabel} di ${vendorLabel}`,
    });
    await db!.insert(schema.poStageEvents).values({
      poId, stage: 6, stageKey: "pond",
      event: `Pisau pond ${pisau.sku} (${pisau.name}) dipakai di ${vendorLabel}`,
      actorName: g.user.name, actorRole: g.user.role,
    });
    pisauPesan = pisau.vendorId === vendorId
      ? ` Pisau ${pisau.sku} sudah di ${vendorLabel}.`
      : ` Pisau ${pisau.sku} perlu dikirim dari ${dariLabel} ke ${vendorLabel} — posisi tercatat ${vendorLabel}.`;
  }
  await refreshPipelineStage(poId);
  revalidatePisau(poId);
  revalidatePath("/po");
  revalidatePath("/");
  return { ok: true, message: `Vendor Pond PO ${poLabel}: ${vendorLabel.replace(/^Di Vendor /, "")}.${pisauPesan}` };
}
