import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { nowStampIso, todayIso } from "./format";
import {
  isCetakProcess,
  isFinishingProcess,
  isPerakitanProcess,
  isPondProcess,
  parseFinishingPlan,
  parsePerakitanPlan,
  parseSelectedStages,
  serializeFinishingPlan,
  serializeSelectedStages,
  ALL_SELECTABLE_KEYS,
} from "./pipeline";
import {
  ensurePlannedStages,
  refreshPipelineStageDb,
  vendorStageKey,
  vendorStageNumber,
} from "./planned-stages";
import { kompresGambarKerja, sesuaikanNamaGambar } from "./kompresi-gambar";

/**
 * Inti distribusi vendor (Amir 2026-12-26): Koordinator Vendor
 * menentukan vendor tiap proses tercentang sejak PO, perlengkapan
 * cetak yang dipakai + badge menunggunya, tambah finishing/perakitan di tengah
 * proses, catatan/kendala tahap, status diterima/mulai, selesai
 * tahap dengan selisih riil vs BOM + waste memotong/mengembalikan
 * stok, dan gambar kerja berversi nempel ke PO.
 * Server action di src/app/actions-distribusi.ts hanya guard +
 * parsing FormData + revalidate; logika di sini menerima aktor
 * eksplisit supaya bisa diuji langsung.
 */

export type DistribusiActor = { name: string; role: string };
export type DistribusiResult = {
  ok: boolean;
  error?: string;
  message?: string;
  poId?: string;
  stageId?: number;
  version?: number;
  /** Unggah gambar kerja: ukuran file sebelum/sesudah kompresi server. */
  ukuranAsli?: number;
  ukuranTersimpan?: number;
  dikompresi?: boolean;
  keteranganUkuran?: string;
};

const fail = (error: string): DistribusiResult => ({ ok: false, error });
const fmt = (n: number) => n.toLocaleString("id-ID");
const OPEN_STATUS = ["belum_vendor", "dikirim", "diterima", "dikerjakan"];
const DONE_STATUS = ["selesai", "lanjut"];

type PoRow = typeof schema.pos.$inferSelect;
type StageRow = typeof schema.poStages.$inferSelect;

const poLabelOf = (po: PoRow) => (po.kledoNo && po.kledoNo !== po.id ? po.kledoNo : po.id);

async function loadPo(poId: string): Promise<PoRow | null> {
  if (!db || !poId) return null;
  const rows = await db.select().from(schema.pos).where(eq(schema.pos.id, poId)).limit(1);
  return rows[0] ?? null;
}

async function vendorName(vendorId: number | null): Promise<string> {
  if (!vendorId) return "";
  const rows = await db!.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1);
  return rows[0]?.name ?? "";
}

const positionLabel = async (vendorId: number | null): Promise<string> =>
  vendorId ? `Di Vendor ${await vendorName(vendorId)}` : "Gudang";

async function processNameOf(processId: number): Promise<string> {
  const rows = await db!.select().from(schema.processes).where(eq(schema.processes.id, processId)).limit(1);
  return rows[0]?.name ?? "";
}

async function processKelompokOf(processId: number): Promise<string> {
  const rows = await db!.select().from(schema.processes).where(eq(schema.processes.id, processId)).limit(1);
  return rows[0]?.kelompok ?? "";
}

async function recordEvent(
  poId: string,
  processName: string,
  event: string,
  user: DistribusiActor,
  opts: { fromValue?: string; toValue?: string; note?: string; stage?: number; stageKey?: string; kelompok?: string } = {},
) {
  await db!.insert(schema.poStageEvents).values({
    poId,
    stage: opts.stage ?? vendorStageNumber(processName, opts.kelompok),
    stageKey: opts.stageKey ?? vendorStageKey(processName, opts.kelompok),
    event,
    fromValue: opts.fromValue ?? "",
    toValue: opts.toValue ?? "",
    actorName: user.name,
    actorRole: user.role,
    note: opts.note ?? "",
  });
}

/** Vendor harus aktif dan terdaftar bisa mengerjakan proses itu. */
async function checkVendorCanProcess(
  vendorId: number,
  processId: number,
  processName: string,
): Promise<string | null> {
  const [vendRows, links] = await Promise.all([
    db!.select().from(schema.vendors).where(eq(schema.vendors.id, vendorId)).limit(1),
    db!
      .select()
      .from(schema.vendorProcesses)
      .where(
        and(
          eq(schema.vendorProcesses.vendorId, vendorId),
          eq(schema.vendorProcesses.processId, processId),
        ),
      )
      .limit(1),
  ]);
  const vendor = vendRows[0];
  if (!vendor || !vendor.active) return "Vendor tujuan tidak ditemukan / tidak aktif.";
  if (links.length === 0) {
    return `Vendor ${vendor.name} tidak terdaftar bisa mengerjakan ${processName} — pilih vendor lain atau daftarkan dulu di Data Master › Vendor.`;
  }
  return null;
}

async function loadStageContext(stageId: number) {
  const stageRows = await db!.select().from(schema.poStages).where(eq(schema.poStages.id, stageId)).limit(1);
  const stage = stageRows[0];
  if (!stage) return null;
  const po = await loadPo(stage.poId);
  if (!po) return null;
  const processName = await processNameOf(stage.processId);
  const kelompok = await processKelompokOf(stage.processId);
  return { stage, po, processName, kelompok };
}

/* ── Tentukan / ganti vendor + perlengkapan ─────────────────────── */

export type TentukanVendorInput = {
  poId: string;
  stageId?: number;
  /** Alternatif stageId: proses pertama yang belum selesai. */
  processName?: string;
  vendorId: number;
  /**
   * Perlengkapan terpilih. undefined = pilihan lama dipertahankan;
   * array (termasuk kosong) = set perlengkapan diganti persis ini.
   */
  equipmentIds?: number[];
  alasan?: string;
  catatanVendor?: string;
};

