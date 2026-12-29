import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPoDetail, loadProcesses, loadVendors } from "@/lib/data";
import { saveHpp } from "@/app/actions";
import { invoiceAction } from "@/app/actions-pipeline";
import { batalAccBom, batalPo, batalSuratJalan, koreksiPemakaian } from "@/app/actions-pembalikan";
import { materialReady } from "@/lib/pipeline";
import { rupiah } from "@/lib/format";
import { catatanStage, tentukanVendor, uploadGambarKerja } from "@/app/actions-distribusi";
import { Card, CardBody, CardHeader, Field, Money, PoStatusBadge, StageBadge, btnGhost, btnPrimary, inputCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { InputPopup } from "@/components/InputPopup";
import { PipelineMarker } from "@/components/PipelineMarker";
import { formatDate, formatDateTimeWib, formatStamp, daysBetween, todayIso } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
import { MATERIAL_STATUS_LABEL, QC_STATUS_LABEL, isCetakProcess, isPondProcess, processLabelWithGroup, stageLabel } from "@/lib/pipeline";
import { GambarKerjaField, SudahSampaiButton } from "./DetailActions";

/**
 * Detail PO ramping (pratinjau kontrak 2026-12-26): ringkasan satu PO,
 * bukan tempat kerja kedua. Kepala identitas, tahapan terpilih sejak
 * input + progres, gambar kerja, ringkasan kunci berlink ke menu asli,
 * garis riwayat vendor, log perpindahan tahap, keluhan + ongkir.
 * Kerja harian tetap di Antrean Produksi dan menu masing-masing —
 * banner, 9 kotak tombol, form pemakaian bahan, form invoice, dan
 * tabel Register penuh tidak ada lagi di sini.
 * Penentuan vendor perencanaan di muka boleh dari sini (kepingan/proses
 * yang belum ada vendornya) lewat pop-up sederhana.
 */

const ANTREAN_HREF: Record<number, string> = {
  1: "/antrean/menunggu-bahan",
  2: "/antrean/menunggu-bahan",
  3: "/antrean/desain",
  4: "/antrean/cetak",
  5: "/antrean/finishing",
  6: "/antrean/pond",
  7: "/antrean/perakitan",
  8: "/antrean/qc-packing",
  9: "/antrean/pengiriman",
};

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";

export default async function PoDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pesan?: string; galat?: string }>;
}) {
  const { id } = await params;
  const { pesan, galat } = await searchParams;
  const [detail, processes, vendors, user] = await Promise.all([
    loadPoDetail(id),
    loadProcesses(),
    loadVendors(),
    getSessionUser(),
  ]);
  if (!detail) notFound();
  const myRoles = user?.roles ?? [];
  const canRole = (...roles: string[]) => myRoles.some(isFullAccessRole) || roles.some((r) => myRoles.includes(r));
  const canKoordinator = canRole("Koordinator Vendor");
  const canGambar = canRole("Desain", "Admin SPK & Tagih", "Purchasing", "Koordinator Vendor");
  const canKeluhan = canRole("Admin SPK & Tagih", "Finance", "Admin Produksi", "Koordinator Vendor");
  const canOngkir = canRole("Finance");
  const canBatalPo = canRole("Koordinator Vendor", "Admin Produksi");
  const canPurchasing = canRole("Purchasing");
  const poBatal = detail.status === "batal";
  const netUsages = [...detail.usages.reduce((map, u) => {
    const g = map.get(u.materialId) ?? { materialId: u.materialId, material: u.material, unit: u.unit, qty: 0 };
    g.qty += u.qty;
    map.set(u.materialId, g);
    return map;
  }, new Map<number, { materialId: number; material: string; unit: string; qty: number }>()).values()]
    .filter((g) => g.materialId > 0 && g.qty > 0);
  const invoiceSisaTotal = Math.max(detail.hpp.processCost, 0);

  const today = todayIso();
  const stage = detail.pipelineStage;
  const antreanHref = ANTREAN_HREF[stage];
  const soUtama = detail.kledoNo && detail.kledoNo !== detail.id ? detail.kledoNo : detail.id;

  // Badge urgensi: sudah berapa hari di tahapan ini + H-/H+ deadline.
  const diffDeadline = detail.dueDate ? daysBetween(today, detail.dueDate) : null;
  const badgeDeadline =
    stage >= 10
      ? { text: "Selesai", cls: "bg-slate-200 text-slate-700" }
      : diffDeadline === null
        ? { text: "Belum ada deadline", cls: "bg-slate-200 text-slate-700" }
        : diffDeadline < 0
          ? { text: `H+${Math.abs(diffDeadline)} lewat deadline`, cls: "bg-[#dc2626] text-white" }
          : diffDeadline === 0
            ? { text: "H-0 deadline hari ini", cls: "bg-[#dc2626] text-white" }
            : diffDeadline <= 4
              ? { text: `H-${diffDeadline}`, cls: "bg-[#ea580c] text-white" }
              : { text: `H-${diffDeadline}`, cls: "bg-[#16a34a] text-white" };
  const badgeAging =
    stage < 10 && detail.agingDays !== null
      ? detail.agingDays <= 0
        ? "Masuk tahapan ini hari ini"
        : `Sudah ${detail.agingDays} hari di tahapan ini`
      : "";

  const openStage = detail.stages.find((s) => ["dikirim", "diterima", "dikerjakan"].includes(s.status));
  // Perlengkapan dipakai: dari tahap vendor yang belum selesai.
  const equipmentDipakai = detail.stages
    .filter((s) => s.status !== "selesai" && s.status !== "lanjut")
    .flatMap((s) => (s.equipment ?? []).map((e) => ({ stage: s, equipment: e })));
  const equipmentSampai = (status: string) =>
    /sampai|terpasang|sudah/i.test(status) && !/menunggu|belum/i.test(status);

  // Proses/kepingan yang belum ada vendornya — boleh ditentukan di muka
  // dari detail (perencanaan), vendor droplist hanya yang bisa proses itu.
  type BelumVendor = { process: string; stageId: number | null };
  const belumVendor: BelumVendor[] = detail.stages
    .filter((s) => (s.status as string) === "belum_vendor" || !s.vendor)
    .map((s) => ({ process: s.process, stageId: s.id }));
  const stageOfProcess = (name: string) =>
    detail.stages.find((s) => s.process.toLowerCase() === name.toLowerCase());
  const sudahAdaBelum = (process: string) =>
    belumVendor.some((b) => b.process.toLowerCase() === process.toLowerCase());
  if (detail.selectedStages.includes(4) && !detail.stages.some((x) => isCetakProcess(x.process, x.kelompok)) && !sudahAdaBelum("Cetak")) {
    belumVendor.push({ process: "Cetak", stageId: null });
  }
  for (const chip of detail.finishingChips) {
    if (!chip.vendor && !sudahAdaBelum(chip.process)) {
      belumVendor.push({ process: chip.process, stageId: chip.stageId ?? stageOfProcess(chip.process)?.id ?? null });
    }
  }
  if (detail.selectedStages.includes(6) && !detail.stages.some((x) => isPondProcess(x.process, x.kelompok)) && !sudahAdaBelum("Pond")) {
    belumVendor.push({ process: "Pond", stageId: null });
  }
  for (const chip of detail.perakitanChips) {
    if (!chip.vendor && !sudahAdaBelum(chip.process)) {
      belumVendor.push({ process: chip.process, stageId: chip.stageId ?? stageOfProcess(chip.process)?.id ?? null });
    }
  }
  const vendorOptionsOf = (process: string) =>
    vendors
      .filter((v) => v.active && v.processes.some((p) => p.name.toLowerCase() === process.toLowerCase()))
      .map((v) => ({
        id: v.id,
        name: v.name,
        starred: v.processes.some((p) => p.name.toLowerCase() === process.toLowerCase() && p.starred),
      }))
      .sort((a, b) => Number(b.starred) - Number(a.starred) || a.name.localeCompare(b.name, "id"));
  const processIdOf = (process: string) =>
    processes.find((p) => p.name.toLowerCase() === process.toLowerCase())?.id ?? "";

  // Ringkasan kunci.
  const bomText =
    detail.bomItems.length === 0
      ? "BOM belum diisi — menunggu Purchasing input BOM di menu BOM dan Stock"
      : `${detail.bomItems.map((b) => `${b.material} ${b.qty.toLocaleString("id-ID")} ${b.unit}`).join(" • ")} • ${MATERIAL_STATUS_LABEL[detail.materialStatus] ?? detail.materialStatus}${
          detail.bomShortages.length
            ? ` • bahan menyusul kurang ${detail.bomShortages.map((x) => `${x.material} ${x.qty.toLocaleString("id-ID")} ${x.unit}`).join(", ")}`
            : ""
        }`;
  const qcText = `${QC_STATUS_LABEL[detail.qcStatus] ?? detail.qcStatus} • petugas QC ${detail.qcOfficerName || "ditunjuk per PO (bawaan Koordinator Vendor)"}${
    detail.pipeline.qcPassQty || detail.pipeline.qcRejectQty
      ? ` • lolos ${detail.pipeline.qcPassQty.toLocaleString("id-ID")} • reject ${detail.pipeline.qcRejectQty.toLocaleString("id-ID")}`
      : ""
  }`;
  const suratJalanText = detail.deliveryNoteNo
    ? `Surat jalan ${detail.deliveryNoteNo} sudah terbit`
    : "Belum dibuat • dibuat dari OperationKu saat siap kirim";
  const riwayatStages = detail.stages.filter((s) => (s.status as string) !== "belum_vendor" && s.vendor);
  const prosesTanpaInvoice = riwayatStages.filter(
    (s) => !detail.invoices.some((i) => i.process.toLowerCase() === s.process.toLowerCase() && i.vendor === s.vendor),
  );
  const invoiceText = `${detail.invoices.length} dari ${riwayatStages.length} proses tercatat sama dengan Kledo${
    prosesTanpaInvoice.length ? ` • menunggu invoice ${prosesTanpaInvoice.map((s) => processLabelWithGroup(s.process, s.kelompok)).join(", ")}` : ""
  }`;
  const registerText = `Total sementara ${detail.hpp.total.toLocaleString("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 })} • ${detail.hpp.perBox.toLocaleString("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 })} / ${detail.unit} • ${
    detail.hppValidatedAt
      ? `tervalidasi Finance${detail.hppValidatedBy ? ` oleh ${detail.hppValidatedBy}` : ""} ${formatDateTimeWib(detail.hppValidatedAt)}`
      : "belum divalidasi Finance"
  }`;
  const ringkasan: { bagian: string; ringkas: string; href: string; tombol: string }[] = [
    { bagian: "BOM / status bahan", ringkas: bomText, href: "/bahan", tombol: "Bill Of Material →" },
    { bagian: "QC", ringkas: qcText, href: "/antrean/qc-packing", tombol: "Antrean QC & Packing →" },
    {
      bagian: "Surat jalan",
      ringkas: suratJalanText,
      href: detail.deliveryNoteNo ? `/po/${encodeURIComponent(detail.id)}/surat-jalan` : "/antrean/pengiriman",
      tombol: detail.deliveryNoteNo ? "Surat Jalan →" : "Antrean Pengiriman →",
    },
    { bagian: "Invoice vendor tercatat", ringkas: invoiceText, href: "/invoice", tombol: "Invoice Vendor →" },
    { bagian: "Register HPP", ringkas: registerText, href: "/hpp", tombol: "Register HPP →" },
  ];

  const totalWaktuVendor = riwayatStages.reduce((sum, s) => sum + (s.days ?? s.daysRunning ?? 0), 0);
  const gambar = detail.gambar ?? null;
  const gambarVersions = detail.gambarVersions ?? [];
  const gambarIsImage = gambar ? gambar.mime.startsWith("image/") || /\.(jpe?g|png)$/i.test(gambar.filename) : false;

  return (
    <div>
      <Link href="/po" className="text-sm font-semibold text-slate-600 hover:underline">
        ← Pesanan (PO)
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="mb-3">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Detail PO — {soUtama}</h1>
            <HelpButton title={`Detail PO — ${soUtama}`}>
              <p>
                PO: {detail.id} • {detail.product} • ringkasan satu PO, bukan tempat kerja kedua. Tahapan sudah
                diketahui sejak input PO; distribusi proses ke vendor dikerjakan Koordinator Vendor di Antrean
                Produksi.
              </p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
            PO: {detail.id} • {detail.product} • ringkasan satu PO.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <PoStatusBadge status={detail.status} />
          {antreanHref && !poBatal && (
            <Link href={antreanHref} className={btnPrimary}>
              Kerjakan di Antrean {stageLabel(stage)} →
            </Link>
          )}
          <Link href={`/po/${encodeURIComponent(detail.id)}/spk`} className={btnGhost}>
            Cetak SPK
          </Link>
          {!poBatal && canPurchasing && materialReady(detail.materialStatus) && (
            <InputPopup
              buttonLabel="Batal ACC BOM"
              title={`Batal ACC BOM ${soUtama}?`}
              sub={`Yang berbalik: stok kembali ${netUsages.map((g) => `${g.material} ${g.qty.toLocaleString("id-ID")} ${g.unit}`).join(", ") || "—"}, HPP bahan berkurang, PO menunggu ACC lagi.`}
              submitLabel="Proses Batal ACC"
              action={batalAccBom}
              variant="ghost"
              gridClassName="sm:grid-cols-1"
            >
              <input type="hidden" name="poId" value={detail.id} />
              <Field label="Alasan batal ACC *">
                <input name="alasan" required className={inputCls} placeholder="mis. salah ACC / BOM mau diubah" />
              </Field>
              <p className="text-xs text-slate-600">
                Hanya bisa sebelum tahap vendor selesai. Sesudah produksi jalan, pakai Koreksi Pemakaian Bahan.
              </p>
            </InputPopup>
          )}
          {!poBatal && (canPurchasing || canKoordinator) && netUsages.length > 0 && (
            <InputPopup
              buttonLabel="Koreksi Pemakaian"
              title={`Koreksi pemakaian bahan ${soUtama}`}
              sub="Qty yang tidak jadi terpakai kembali ke stok, Register HPP berkurang snapshot harga asal."
              submitLabel="Proses Koreksi"
              action={koreksiPemakaian}
              variant="ghost"
              gridClassName="sm:grid-cols-1"
            >
              <input type="hidden" name="poId" value={detail.id} />
              <Field label="Bahan *">
                <select name="materialId" required className={inputCls}>
                  {netUsages.map((g) => (
                    <option key={g.materialId} value={g.materialId}>
                      {g.material} — sisa pemakaian {g.qty.toLocaleString("id-ID")} {g.unit}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Qty koreksi (kembali ke stok) *">
                <input name="qtyKoreksi" type="number" min="1" required className={inputCls} />
              </Field>
              <Field label="Alasan koreksi *">
                <input name="alasan" required className={inputCls} placeholder="mis. sisa lembar tidak terpakai" />
              </Field>
              <p className="text-xs text-slate-600">
                Qty koreksi tidak boleh melebihi sisa pemakaian asal — sistem menolak bila melebihi.
              </p>
            </InputPopup>
          )}
          {!poBatal && canBatalPo && detail.deliveryNoteNo && ["surat_jalan", "terkirim"].includes(detail.packingStatus) && (
            <InputPopup
              buttonLabel="Batalkan Surat Jalan"
              title={`Batalkan surat jalan ${detail.deliveryNoteNo}?`}
              sub="Pengiriman dibatalkan, PO kembali siap kirim. Nomor lama tidak dipakai ulang."
              submitLabel="Proses Batal"
              action={batalSuratJalan}
              variant="ghost"
              gridClassName="sm:grid-cols-1"
            >
              <input type="hidden" name="poId" value={detail.id} />
              <Field label="Alasan batal surat jalan *">
                <input name="alasan" required className={inputCls} placeholder="mis. salah alamat / barang belum lengkap" />
              </Field>
            </InputPopup>
          )}
          {!poBatal && canBatalPo && detail.status !== "selesai" && (
            <InputPopup
              buttonLabel="Batalkan PO"
              title={`Batalkan PO ${soUtama}?`}
              sub={`Satu aksi membalik semua: antrean tahap vendor dibersihkan, stok kembali (${netUsages.map((g) => `${g.material} ${g.qty.toLocaleString("id-ID")} ${g.unit}`).join(", ") || "tidak ada pemakaian"}), invoice vendor dibalik ${rupiah(invoiceSisaTotal)} dari Register HPP${detail.deliveryNoteNo ? ", surat jalan ikut BATAL" : ""}.`}
              submitLabel="Proses Batal PO"
              action={batalPo}
              variant="red"
              gridClassName="sm:grid-cols-1"
            >
              <input type="hidden" name="poId" value={detail.id} />
              <Field label="Alasan pembatalan PO *">
                <input name="alasan" required className={inputCls} placeholder="mis. pelanggan batal order" />
              </Field>
              <p className="text-xs text-slate-600">
                PO tidak dihapus — berlabel BATAL, history asal + dokumen pembalik tetap terbaca.
                Tagihan pelanggan/invoice resmi di Kledo disesuaikan keuangan di Kledo.
              </p>
            </InputPopup>
          )}
        </div>
      </div>
      {pesan && <p className="mb-4 rounded-xl bg-emerald-100 px-4 py-2.5 text-sm font-semibold text-emerald-900">{pesan}</p>}
      {galat && <p className="mb-4 rounded-xl bg-rose-100 px-4 py-2.5 text-sm font-semibold text-rose-900">{galat}</p>}

      {/* Kepala identitas */}
      <Card className="mb-4">
        <CardHeader color="blue" title="Kepala PO" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 uppercase">
                <th className={th}>No. SO (Kledo)</th>
                <th className={th}>PO pelanggan</th>
                <th className={th}>Pelanggan</th>
                <th className={th}>Produk</th>
                <th className={th}>Jumlah</th>
                <th className={th}>Tanggal PO</th>
                <th className={th}>Deadline</th>
                <th className={th}>Catatan</th>
              </tr>
            </thead>
            <tbody>
              <tr className="align-top">
                <td className={`${td} font-bold text-blue-800`}>{soUtama}</td>
                <td className={td}>{detail.id}</td>
                <td className={td}>{detail.customer}</td>
                <td className={`${td} font-semibold text-slate-900`}>{detail.product}</td>
                <td className={`${td} whitespace-nowrap tabular-nums`}>
                  {detail.qty.toLocaleString("id-ID")} {detail.unit}
                </td>
                <td className={`${td} whitespace-nowrap`}>{formatDate(detail.poDate)}</td>
                <td className={`${td} whitespace-nowrap`}>
                  {detail.dueDate ? formatDate(detail.dueDate) : "—"}
                  {diffDeadline !== null && stage < 10 && (
                    <span className={`ml-1.5 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${badgeDeadline.cls}`}>
                      {diffDeadline < 0 ? `lewat ${Math.abs(diffDeadline)} hari` : `H-${diffDeadline}`}
                    </span>
                  )}
                </td>
                <td className={td}>{detail.notes || "—"}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Tahapan terpilih sejak input + progres */}
      <Card className="mb-4">
        <CardHeader
          color="orange"
          title="Tahapan terpilih sejak input + progres"
          action={
            belumVendor.length > 0 || antreanHref ? (
              <HelpButton title="Tahapan terpilih sejak input + progres">
                {belumVendor.length > 0 && (
                  <p>
                    Prosesnya sudah diketahui sejak input PO — Koordinator Vendor mendistribusikannya ke vendor mana.
                    Kepingan berikutnya boleh ditentukan vendornya dari sini sebelum tahapannya berjalan.
                  </p>
                )}
                {antreanHref && (
                  <p>
                    Distribusi vendor, tambah proses finishing/perakitan, dan penyelesaian kepingan dikerjakan di
                    antrean tahap yang sedang berjalan. Vendor kepingan berikutnya boleh ditentukan perencanaan di muka
                    dari antreannya.
                  </p>
                )}
              </HelpButton>
            ) : undefined
          }
        />
        <CardBody>
          {(badgeAging || badgeDeadline) && (
            <p className="mb-2">
              <span className={`inline-block rounded-full px-3 py-1 text-[12.5px] font-extrabold ${badgeDeadline.cls}`}>
                {[badgeAging, badgeDeadline.text].filter(Boolean).join(" • ")}
              </span>
            </p>
          )}
          <PipelineMarker
            stage={stage}
            holder={detail.pipelineHolder}
            vendor={detail.currentVendor}
            finishingChips={detail.finishingChips}
            perakitanChips={detail.perakitanChips}
            selectedStages={detail.selectedStages}
          />
          <div className="mt-3 space-y-1.5 text-sm text-slate-700">
            <p>
              <strong>Vendor sekarang:</strong>{" "}
              {openStage ? (
                <>
                  {openStage.vendor || "belum ditentukan"} • {openStage.process}
                  {detail.spkNo ? ` • ${detail.spkNo}` : ""}
                  {openStage.qtyReject > 0 ? ` • reject ${openStage.qtyReject.toLocaleString("id-ID")}` : ""}
                </>
              ) : detail.currentVendorStage ? (
                <>
                  {detail.currentVendorStage.vendor} • {detail.currentVendorStage.process}
                  {detail.spkNo ? ` • ${detail.spkNo}` : ""}
                </>
              ) : (
                <>belum ada vendor berjalan{detail.spkNo ? ` • ${detail.spkNo}` : " • SPK belum terbit"}</>
              )}
            </p>
            {equipmentDipakai.length > 0 && (
              <div>
                <p>
                  <strong>Perlengkapan dipakai:</strong>{" "}
                  {equipmentDipakai
                    .map(({ equipment: e }) => `${e.jenis} ${e.sku}${e.name ? ` (${e.name})` : ""}`)
                    .join(" • ")}
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  {equipmentDipakai.map(({ stage: s, equipment: e }) =>
                    equipmentSampai(e.status) ? (
                      <li key={`${s.id}-${e.id}`}>
                        <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900">
                          {e.jenis} {e.sku} — Sudah di {e.toLabel}
                        </span>
                      </li>
                    ) : (
                      <li key={`${s.id}-${e.id}`} className="flex flex-wrap items-center gap-2">
                        <span className="inline-block rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-900">
                          Menunggu perlengkapan {e.jenis} {e.sku} dari {e.fromLabel} → {e.toLabel}
                        </span>
                        {canKoordinator && (
                          <SudahSampaiButton poId={detail.id} stageId={s.id} equipmentId={e.id} sku={e.sku} />
                        )}
                      </li>
                    ),
                  )}
                </ul>
              </div>
            )}
            {openStage?.kendala && (
              <p className="font-semibold text-rose-700">
                Kendala: {openStage.kendala}
                {openStage.kendalaEta ? ` • perkiraan selesai ${formatDate(openStage.kendalaEta)}` : ""}
              </p>
            )}
          </div>

          {belumVendor.length > 0 && (
            <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
              <p className="text-sm font-bold text-slate-900">Tentukan vendor perencanaan di muka</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {belumVendor.map((b) => {
                  const options = vendorOptionsOf(b.process);
                  return canKoordinator ? (
                    <InputPopup
                      key={b.process}
                      buttonLabel={`Tentukan vendor ${b.process}`}
                      title={`Tentukan vendor — ${b.process}`}
                      sub={`PO ${soUtama} • ${detail.product}. Daftar vendor hanya yang bisa proses ${b.process}, unggulan ★ tampil paling atas.`}
                      submitLabel="Simpan vendor"
                      action={tentukanVendor}
                      variant="small"
                      gridClassName="sm:grid-cols-1"
                    >
                      <input type="hidden" name="poId" value={detail.id} />
                      <input type="hidden" name="process" value={b.process} />
                      <input type="hidden" name="processName" value={b.process} />
                      <input type="hidden" name="processId" value={processIdOf(b.process)} />
                      {b.stageId !== null && <input type="hidden" name="stageId" value={b.stageId} />}
                      <input type="hidden" name="equipmentIds" value="[]" />
                      <input type="hidden" name="alasan" value="" />
                      <input type="hidden" name="catatanVendor" value="" />
                      <Field label="Vendor *">
                        <select name="vendorId" required className={inputCls} defaultValue="">
                          <option value="" disabled>
                            Pilih vendor {b.process}…
                          </option>
                          {options.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                              {v.starred ? " ★" : ""}
                            </option>
                          ))}
                        </select>
                      </Field>
                      {options.length === 0 && (
                        <p className="text-xs font-semibold text-rose-700">
                          Belum ada vendor aktif yang bisa proses {b.process} — daftarkan dulu di Data Master › Vendor.
                        </p>
                      )}
                    </InputPopup>
                  ) : (
                    <span key={b.process} className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-300">
                      {b.process}: vendor belum ditentukan (Koordinator Vendor)
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {antreanHref && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <Link href={antreanHref} className={btnPrimary}>
                Kerjakan di Antrean {stageLabel(stage)} →
              </Link>
            </p>
          )}
        </CardBody>
      </Card>

      {/* Gambar kerja */}
      <Card className="mb-4">
        <CardHeader
          color="cyan"
          title="Gambar kerja"
          action={
            <span className="inline-flex items-center gap-2">
              <HelpButton title="Gambar kerja">
                {gambar ? (
                  <p>Gambar ini otomatis tampil di lembar Cetak SPK semua tahap vendor PO ini.</p>
                ) : (
                  <p>
                    Belum ada gambar kerja untuk PO ini. Diunggah sekali di awal (di Input PO atau di sini sebelum SPK
                    terbit), nempel ke PO ini, dan otomatis tampil di lembar Cetak SPK semua tahap vendor.
                  </p>
                )}
              </HelpButton>
              {canGambar && (
                <InputPopup
                  buttonLabel={gambar ? "Ganti gambar" : "Unggah gambar kerja"}
                  title={gambar ? "Ganti gambar kerja" : "Unggah gambar kerja"}
                  sub={`PO ${soUtama} • JPG/PNG/PDF, maks 10 MB. Versi baru jadi versi aktif dan otomatis tampil di lembar Cetak SPK semua tahap vendor PO ini.`}
                  submitLabel="Unggah gambar"
                  action={uploadGambarKerja}
                  variant="small"
                  gridClassName="sm:grid-cols-1"
                >
                  <input type="hidden" name="poId" value={detail.id} />
                  <Field label="File gambar kerja *">
                    <GambarKerjaField name="gambar" required />
                  </Field>
                </InputPopup>
              )}
            </span>
          }
        />
        <CardBody>
          {gambar ? (
            <>
              <p className="text-sm text-slate-700">
                Versi aktif: <strong>v{gambar.version} — {gambar.filename}</strong>
                {gambar.uploadedBy ? ` • diunggah ${gambar.uploadedBy}` : ""} • {formatDateTimeWib(gambar.createdAt)}.
              </p>
              <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                {gambar.statusArsip === "terarsip" ? (
                  <p className="text-center text-sm text-slate-600">
                    Gambar ini sudah diarsipkan ke Google Drive
                    {gambar.arsipPada ? ` pada ${formatDateTimeWib(gambar.arsipPada)}` : ""} supaya database
                    ringan.{" "}
                    <a href={gambar.arsipUrl} target="_blank" rel="noreferrer" className="font-bold text-blue-800 hover:underline">
                      Buka arsip {gambar.filename} →
                    </a>
                  </p>
                ) : gambar.statusArsip === "terhapus" ? (
                  <p className="text-center text-sm text-slate-600">
                    Gambar ini sudah dihapus permanen
                    {gambar.hapusOleh ? ` oleh ${gambar.hapusOleh}` : ""}
                    {gambar.hapusPada ? ` pada ${formatDateTimeWib(gambar.hapusPada)}` : ""}
                    {gambar.hapusAlasan ? ` — alasan: ${gambar.hapusAlasan}` : ""}.
                  </p>
                ) : gambarIsImage ? (
                  /* Gambar kerja tersimpan server (URL dari data PO). */
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={gambar.url} alt={`Gambar kerja ${detail.product} v${gambar.version}`} className="mx-auto max-h-80 max-w-full rounded-lg" />
                ) : (
                  <p className="text-center text-sm text-slate-600">
                    File PDF:{" "}
                    <a href={gambar.url} target="_blank" rel="noreferrer" className="font-bold text-blue-800 hover:underline">
                      Buka {gambar.filename} →
                    </a>
                  </p>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-600">Belum ada gambar kerja untuk PO ini.</p>
          )}
          {gambarVersions.length > 0 && (
            <>
              <p className="mt-3 text-sm font-bold text-slate-900">Riwayat versi</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-600">
                {[...gambarVersions]
                  .sort((a, b) => b.version - a.version)
                  .map((v) => (
                    <li key={v.version}>
                      {v.statusArsip === "terarsip" ? (
                        <a href={v.arsipUrl} target="_blank" rel="noreferrer" className="font-semibold text-blue-800 hover:underline">
                          v{v.version} — {v.filename} (arsip Drive)
                        </a>
                      ) : v.statusArsip === "terhapus" ? (
                        <span className="font-semibold text-slate-500">
                          v{v.version} — {v.filename} (dihapus permanen
                          {v.hapusOleh ? ` oleh ${v.hapusOleh}` : ""}
                          {v.hapusAlasan ? `: ${v.hapusAlasan}` : ""})
                        </span>
                      ) : (
                        <a href={v.url} target="_blank" rel="noreferrer" className="font-semibold text-blue-800 hover:underline">
                          v{v.version} — {v.filename}
                        </a>
                      )}
                      {v.uploadedBy ? ` • ${v.uploadedBy}` : ""} • {formatDateTimeWib(v.createdAt)}
                      {gambar && v.version === gambar.version ? " • versi aktif" : ""}
                    </li>
                  ))}
              </ul>
            </>
          )}
        </CardBody>
      </Card>

      {/* Ringkasan kunci */}
      <Card className="mb-4">
        <CardHeader color="purple" title="Ringkasan kunci" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 uppercase">
                <th className={th}>Bagian</th>
                <th className={th}>Ringkasan</th>
                <th className={th}>Tombol tautan</th>
              </tr>
            </thead>
            <tbody>
              {ringkasan.map((r) => (
                <tr key={r.bagian} className="border-b border-slate-100 align-top last:border-b-0">
                  <td className={`${td} font-bold whitespace-nowrap text-slate-900`}>{r.bagian}</td>
                  <td className={`${td} text-slate-700`}>{r.ringkas}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <Link href={r.href} className="font-bold text-blue-800 hover:underline">
                      {r.tombol}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Garis riwayat vendor */}
      <Card className="mb-4">
        <CardHeader
          color="green"
          title="Garis riwayat vendor"
          action={
            <HelpButton title="Garis riwayat vendor">
              <p>
                Penentuan vendor proses berikutnya dan penambahan finishing di tengah proses dikerjakan di Antrean
                Produksi, bukan di detail ini.
              </p>
            </HelpButton>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 uppercase">
                <th className={th}>Proses</th>
                <th className={th}>Vendor</th>
                <th className={th}>Mulai</th>
                <th className={th}>Selesai</th>
                <th className={th}>Lama</th>
                <th className={`${th} text-right`}>Qty masuk</th>
                <th className={`${th} text-right`}>Qty jadi</th>
                <th className={`${th} text-right`}>Reject</th>
                <th className={th}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {riwayatStages.map((s) => (
                <tr key={s.id} className="border-b border-slate-100 align-top last:border-b-0">
                  <td className={`${td} font-bold text-slate-900`}>
                    {processLabelWithGroup(s.process, s.kelompok)}
                    <span className="mt-0.5 block">
                      <StageBadge status={s.status} />
                    </span>
                    {s.kendala && (
                      <span className="mt-0.5 block text-xs font-semibold text-rose-700">
                        Kendala: {s.kendala}
                        {s.kendalaEta ? ` • perkiraan selesai ${formatDate(s.kendalaEta)}` : ""}
                      </span>
                    )}
                    {(s.note || s.vendorNote) && (
                      <span className="mt-0.5 block text-xs font-normal text-slate-500">
                        {[s.note, s.vendorNote ? `vendor: ${s.vendorNote}` : ""].filter(Boolean).join(" • ")}
                      </span>
                    )}
                  </td>
                  <td className={td}>
                    {s.vendorId ? (
                      <Link href={`/vendor/${s.vendorId}`} className="font-semibold text-slate-800 hover:underline">
                        {s.vendor}
                      </Link>
                    ) : (
                      s.vendor || <span className="text-slate-500">belum ditentukan</span>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{s.dateIn ? formatStamp(s.dateIn) : "—"}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    {s.dateOut ? formatStamp(s.dateOut) : s.status === "selesai" || s.status === "lanjut" ? "—" : "berjalan"}
                  </td>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>
                    {s.days !== null ? `${s.days} hari` : s.daysRunning !== null ? `${s.daysRunning} hari` : "—"}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{s.qtyIn.toLocaleString("id-ID")}</td>
                  <td className={`${td} text-right tabular-nums`}>
                    {s.qtyDone ? s.qtyDone.toLocaleString("id-ID") : "—"}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>
                    {s.qtyReject.toLocaleString("id-ID")}
                    {!s.dateOut && s.qtyReject > 0 ? <span className="block text-xs text-slate-500">sementara</span> : null}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {canKoordinator && (
                        <InputPopup
                          buttonLabel="Catatan"
                          title={`Catatan tahap — ${s.process}`}
                          sub="Jumlah tercetak riil, waste/reject, tanggal selesai, catatan, dan kendala tahap vendor ini."
                          submitLabel="Simpan catatan"
                          action={catatanStage}
                          variant="small"
                        >
                          <input type="hidden" name="poId" value={detail.id} />
                          <input type="hidden" name="stageId" value={s.id} />
                          <Field label="Jumlah tercetak riil / qty jadi">
                            <input name="qtyDone" type="number" min="0" defaultValue={s.qtyDone || ""} className={inputCls} />
                          </Field>
                          <Field label="Waste / qty reject">
                            <input name="qtyReject" type="number" min="0" defaultValue={s.qtyReject || ""} className={inputCls} />
                          </Field>
                          <Field label="Tanggal selesai">
                            <input name="dateOut" type="date" defaultValue={s.dateOut.slice(0, 10)} className={inputCls} />
                          </Field>
                          <Field label="Catatan internal">
                            <input name="note" defaultValue={s.note} className={inputCls} />
                          </Field>
                          <Field label="Catatan vendor">
                            <input name="vendorNote" defaultValue={s.vendorNote} className={inputCls} />
                          </Field>
                          <Field label="Kendala (bila ada)">
                            <input name="kendala" defaultValue={s.kendala ?? ""} className={inputCls} />
                          </Field>
                          <Field label="Perkiraan selesai">
                            <input name="kendalaEta" type="date" defaultValue={(s.kendalaEta ?? "").slice(0, 10)} className={inputCls} />
                          </Field>
                        </InputPopup>
                      )}
                      <Link
                        href={`/po/${encodeURIComponent(detail.id)}/spk?stage=${s.id}`}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50"
                      >
                        Cetak SPK
                      </Link>
                    </span>
                  </td>
                </tr>
              ))}
              {riwayatStages.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-6 text-center text-sm text-slate-500">
                    Belum ada tahap vendor tercatat — vendor ditentukan Koordinator Vendor di Antrean Produksi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <CardBody className="border-t border-slate-100">
          <p className="text-sm text-slate-600">
            Total waktu vendor sejauh ini <strong>{totalWaktuVendor} hari</strong> • total reject{" "}
            <strong>{detail.totalReject.toLocaleString("id-ID")}</strong>.
          </p>
        </CardBody>
      </Card>

      {/* Log perpindahan tahap */}
      <Card className="mb-4">
        <CardHeader color="indigo" title="Log Perpindahan Tahap" />
        <CardBody className="px-0 py-0">
          {detail.events.length === 0 && (
            <p className="px-4 py-3 text-sm text-slate-500">Belum ada perpindahan tahapan tercatat.</p>
          )}
          <ol>
            {[...detail.events].reverse().map((e, idx, arr) => {
              const prev = arr[idx + 1];
              const selisih = (() => {
                if (!prev) return "";
                const ms = new Date(e.createdAt).getTime() - new Date(prev.createdAt).getTime();
                if (!Number.isFinite(ms) || ms < 0) return "";
                const menit = Math.round(ms / 60000);
                const hari = Math.floor(menit / 1440);
                const jam = Math.floor((menit % 1440) / 60);
                if (hari > 0) return jam > 0 ? `${hari} hari ${jam} jam` : `${hari} hari`;
                if (jam > 0) return `${jam} jam`;
                return menit > 0 ? `${menit} menit` : "kurang dari 1 menit";
              })();
              return (
                <li key={e.id} className="border-b border-slate-100 px-4 py-3 text-sm last:border-b-0">
                  <p className="font-bold text-slate-900">
                    {e.event}
                    <span className="font-semibold text-slate-500"> • {stageLabel(e.stage)}</span>
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-slate-500">
                    {e.actorName || "Sistem"}
                    {e.actorRole ? ` (${e.actorRole})` : ""} • {formatDateTimeWib(e.createdAt)}
                    {e.fromValue || e.toValue ? ` • ${e.fromValue || "—"} → ${e.toValue || "—"}` : ""}
                    {selisih ? ` • selisih dari perubahan sebelumnya ${selisih}` : ""}
                  </p>
                  {e.note && <p className="mt-0.5 text-[12.5px] text-slate-500">{e.note}</p>}
                </li>
              );
            })}
          </ol>
        </CardBody>
      </Card>

      {/* Keluhan + ongkir */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            color="rose"
            title="Keluhan pelanggan"
            action={
              canKeluhan ? (
                <InputPopup
                  buttonLabel="Catat keluhan"
                  title="Catat keluhan pelanggan"
                  sub={`PO ${soUtama} • keluhan tercatat menempel di PO ini.`}
                  submitLabel="Simpan keluhan"
                  action={invoiceAction}
                  variant="small"
                  gridClassName="sm:grid-cols-1"
                >
                  <input type="hidden" name="poId" value={detail.id} />
                  <input type="hidden" name="invoiceAction" value="keluhan" />
                  <Field label="Isi keluhan *">
                    <textarea name="complaint" required rows={3} className={inputCls} placeholder="Keluhan pelanggan untuk PO ini…" />
                  </Field>
                </InputPopup>
              ) : undefined
            }
          />
          <CardBody>
            {detail.pipeline.complaint ? (
              <p className="text-sm whitespace-pre-line text-slate-700">{detail.pipeline.complaint}</p>
            ) : (
              <p className="text-sm text-slate-500">Belum ada keluhan tercatat untuk PO ini.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            color="amber"
            title="Ongkir & biaya lain"
            action={
              <span className="inline-flex items-center gap-2">
                <HelpButton title="Ongkir & biaya lain">
                  <p>Masuk Register HPP; rinciannya divalidasi Finance di menu Register HPP.</p>
                </HelpButton>
                {canOngkir && (
                <InputPopup
                    buttonLabel="Ubah ongkir / biaya lain"
                  title="Ongkir & biaya lain"
                  sub="Masuk Register HPP; rinciannya divalidasi Finance di menu Register HPP. Isian terisi nilai sekarang."
                  submitLabel="Simpan ongkir & biaya lain"
                  action={saveHpp}
                  variant="small"
                >
                  <input type="hidden" name="poId" value={detail.id} />
                  <Field label="Ongkir (Rp)">
                    <input name="shippingCost" type="number" min="0" defaultValue={detail.shippingCost} className={inputCls} />
                  </Field>
                  <Field label="Biaya lain (Rp)">
                    <input name="otherCost" type="number" min="0" defaultValue={detail.otherCost} className={inputCls} />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Catatan">
                      <input name="note" defaultValue={detail.hppNote} className={inputCls} />
                    </Field>
                  </div>
                  </InputPopup>
                )}
              </span>
            }
          />
          <CardBody>
            <p className="text-sm text-slate-700">
              Ongkir <Money value={detail.shippingCost} className="font-bold" /> • Biaya lain{" "}
              <Money value={detail.otherCost} className="font-bold" />
              {detail.hppNote ? ` • ${detail.hppNote}` : ""}
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