export async function tentukanVendorCore(
  user: DistribusiActor,
  input: TentukanVendorInput,
): Promise<DistribusiResult> {
  if (!db) return fail("Database belum terhubung.");
  const po = await loadPo(input.poId);
  if (!po) return fail("PO tidak ditemukan.");
  if (po.status === "batal") {
    return fail("PO ini sudah BATAL — tahap vendor tidak bisa dilanjutkan.");
  }
  if (po.status === "selesai" || po.packingStatus === "diterima" || po.receivedAt) {
    return fail("PO ini sudah selesai — vendor tahap tidak bisa ditentukan lagi.");
  }
  if (!input.vendorId) return fail("Vendor wajib dipilih.");
  await ensurePlannedStages(po.id);

  const stages = await db
    .select()
    .from(schema.poStages)
    .where(eq(schema.poStages.poId, po.id))
    .orderBy(asc(schema.poStages.seq));
  let stage: StageRow | undefined;
  if (input.stageId) {
    stage = stages.find((s) => s.id === input.stageId);
    if (!stage) return fail("Tahap vendor PO tidak ditemukan.");
  } else if (input.processName) {
    const procs = await db.select().from(schema.processes);
    const nameOf = (id: number) => procs.find((p) => p.id === id)?.name ?? "";
    stage = stages.find(
      (s) =>
        nameOf(s.processId).toLowerCase() === input.processName!.trim().toLowerCase() &&
        OPEN_STATUS.includes(s.status),
    );
    if (!stage) return fail(`Tahap ${input.processName} yang belum selesai tidak ditemukan di PO ini.`);
  } else {
    return fail("Tahap vendor wajib dipilih.");
  }
  if (stage.status === "batal") {
    return fail("Tahap ini sudah BATAL — vendornya tidak bisa diganti.");
  }
  if (DONE_STATUS.includes(stage.status)) {
    return fail("Tahap ini sudah selesai — vendornya tidak bisa diganti.");
  }
  const processName = await processNameOf(stage.processId);
  const kelompokProses = await processKelompokOf(stage.processId);
  const vendorError = await checkVendorCanProcess(input.vendorId, stage.processId, processName);
  if (vendorError) return fail(vendorError);
  const newVendorName = await vendorName(input.vendorId);
  const oldVendorId = stage.vendorId;
  const vendorChanged = oldVendorId !== null && oldVendorId !== input.vendorId;
  const alasan = (input.alasan ?? "").trim();
  if (vendorChanged && !alasan) {
    return fail(
      `Alasan ganti vendor wajib diisi — vendor lama ${await vendorName(oldVendorId)} terkendala apa?`,
    );
  }

  // Perlengkapan: validasi semua sebelum apa pun diubah.
  const existingRows = await db
    .select()
    .from(schema.stageEquipment)
    .where(eq(schema.stageEquipment.stageId, stage.id))
    .orderBy(asc(schema.stageEquipment.id));
  let finalIds: number[];
  if (input.equipmentIds === undefined) {
    finalIds = existingRows.map((r) => r.equipmentId);
  } else {
    finalIds = input.equipmentIds.filter((n) => Number.isInteger(n) && n > 0);
    if (new Set(finalIds).size !== finalIds.length) {
      return fail("Perlengkapan yang sama dipilih dua kali — hapus salah satu barisnya.");
    }
  }
  const equipmentRows = finalIds.length
    ? await db.select().from(schema.pisauPond).where(inArray(schema.pisauPond.id, finalIds))
    : [];
  for (const id of finalIds) {
    const eqp = equipmentRows.find((x) => x.id === id);
    if (!eqp) return fail("Ada perlengkapan yang tidak ditemukan di master Perlengkapan Cetak.");
    if (eqp.condition === "rusak") {
      return fail(`${eqp.jenis} ${eqp.sku} kondisinya rusak — perbaiki dulu atau pilih perlengkapan lain.`);
    }
  }
  if (finalIds.length) {
    const usages = await db
      .select()
      .from(schema.stageEquipment)
      .where(inArray(schema.stageEquipment.equipmentId, finalIds));
    const otherStageIds = [...new Set(usages.filter((u) => u.poId !== po.id).map((u) => u.stageId))];
    const otherStages = otherStageIds.length
      ? await db.select().from(schema.poStages).where(inArray(schema.poStages.id, otherStageIds))
      : [];
    for (const u of usages) {
      if (u.poId === po.id) continue;
      const other = otherStages.find((s) => s.id === u.stageId);
      if (other && !DONE_STATUS.includes(other.status)) {
        const eqp = equipmentRows.find((x) => x.id === u.equipmentId);
        return fail(
          `${eqp?.jenis ?? "Perlengkapan"} ${eqp?.sku ?? ""} sedang dipakai PO ${u.poId} — tunggu tahapnya selesai atau pilih perlengkapan lain.`,
        );
      }
    }
    // Kompatibilitas lama: pisau pond terpilih lewat pop-up Pond lama.
    const legacyStages = await db
      .select()
      .from(schema.poStages)
      .where(inArray(schema.poStages.pisauPondId, finalIds));
    const legacyBusy = legacyStages.find(
      (s) => s.poId !== po.id && s.id !== stage!.id && OPEN_STATUS.includes(s.status) && s.status !== "belum_vendor",
    );
    if (legacyBusy) {
      const eqp = equipmentRows.find((x) => x.id === legacyBusy.pisauPondId);
      return fail(
        `${eqp?.jenis ?? "Perlengkapan"} ${eqp?.sku ?? ""} sedang dipakai PO ${legacyBusy.poId} — tunggu tahapnya selesai atau pilih perlengkapan lain.`,
      );
    }
  }

  const now = new Date();
  const firstPisau = finalIds
    .map((id) => equipmentRows.find((x) => x.id === id))
    .find((x) => x && x.jenis.trim().toLowerCase() === "pisau pond");
  const nextStatus = stage.status === "belum_vendor" ? "dikirim" : stage.status;
  await db
    .update(schema.poStages)
    .set({
      vendorId: input.vendorId,
      status: nextStatus,
      dateIn: stage.dateIn || nowStampIso(),
      qtyIn: stage.qtyIn || po.qty,
      // Tanpa isian perlengkapan, pisau yang sudah terpasang tidak dihapus.
      pisauPondId: firstPisau?.id ?? (input.equipmentIds === undefined ? stage.pisauPondId : null),
      ...(input.catatanVendor !== undefined ? { vendorNote: input.catatanVendor.trim() } : {}),
      updatedAt: now,
    })
    .where(eq(schema.poStages.id, stage.id));

  // Set perlengkapan diganti persis pilihan (bila dikirim).
  const removed = existingRows.filter((r) => !finalIds.includes(r.equipmentId));
  for (const r of removed) {
    await db.delete(schema.stageEquipment).where(eq(schema.stageEquipment.id, r.id));
  }
  const menunggu: string[] = [];
  const sudah: string[] = [];
  for (const id of finalIds) {
    const eqp = equipmentRows.find((x) => x.id === id)!;
    const existing = existingRows.find((r) => r.equipmentId === id);
    const sameTarget = existing?.toVendorId === input.vendorId;
    const status = sameTarget
      ? existing.status
      : eqp.vendorId === input.vendorId
        ? "sudah"
        : "menunggu";
    const fromVendorId = sameTarget ? existing.fromVendorId : eqp.vendorId;
    if (existing) {
      await db
        .update(schema.stageEquipment)
        .set({
          poId: po.id,
          status,
          fromVendorId,
          toVendorId: input.vendorId,
          arrivedAt: status === "sudah" ? (sameTarget ? existing.arrivedAt : now) : null,
          arrivedBy: status === "sudah" ? (sameTarget ? existing.arrivedBy : user.name) : "",
        })
        .where(eq(schema.stageEquipment.id, existing.id));
    } else {
      await db.insert(schema.stageEquipment).values({
        stageId: stage.id,
        equipmentId: id,
        poId: po.id,
        status,
        fromVendorId,
        toVendorId: input.vendorId,
        arrivedAt: status === "sudah" ? now : null,
        arrivedBy: status === "sudah" ? user.name : "",
      });
    }
    // Posisi fisik langsung pindah ke vendor tujuan (riwayat tercatat);
    // badge menunggu sampai ditandai Sudah sampai.
    const positionChanged = eqp.vendorId !== input.vendorId;
    if (positionChanged) {
      await db
        .update(schema.pisauPond)
        .set({ vendorId: input.vendorId, positionSince: now, updatedAt: now })
        .where(eq(schema.pisauPond.id, id));
    }
    if (!existing || positionChanged || vendorChanged) {
      await db.insert(schema.pisauPondMoves).values({
        pisauId: id,
        fromVendorId: eqp.vendorId,
        toVendorId: input.vendorId,
        poId: po.id,
        stageId: stage.id,
        note:
          status === "menunggu"
            ? `Dipakai PO ${poLabelOf(po)} tahap ${processName} — perlu dikirim ke Di Vendor ${newVendorName}, menunggu sampai`
            : `Dipakai PO ${poLabelOf(po)} tahap ${processName} di Di Vendor ${newVendorName}`,
        actorName: user.name,
        actorRole: user.role,
      });
    }
    (status === "menunggu" ? menunggu : sudah).push(`${eqp.jenis} ${eqp.sku}`);
  }

  if (oldVendorId === null) {
    await recordEvent(
      po.id,
      processName,
      `Vendor ${processName} ditentukan: ${newVendorName} (SPK didistribusikan) — menunggu diterima vendor`,
      user,
      { toValue: newVendorName, note: alasan, kelompok: kelompokProses },
    );
  } else if (vendorChanged) {
    await recordEvent(
      po.id,
      processName,
      `Vendor ${processName} diganti: ${await vendorName(oldVendorId)} → ${newVendorName} — ${alasan}`,
      user,
      { fromValue: await vendorName(oldVendorId), toValue: newVendorName, note: alasan, kelompok: kelompokProses },
    );
  }
  if (menunggu.length || sudah.length) {
    await recordEvent(
      po.id,
      processName,
      `Perlengkapan ${processName}: ${[
        ...sudah.map((x) => `${x} sudah di Di Vendor ${newVendorName}`),
        ...menunggu.map((x) => `${x} menunggu dikirim ke Di Vendor ${newVendorName}`),
      ].join("; ")}`,
      user,
    );
  }
  await refreshPipelineStageDb(po.id);
  const eqpPesan = [
    sudah.length ? ` Perlengkapan sudah di vendor: ${sudah.join(", ")}.` : "",
    menunggu.length
      ? ` Menunggu perlengkapan: ${menunggu.join(", ")} — posisi tercatat Di Vendor ${newVendorName}, tandai Sudah sampai bila sudah tiba.`
      : "",
  ].join("");
  return {
    ok: true,
    poId: po.id,
    stageId: stage.id,
    message:
      oldVendorId === null
        ? `Vendor ${processName} ${poLabelOf(po)} tercatat ${newVendorName} — status Menunggu diterima vendor.${eqpPesan}`
        : vendorChanged
          ? `Vendor ${processName} ${poLabelOf(po)} diganti ke ${newVendorName}. Alasan: ${alasan}.${eqpPesan}`
          : `Vendor ${processName} ${poLabelOf(po)} tetap ${newVendorName}.${eqpPesan}`,
  };
}

/* ── Tambah kepingan finishing/perakitan di tengah proses ───────── */

export type TambahFinishingInput = {
  poId: string;
  processName: string;
  vendorId?: number | null;
  alasan?: string;
};

/**
 * Tambah satu kepingan di tengah proses. Kelompoknya tegas:
 * finishing hanya proses Finishing Cetak/Lainnya (sebelum Pond),
 * perakitan hanya proses Perakitan (sesudah Pond) — nilai kelompok
 * dari master Jenis Proses. Kepingan baru masuk rencana + baris
 * tahap vendor, tahapan PO ikut tercentang, tercatat di log.
 */
export async function tambahKepinganCore(
  user: DistribusiActor,
  input: TambahFinishingInput,
  kind: "finishing" | "perakitan",
): Promise<DistribusiResult> {
  const label = kind === "perakitan" ? "Perakitan" : "Finishing";
  if (!db) return fail("Database belum terhubung.");
  const po = await loadPo(input.poId);
  if (!po) return fail("PO tidak ditemukan.");
  if (po.status === "batal") {
    return fail("PO ini sudah BATAL — tahap vendor tidak bisa dilanjutkan.");
  }
  if (po.status === "selesai" || po.packingStatus === "diterima" || po.receivedAt) {
    return fail(`PO ini sudah selesai — ${kind} tidak bisa ditambah.`);
  }
  const wanted = (input.processName ?? "").trim();
  if (!wanted) return fail(`Proses ${kind} wajib dipilih.`);
  const procs = await db.select().from(schema.processes);
  const proc = procs.find((p) => p.name.toLowerCase() === wanted.toLowerCase());
  if (!proc || !proc.active) return fail(`Proses ${wanted} tidak terdaftar di Jenis Proses.`);
  const cocok =
    kind === "perakitan"
      ? isPerakitanProcess(proc.name, proc.kelompok)
      : isFinishingProcess(proc.name, proc.kelompok);
  if (!cocok) {
    return fail(
      kind === "perakitan"
        ? `${proc.name} bukan proses perakitan — tambah perakitan hanya untuk pengeleman/pemasangan box sesudah Pond.`
        : `${proc.name} bukan proses finishing cetak — tambah finishing hanya untuk kepingan sebelum Pond (pengeleman/pemasangan box masuk Perakitan).`,
    );
  }
  const vendorId = input.vendorId || null;
  if (vendorId) {
    const vendorError = await checkVendorCanProcess(vendorId, proc.id, proc.name);
    if (vendorError) return fail(vendorError);
  }
  await ensurePlannedStages(po.id);
  const stages = await db
    .select()
    .from(schema.poStages)
    .where(eq(schema.poStages.poId, po.id))
    .orderBy(asc(schema.poStages.seq));
  const nameOf = (id: number) => procs.find((p) => p.id === id)?.name ?? "";
  const kelompokOf = (id: number) => procs.find((p) => p.id === id)?.kelompok ?? "";
  const pred =
    kind === "perakitan"
      ? (id: number) => isPerakitanProcess(nameOf(id), kelompokOf(id))
      : (id: number) => isFinishingProcess(nameOf(id), kelompokOf(id));
  let plan =
    kind === "perakitan" ? parsePerakitanPlan(po.perakitanPlan) : parseFinishingPlan(po.finishingPlan);
  if (plan.length === 0) {
    // PO lama tanpa rencana: kepingan yang sudah ada jadi rencananya.
    plan = stages.filter((s) => pred(s.processId)).map((s) => nameOf(s.processId));
  }
  if (plan.length >= 5) {
    return fail(`Kepingan ${kind} PO ini sudah 5 (${plan.join(" → ")}) — paling banyak 5 proses.`);
  }
  const newPlan = [...plan, proc.name];
  const selectedKeys = new Set(
    ALL_SELECTABLE_KEYS.filter((_, i) => parseSelectedStages(po.selectedStages).includes(i + 2)),
  );
  selectedKeys.add(kind);
  await db
    .update(schema.pos)
    .set({
      ...(kind === "perakitan"
        ? { perakitanPlan: serializeFinishingPlan(newPlan) }
        : { finishingPlan: serializeFinishingPlan(newPlan) }),
      selectedStages: serializeSelectedStages([...selectedKeys]),
    })
    .where(eq(schema.pos.id, po.id));

  // Urutan seq: kepingan finishing disisipkan sebelum Pond/Perakitan
  // pertama; kepingan perakitan sesudah tahap vendor terakhir.
  let seq: number;
  if (kind === "finishing") {
    const sesudah = stages.find(
      (s) => isPondProcess(nameOf(s.processId), kelompokOf(s.processId)) || isPerakitanProcess(nameOf(s.processId), kelompokOf(s.processId)),
    );
    if (sesudah) {
      seq = sesudah.seq;
      const shift = stages.filter((s) => s.seq >= seq).sort((a, b) => b.seq - a.seq);
      for (const s of shift) {
        await db.update(schema.poStages).set({ seq: s.seq + 1 }).where(eq(schema.poStages.id, s.id));
      }
    } else {
      seq = stages.reduce((m, s) => Math.max(m, s.seq), 0) + 1;
    }
  } else {
    seq = stages.reduce((m, s) => Math.max(m, s.seq), 0) + 1;
  }
  const alasan = (input.alasan ?? "").trim();
  const inserted = await db
    .insert(schema.poStages)
    .values({
      poId: po.id,
      seq,
      processId: proc.id,
      vendorId,
      status: vendorId ? "dikirim" : "belum_vendor",
      dateIn: vendorId ? nowStampIso() : "",
      qtyIn: po.qty,
      note: alasan,
    })
    .returning({ id: schema.poStages.id });
  const vendorTxt = vendorId ? `Vendor ${await vendorName(vendorId)}` : "vendor belum ditentukan";
  await recordEvent(
    po.id,
    proc.name,
    `${label} ditambah di tengah proses: ${proc.name} — ${vendorTxt}${alasan ? ` • ${alasan}` : ""}`,
    user,
    { note: alasan, kelompok: proc.kelompok },
  );
  await refreshPipelineStageDb(po.id);
  return {
    ok: true,
    poId: po.id,
    stageId: inserted[0].id,
    message: `${label} ${proc.name} ditambah ke ${poLabelOf(po)} (${vendorTxt}) — kepingan sekarang ${newPlan.join(" → ")}.`,
  };
}

export async function tambahFinishingCore(
  user: DistribusiActor,
  input: TambahFinishingInput,
): Promise<DistribusiResult> {
  return tambahKepinganCore(user, input, "finishing");
}

export async function tambahPerakitanCore(
  user: DistribusiActor,
  input: TambahFinishingInput,
): Promise<DistribusiResult> {
  return tambahKepinganCore(user, input, "perakitan");
}

/* ── Catatan / kendala tahap ────────────────────────────────────── */

export type CatatanStageInput = {
  stageId: number;
  qtyDone?: number;
  qtyReject?: number;
  dateOut?: string;
  note?: string;
  vendorNote?: string;
  kendala?: string;
  kendalaEta?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/;

export async function catatanStageCore(
  user: DistribusiActor,
  input: CatatanStageInput,
): Promise<DistribusiResult> {
  if (!db) return fail("Database belum terhubung.");
  const ctx = await loadStageContext(input.stageId);
  if (!ctx) return fail("Tahap vendor tidak ditemukan.");
  const { stage, po, processName, kelompok } = ctx;
  for (const [label, value] of [
    ["Qty selesai", input.qtyDone],
    ["Qty reject/waste", input.qtyReject],
  ] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
      return fail(`${label} wajib bilangan bulat 0 atau lebih.`);
    }
  }
  if (input.dateOut !== undefined && input.dateOut.trim() && !DATE_RE.test(input.dateOut.trim())) {
    return fail("Tanggal selesai tidak terbaca — pakai format YYYY-MM-DD.");
  }
  if (input.kendalaEta !== undefined && input.kendalaEta.trim() && !DATE_RE.test(input.kendalaEta.trim())) {
    return fail("Perkiraan kendala selesai tidak terbaca — pakai format YYYY-MM-DD.");
  }
  await db
    .update(schema.poStages)
    .set({
      ...(input.qtyDone !== undefined ? { qtyDone: input.qtyDone } : {}),
      ...(input.qtyReject !== undefined ? { qtyReject: input.qtyReject } : {}),
      ...(input.dateOut !== undefined
        ? {
            // Tanggal yang sama dengan stamp selesai lama: jamnya dipertahankan.
            dateOut:
              input.dateOut.trim() &&
              stage.dateOut.startsWith(input.dateOut.trim().slice(0, 10))
                ? stage.dateOut
                : input.dateOut.trim(),
          }
        : {}),
      ...(input.note !== undefined ? { note: input.note.trim() } : {}),
      ...(input.vendorNote !== undefined ? { vendorNote: input.vendorNote.trim() } : {}),
      ...(input.kendala !== undefined ? { kendala: input.kendala.trim() } : {}),
      ...(input.kendalaEta !== undefined ? { kendalaEta: input.kendalaEta.trim() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.poStages.id, stage.id));
  const kendalaBaru = input.kendala?.trim();
  if (kendalaBaru !== undefined && kendalaBaru !== stage.kendala) {
    await recordEvent(
      po.id,
      processName,
      kendalaBaru
        ? `Kendala ${processName}: ${kendalaBaru}${input.kendalaEta?.trim() ? ` — perkiraan selesai ${input.kendalaEta.trim()}` : ""}`
        : `Kendala ${processName} selesai/dihapus`,
      user,
      { fromValue: stage.kendala, toValue: kendalaBaru, kelompok },
    );
  }
  return {
    ok: true,
    poId: po.id,
    stageId: stage.id,
    message: `Catatan tahap ${processName} ${poLabelOf(po)} tersimpan.`,
  };
}

/* ── Status diterima / mulai dikerjakan ─────────────────────────── */

export async function statusStageVendorCore(
  user: DistribusiActor,
  input: { stageId: number; aksi: string },
): Promise<DistribusiResult> {
  if (!db) return fail("Database belum terhubung.");
  const ctx = await loadStageContext(input.stageId);
  if (!ctx) return fail("Tahap vendor tidak ditemukan.");
  const { stage, po, processName, kelompok } = ctx;
  const aksi = (input.aksi ?? "").trim().toLowerCase();
  const vendorTxt = stage.vendorId ? await vendorName(stage.vendorId) : "";
  if (aksi === "diterima") {
    if (stage.status === "belum_vendor") {
      return fail(`Vendor ${processName} belum ditentukan — tentukan vendor dulu.`);
    }
    if (stage.status !== "dikirim") {
      return fail(`Tahap ${processName} statusnya ${stage.status} — Diterima vendor hanya dari Menunggu diterima vendor.`);
    }
    await db
      .update(schema.poStages)
      .set({ status: "diterima", dateIn: stage.dateIn || nowStampIso(), updatedAt: new Date() })
      .where(eq(schema.poStages.id, stage.id));
    await recordEvent(po.id, processName, `${processName} diterima vendor ${vendorTxt}`, user, { kelompok,
      fromValue: "dikirim",
      toValue: "diterima",
    });
    await refreshPipelineStageDb(po.id);
    return { ok: true, poId: po.id, stageId: stage.id, message: `${processName} ${poLabelOf(po)} diterima vendor ${vendorTxt}.` };
  }
  if (aksi === "mulai" || aksi === "dikerjakan") {
    if (stage.status === "belum_vendor") {
      return fail(`Vendor ${processName} belum ditentukan — tentukan vendor dulu.`);
    }
    if (stage.status === "dikirim") {
      return fail(`Tahap ${processName} belum diterima vendor — tandai Diterima vendor dulu.`);
    }
    if (stage.status !== "diterima") {
      return fail(`Tahap ${processName} statusnya ${stage.status} — Mulai dikerjakan hanya sesudah Diterima vendor.`);
    }
    await db
      .update(schema.poStages)
      .set({ status: "dikerjakan", updatedAt: new Date() })
      .where(eq(schema.poStages.id, stage.id));
    await recordEvent(po.id, processName, `${processName} mulai dikerjakan vendor ${vendorTxt}`, user, { kelompok,
      fromValue: "diterima",
      toValue: "dikerjakan",
    });
    await refreshPipelineStageDb(po.id);
    return { ok: true, poId: po.id, stageId: stage.id, message: `${processName} ${poLabelOf(po)} mulai dikerjakan vendor ${vendorTxt}.` };
  }
  return fail("Aksi status tidak dikenal — pakai diterima atau mulai.");
}

/* ── Perlengkapan sudah sampai ──────────────────────────────────── */

export async function sudahSampaiPerlengkapanCore(
  user: DistribusiActor,
  input: { stageEquipmentId: number },
): Promise<DistribusiResult> {
  if (!db) return fail("Database belum terhubung.");
  const rows = await db
    .select()
    .from(schema.stageEquipment)
    .where(eq(schema.stageEquipment.id, input.stageEquipmentId))
    .limit(1);
  const row = rows[0];
  if (!row) return fail("Catatan perlengkapan tahap tidak ditemukan.");
  const [eqpRows, ctx] = await Promise.all([
    db.select().from(schema.pisauPond).where(eq(schema.pisauPond.id, row.equipmentId)).limit(1),
    loadStageContext(row.stageId),
  ]);
  const eqp = eqpRows[0];
  const label = eqp ? `${eqp.jenis} ${eqp.sku}` : "Perlengkapan";
  const toLabel = await positionLabel(row.toVendorId);
  if (row.status === "sudah") {
    return {
      ok: true,
      poId: row.poId,
      stageId: row.stageId,
      message: `${label} sudah tercatat sampai di ${toLabel}.`,
    };
  }
  const now = new Date();
  await db
    .update(schema.stageEquipment)
    .set({ status: "sudah", arrivedAt: now, arrivedBy: user.name })
    .where(eq(schema.stageEquipment.id, row.id));
  if (eqp && eqp.vendorId !== row.toVendorId) {
    await db
      .update(schema.pisauPond)
      .set({ vendorId: row.toVendorId, positionSince: now, updatedAt: now })
      .where(eq(schema.pisauPond.id, eqp.id));
    await db.insert(schema.pisauPondMoves).values({
      pisauId: eqp.id,
      fromVendorId: eqp.vendorId,
      toVendorId: row.toVendorId,
      poId: row.poId,
      stageId: row.stageId,
      note: `${label} sudah sampai di ${toLabel}`,
      actorName: user.name,
      actorRole: user.role,
    });
  }
  if (ctx) {
    await recordEvent(
      row.poId,
      ctx.processName,
      `Perlengkapan ${label} sudah sampai di ${toLabel}`,
      user,
      { fromValue: "menunggu", toValue: "sudah" },
    );
  }
  return {
    ok: true,
    poId: row.poId,
    stageId: row.stageId,
    message: `${label} sudah sampai di ${toLabel} — badge Menunggu perlengkapan hilang.`,
  };
}

/* ── Selesai tahap: selisih riil vs BOM + waste ─────────────────── */

export type SelesaiStageInput = {
  stageId: number;
  qtyReal: number;
  waste: number;
  materialId?: number | null;
  note?: string;
};

export async function selesaiStageCore(
  user: DistribusiActor,
  input: SelesaiStageInput,
): Promise<DistribusiResult> {
  if (!db) return fail("Database belum terhubung.");
  if (!Number.isInteger(input.qtyReal) || input.qtyReal < 0) {
    return fail("Jumlah tercetak riil wajib diisi bilangan bulat 0 atau lebih.");
  }
  if (!Number.isInteger(input.waste) || input.waste < 0) {
    return fail("Waste wajib diisi bilangan bulat 0 atau lebih (isi 0 bila tidak ada).");
  }
  const ctx = await loadStageContext(input.stageId);
  if (!ctx) return fail("Tahap vendor tidak ditemukan.");
  const { stage, po, processName, kelompok } = ctx;
  if (stage.status === "batal" || po.status === "batal") {
    return fail(`Tahap ${processName} PO ini sudah BATAL — tidak bisa ditandai selesai.`);
  }
  if (DONE_STATUS.includes(stage.status)) {
    return fail(`Tahap ${processName} PO ini sudah selesai — selesai hanya bisa dicatat sekali.`);
  }
  if (stage.status === "belum_vendor" || !stage.vendorId) {
    return fail(`Vendor ${processName} belum ditentukan — tentukan vendor dulu, baru tandai selesai.`);
  }
  const vendorId = stage.vendorId;
  const vendorTxt = await vendorName(vendorId);
  const so = poLabelOf(po);

  // Selisih riil vs BOM hanya di Cetak (qty riil = tercetak riil).
  // Waste Finishing/Pond/Perakitan tetap memotong stok bahan di luar jadwal
  // (lembar terbuang = bahan terpakai), tanpa selisih BOM berulang.
  const isCetak = isCetakProcess(processName, kelompok);
  const wantsAdjustment = isCetak || input.waste > 0;
  let adjustment: {
    material: typeof schema.materials.$inferSelect;
    bomQty: number;
    selisih: number;
    potong: number;
    kembali: number;
    deductions: { vendorId: number | null; label: string; qty: number }[];
    positions: (typeof schema.materialStockPositions.$inferSelect)[];
  } | null = null;

  if (wantsAdjustment) {
    const bomRows = await db.select().from(schema.poBomItems).where(eq(schema.poBomItems.poId, po.id));
    let bomQty = 0;
    let materialId = input.materialId || null;
    if (materialId) {
      const bomItem = bomRows.find((b) => b.materialId === materialId);
      if (bomRows.length > 0 && !bomItem) {
        return fail("Bahan terpilih bukan bahan BOM PO ini — pilih bahan utama dari BOM.");
      }
      bomQty = bomItem?.qty ?? 0;
    } else if (bomRows.length > 0) {
      const biggest = [...bomRows].sort((a, b) => b.qty - a.qty)[0];
      materialId = biggest.materialId;
      bomQty = biggest.qty;
    }
    if (!materialId) {
      if (input.qtyReal > 0 || input.waste > 0) {
        return fail(
          "BOM PO ini belum diisi — selisih riil/waste tidak bisa memotong stok. Isi BOM di BOM dan Stock atau pilih bahan yang terpotong.",
        );
      }
    } else {
      const matRows = await db.select().from(schema.materials).where(eq(schema.materials.id, materialId)).limit(1);
      const material = matRows[0];
      if (!material) return fail("Bahan yang terpotong tidak ditemukan di master Bahan.");
      const selisih = isCetak ? input.qtyReal - bomQty : 0;
      const potong = Math.max(selisih, 0) + input.waste;
      const kembali = Math.max(-selisih, 0);
      const positions = await db
        .select()
        .from(schema.materialStockPositions)
        .where(eq(schema.materialStockPositions.materialId, material.id));
      const totalPosisi = positions.reduce((s, x) => s + x.qty, 0);
      if (potong > totalPosisi || potong > material.qtyOnHand) {
        return fail(
          `Stok ${material.name} tidak cukup untuk potongan selisih + waste ${fmt(potong)} ${material.unit} — total stok semua posisi ${fmt(Math.min(totalPosisi, material.qtyOnHand))} ${material.unit}. Bahan masuk dulu di BOM dan Stock, baru tandai selesai.`,
        );
      }
      // Urutan potong: posisi vendor tahap ini, Gudang, posisi lain.
      const rank = (v: number | null) => (v === vendorId ? 0 : v === null ? 1 : 2);
      const ordered = [...positions].sort(
        (a, b) => rank(a.vendorId) - rank(b.vendorId) || (a.vendorId ?? 0) - (b.vendorId ?? 0),
      );
      const deductions: { vendorId: number | null; label: string; qty: number }[] = [];
      let remaining = potong;
      for (const pos of ordered) {
        if (remaining <= 0) break;
        const take = Math.min(pos.qty, remaining);
        if (take <= 0) continue;
        deductions.push({ vendorId: pos.vendorId, label: await positionLabel(pos.vendorId), qty: take });
        remaining -= take;
      }
      adjustment = { material, bomQty, selisih, potong, kembali, deductions, positions };
    }
  }

  let adjustmentMessage = "";
  if (adjustment) {
    const { material, bomQty, selisih, potong, kembali, deductions, positions } = adjustment;
    const now = new Date();
    // Posisi stok: potong sesuai alokasi, kembali ke vendor tahap.
    for (const d of deductions) {
      const pos = positions.find((x) => x.vendorId === d.vendorId)!;
      await db
        .update(schema.materialStockPositions)
        .set({ qty: pos.qty - d.qty, updatedAt: now })
        .where(eq(schema.materialStockPositions.id, pos.id));
      pos.qty -= d.qty;
    }
    if (kembali > 0) {
      const pos = positions.find((x) => x.vendorId === vendorId);
      if (pos) {
        await db
          .update(schema.materialStockPositions)
          .set({ qty: pos.qty + kembali, updatedAt: now })
          .where(eq(schema.materialStockPositions.id, pos.id));
      } else {
        await db.insert(schema.materialStockPositions).values({
          materialId: material.id,
          vendorId,
          positionKey: `vendor:${vendorId}`,
          qty: kembali,
        });
      }
      await db.insert(schema.consignments).values({
        materialId: material.id,
        vendorId,
        qtyTitip: kembali,
        qtyTerpakai: 0,
        date: todayIso(),
        note: `${so} • ${processName} • Kembali ke stok Di Vendor ${vendorTxt} (selisih riil di bawah BOM)`,
      });
    }
    // Titipan vendor yang terpotong ikut berkurang FIFO.
    for (const d of deductions) {
      if (d.vendorId === null) continue;
      const cons = await db
        .select()
        .from(schema.consignments)
        .where(
          and(
            eq(schema.consignments.materialId, material.id),
            eq(schema.consignments.vendorId, d.vendorId),
          ),
        )
        .orderBy(asc(schema.consignments.id));
      let rem = d.qty;
      for (const c of cons) {
        if (rem <= 0) break;
        const sisa = c.qtyTitip - c.qtyTerpakai;
        if (sisa <= 0) continue;
        const take = Math.min(sisa, rem);
        await db
          .update(schema.consignments)
          .set({ qtyTerpakai: c.qtyTerpakai + take })
          .where(eq(schema.consignments.id, c.id));
        rem -= take;
      }
    }
    // Total stok universal + nilai (rata-rata tidak berubah).
    const qtyAfterAll = material.qtyOnHand - potong + kembali;
    await db
      .update(schema.materials)
      .set({ qtyOnHand: qtyAfterAll, totalValue: qtyAfterAll * material.avgCost })
      .where(eq(schema.materials.id, material.id));

    // Pergerakan + Register baris terpisah per jenis.
    const posisiTxt = deductions.map((d) => `${d.label} ${fmt(d.qty)}`).join(", ");
    const rows: { type: "pakai" | "masuk"; qty: number; note: string; usageQty: number }[] = [];
    if (selisih > 0) {
      rows.push({
        type: "pakai",
        qty: selisih,
        usageQty: selisih,
        note: `${so} • ${processName} • Selisih riil di atas BOM (BOM ${fmt(bomQty)}, riil ${fmt(input.qtyReal)}) — di luar jadwal BOM, ${posisiTxt}`,
      });
    }
    if (input.waste > 0) {
      rows.push({
        type: "pakai",
        qty: input.waste,
        usageQty: input.waste,
        note: `${so} • ${processName} • Waste — di luar jadwal BOM, ${posisiTxt}`,
      });
    }
    if (kembali > 0) {
      rows.push({
        type: "masuk",
        qty: kembali,
        usageQty: -kembali,
        note: `${so} • ${processName} • Kembali ke stok — selisih riil di bawah BOM (BOM ${fmt(bomQty)}, riil ${fmt(input.qtyReal)}), Di Vendor ${vendorTxt}`,
      });
    }
    let running = material.qtyOnHand;
    for (const r of rows) {
      const qtyBefore = running;
      running += r.type === "masuk" ? r.qty : -r.qty;
      await db.insert(schema.materialMovements).values({
        materialId: material.id,
        type: r.type,
        qty: r.qty,
        unitCost: material.avgCost,
        avgBefore: material.avgCost,
        avgAfter: material.avgCost,
        qtyBefore,
        qtyAfter: running,
        poId: po.id,
        vendorId,
        note: r.note,
      });
      await db.insert(schema.materialUsages).values({
        poId: po.id,
        materialId: material.id,
        vendorId,
        qty: r.usageQty,
        unitCost: material.avgCost,
        totalCost: r.usageQty * material.avgCost,
        note: r.note,
      });
    }
    const riilTotal = bomQty + potong - kembali;
    adjustmentMessage =
      ` BOM ${fmt(bomQty)}, tercetak riil ${fmt(input.qtyReal)} (selisih ${selisih > 0 ? "+" : ""}${fmt(selisih)}), waste ${fmt(input.waste)}.` +
      (potong > 0
        ? ` Total potongan stok ${fmt(potong)} ${material.unit} ${material.name} dari ${posisiTxt} di luar jadwal BOM.`
        : " Tidak ada potongan stok tambahan.") +
      (kembali > 0 ? ` Kembali ke stok ${fmt(kembali)} ${material.unit} di Di Vendor ${vendorTxt}.` : "") +
      ` Tercatat baris terpisah Pergerakan Bahan + Register bahan riil vs rencana ${fmt(riilTotal)} vs ${fmt(bomQty)} ${material.unit}.`;
  }

  await db
    .update(schema.poStages)
    .set({
      status: "selesai",
      qtyIn: stage.qtyIn || po.qty,
      qtyDone: input.qtyReal,
      qtyReject: input.waste,
      dateOut: nowStampIso(),
      kendala: "",
      kendalaEta: "",
      ...(input.note?.trim()
        ? { note: stage.note ? `${stage.note}\n${input.note.trim()}` : input.note.trim() }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.poStages.id, stage.id));
  await recordEvent(
    po.id,
    processName,
    `${processName} selesai di vendor ${vendorTxt} — riil ${fmt(input.qtyReal)}, waste ${fmt(input.waste)}${adjustment ? `, selisih vs BOM ${adjustment.selisih > 0 ? "+" : ""}${fmt(adjustment.selisih)}` : ""}`,
    user,
    { fromValue: stage.status, toValue: "selesai", note: input.note?.trim() ?? "", kelompok },
  );
  await refreshPipelineStageDb(po.id);
  return {
    ok: true,
    poId: po.id,
    stageId: stage.id,
    message: adjustment
      ? `Selesai tercatat:${adjustmentMessage}`
      : `${processName} ${so} selesai di vendor ${vendorTxt} — riil ${fmt(input.qtyReal)}, waste ${fmt(input.waste)}.`,
  };
}

/* ── Gambar kerja berversi ──────────────────────────────────────── */

export const GAMBAR_MAX_BYTES = 10 * 1024 * 1024;

const GAMBAR_TYPES = [
  { ext: [".jpg", ".jpeg"], mime: "image/jpeg", magic: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: [".png"], mime: "image/png", magic: (b: Buffer) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: [".pdf"], mime: "application/pdf", magic: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "%PDF" },
] as const;

export async function uploadGambarKerjaCore(
  user: DistribusiActor,
  input: { poId: string; file: File },
): Promise<DistribusiResult> {
  if (!db) return fail("Database belum terhubung.");
  let po = await loadPo(input.poId);
  if (!po && input.poId) {
    // Input PO baru: nomor SO/Kledo boleh dipakai mengenali PO-nya.
    const byKledo = await db
      .select()
      .from(schema.pos)
      .where(eq(schema.pos.kledoNo, input.poId))
      .limit(1);
    po = byKledo[0] ?? null;
  }
  if (!po) return fail("PO tidak ditemukan — gambar kerja nempel ke PO yang sudah tercatat.");
  const file = input.file;
  if (!file || file.size === 0) return fail("Pilih file gambar kerja dulu (JPG/PNG/PDF, maks 10 MB).");
  if (file.size > GAMBAR_MAX_BYTES) {
    return fail(`File gambar kerja ${(file.size / 1024 / 1024).toFixed(1)} MB — maks 10 MB, kecilkan dulu ukurannya.`);
  }
  const filename = (file.name || "gambar-kerja").split(/[\\/]/).pop()!.slice(0, 200);
  const lower = filename.toLowerCase();
  const type = GAMBAR_TYPES.find((t) => t.ext.some((e) => lower.endsWith(e)));
  if (!type) return fail("Format gambar kerja tidak didukung — pakai JPG/PNG/PDF.");
  if (file.type && file.type !== type.mime && file.type !== "application/octet-stream") {
    return fail(`Isi file tidak cocok dengan ekstensinya (${filename}) — pakai JPG/PNG/PDF asli.`);
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length !== file.size || !type.magic(buffer)) {
    return fail(`Isi file tidak cocok dengan ekstensinya (${filename}) — pakai JPG/PNG/PDF asli.`);
  }
  // Kompresi server JPG/PNG (maks lebar 2000px, JPEG q80; PNG
  // bertransparansi tetap PNG; PDF apa adanya) supaya Neon hemat.
  const kompresi = await kompresGambarKerja(buffer, type.mime);
  const namaTersimpan = sesuaikanNamaGambar(filename, kompresi.ext);
  const dataBase64 = kompresi.buffer.toString("base64");
  let version = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await db
      .select({ version: schema.gambarKerja.version })
      .from(schema.gambarKerja)
      .where(eq(schema.gambarKerja.poId, po.id));
    version = existing.reduce((m, x) => Math.max(m, x.version), 0) + 1;
    try {
      await db.insert(schema.gambarKerja).values({
        poId: po.id,
        version,
        filename: namaTersimpan,
        mime: kompresi.mime,
        size: kompresi.ukuranTersimpan,
        dataBase64,
        uploadedBy: user.name,
        ukuranAsli: kompresi.ukuranAsli,
        ukuranTersimpan: kompresi.ukuranTersimpan,
      });
      break;
    } catch (e) {
      if (attempt === 2) throw e;
      // Versi bentrok unggahan bersamaan — hitung ulang.
    }
  }
  const selected = parseSelectedStages(po.selectedStages);
  await recordEvent(po.id, "Desain", `Gambar kerja v${version} diunggah: ${namaTersimpan}`, user, {
    stage: selected.includes(3) ? 3 : 1,
    stageKey: selected.includes(3) ? "desain" : "po",
    toValue: `v${version}`,
    note: kompresi.keterangan,
  });
  return {
    ok: true,
    poId: po.id,
    version,
    ukuranAsli: kompresi.ukuranAsli,
    ukuranTersimpan: kompresi.ukuranTersimpan,
    dikompresi: kompresi.dikompresi,
    keteranganUkuran: kompresi.keterangan,
    message: `Gambar kerja ${poLabelOf(po)} tersimpan sebagai v${version} (${namaTersimpan}) — nempel ke PO dan tampil di Cetak SPK semua tahap vendor. ${kompresi.keterangan}`,
  };
}
