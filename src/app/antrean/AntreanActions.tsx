import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { PoDetail } from "@/lib/data";
import { Field, inputCls } from "@/components/ui";
import { InputPopup } from "@/components/InputPopup";
import { isFullAccessRole } from "@/lib/rbac";
import {
  accDesign,
  assignQc,
  issueSpk,
  packingAction,
  qcRejectDecision,
  reworkDone,
  submitQc,
  type PipelineResult,
} from "@/app/actions-pipeline";
import {
  actBlue,
  actGreen,
  actOrange,
  isVendorTab,
  relevantStages,
  runningStage,
  type EquipmentOption,
  type GambarKerja,
  type StageLite,
  type VendorOption,
} from "./distribusi";
import {
  CatatanPopup,
  SelesaiPopup,
  StatusVendorButton,
  TambahFinishingPopup,
  TambahPerakitanPopup,
  TentukanVendorPopup,
  UnggahGambarPopup,
} from "./DistribusiPopups";

/**
 * Tombol aksi di kolom Aksi tabel Antrean Produksi persis pratinjau
 * (Amir 2026-12-26): Cetak/Finishing/Pond/Perakitan distribusi vendor
 * oleh Koordinator Vendor — Tentukan/Ganti vendor, Diterima Vendor →
 * Mulai Dikerjakan → Selesai, Catatan, Cetak SPK (+ Tambah proses
 * finishing/perakitan sesuai kelompoknya);
 * Desain & SPK ACC pelanggan/percetakan terpisah + Terbitkan SPK +
 * Unggah Gambar Kerja. Sub-menu lain (Menunggu Bahan/QC/Pengiriman)
 * fungsi dan gerbangnya tetap seperti sebelumnya.
 */

type AntreanUser = { name: string; username: string; role: string; roles: string[] } | null;

function AForm({
  poId,
  tabKey,
  aksi,
  action,
  children,
}: {
  poId: string;
  tabKey: string;
  aksi: string;
  action: (fd: FormData) => Promise<PipelineResult>;
  children: ReactNode;
}) {
  return (
    <form
      action={async (fd) => {
        "use server";
        const r = await action(fd);
        const key = r.ok ? "pesan" : "galat";
        const text = r.ok ? (r.message ?? "Tersimpan.") : (r.error ?? "Gagal menyimpan.");
        redirect(`/antrean/${tabKey}?${key}=${encodeURIComponent(text)}`);
      }}
      className="inline-flex flex-wrap items-center gap-2"
    >
      <input type="hidden" name="poId" value={poId} />
      <input type="hidden" name="aksi" value={aksi} />
      {children}
    </form>
  );
}

function APopup({
  poId,
  aksi,
  action,
  buttonLabel,
  title,
  sub,
  submitLabel,
  variant,
  gridClassName,
  children,
}: {
  poId: string;
  aksi: string;
  action: (fd: FormData) => Promise<PipelineResult>;
  buttonLabel: string;
  title: string;
  sub?: string;
  submitLabel?: string;
  variant?: "orange" | "blue" | "ghost" | "small";
  gridClassName?: string;
  children: ReactNode;
}) {
  return (
    <InputPopup
      buttonLabel={buttonLabel}
      title={title}
      sub={sub}
      submitLabel={submitLabel}
      action={action}
      variant={variant}
      gridClassName={gridClassName}
    >
      <input type="hidden" name="poId" value={poId} />
      <input type="hidden" name="aksi" value={aksi} />
      {children}
    </InputPopup>
  );
}

export function AntreanActions({
  detail,
  tabKey,
  user,
  users,
  stages = [],
  gambar = null,
  vendorOptionsByProcess = {},
  equipmentOptions = [],
  finishingProcesses = [],
  perakitanProcesses = [],
}: {
  detail: PoDetail;
  tabKey: string;
  user: AntreanUser;
  users: { name: string; username: string; role: string }[];
  /** Tahap vendor PO ini bentuk kontrak distribusi (kendala/equipment). */
  stages?: StageLite[];
  gambar?: GambarKerja | null;
  vendorOptionsByProcess?: Record<string, VendorOption[]>;
  equipmentOptions?: EquipmentOption[];
  finishingProcesses?: { name: string; vendors: VendorOption[] }[];
  perakitanProcesses?: { name: string; vendors: VendorOption[] }[];
}) {
  const pl = detail.pipeline;
  const myRoles = user?.roles ?? [];
  const isAdmin = myRoles.some(isFullAccessRole);
  const can = (...roles: string[]) => isAdmin || roles.some((r) => myRoles.includes(r));
  const isQcOfficer = isAdmin || (!!user && user.username === pl.qcOfficerUsername);
  const poId = detail.id;
  const poLabel = detail.kledoNo && detail.kledoNo !== detail.id ? detail.kledoNo : detail.id;

  const vendorTab = isVendorTab(tabKey) ? tabKey : null;
  const terkait = vendorTab ? relevantStages(stages, vendorTab) : [];
  const berjalan = vendorTab ? runningStage(stages, vendorTab) : null;
  const koordinator = can("Koordinator Vendor");

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tabKey === "desain" && (
        <>
          {can("Desain") && !pl.designAccCustomerAt && (
            <AForm poId={poId} tabKey={tabKey} aksi="acc-pelanggan" action={accDesign}>
              <input type="hidden" name="kind" value="pelanggan" />
              <button type="submit" className={actGreen}>ACC Pelanggan</button>
            </AForm>
          )}
          {can("Desain") && !pl.designAccPrintAt && (
            <AForm poId={poId} tabKey={tabKey} aksi="acc-percetakan" action={accDesign}>
              <input type="hidden" name="kind" value="percetakan" />
              <button type="submit" className={actGreen}>ACC Percetakan</button>
            </AForm>
          )}
          {can("Admin SPK & Tagih") &&
            !pl.spkNo &&
            pl.designAccCustomerAt &&
            pl.designAccPrintAt && (
              <AForm poId={poId} tabKey={tabKey} aksi="terbitkan-spk" action={issueSpk}>
                <button type="submit" className={actBlue}>Terbitkan SPK — Admin SPK</button>
              </AForm>
            )}
          {(can("Desain") || can("Admin SPK & Tagih")) && (
            <UnggahGambarPopup
              key={`gambar-${gambar?.version ?? 0}`}
              poId={poId}
              poLabel={poLabel}
              gambar={gambar}
            />
          )}
        </>
      )}

      {tabKey === "menunggu-bahan" && (
        <span className="inline-flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>Pesan bahan dan ACC naik ke Desain paralel di menu BOM dan Stock (Purchasing).</span>
          <Link href="/bahan" className={actOrange}>Buka BOM dan Stock →</Link>
        </span>
      )}

      {vendorTab && (
        <>
          {koordinator && berjalan && berjalan.status === "dikirim" && (
            <StatusVendorButton stage={berjalan} aksi="diterima" label="Diterima Vendor" />
          )}
          {koordinator && berjalan && berjalan.status === "diterima" && (
            <StatusVendorButton stage={berjalan} aksi="mulai" label="Mulai Dikerjakan" />
          )}
          {koordinator && berjalan && berjalan.status === "dikerjakan" && (
            <SelesaiPopup
              key={`selesai-${berjalan.id}`}
              poLabel={poLabel}
              tab={vendorTab}
              stage={berjalan}
              bomItems={detail.bomItems.map((b) => ({
                materialId: b.materialId,
                material: b.material,
                sku: b.sku,
                qty: b.qty,
                unit: b.unit,
              }))}
            />
          )}
          {koordinator && berjalan && (
            <TentukanVendorPopup
              key={`vendor-${berjalan.id}-${berjalan.vendorId ?? 0}-${berjalan.status}-${terkait.length}`}
              poId={poId}
              poLabel={poLabel}
              tab={vendorTab}
              stages={terkait}
              runningId={berjalan.id}
              vendorOptionsByProcess={vendorOptionsByProcess}
              equipmentOptions={equipmentOptions}
            />
          )}
          {koordinator && vendorTab === "finishing" && (
            <TambahFinishingPopup poId={poId} poLabel={poLabel} processes={finishingProcesses} />
          )}
          {koordinator && vendorTab === "perakitan" && (
            <TambahPerakitanPopup poId={poId} poLabel={poLabel} processes={perakitanProcesses} />
          )}
          {koordinator && berjalan && (
            <CatatanPopup
              key={`catatan-${berjalan.id}-${berjalan.kendala}-${berjalan.qtyDone}-${berjalan.qtyReject}`}
              poLabel={poLabel}
              stage={berjalan}
            />
          )}
          <Link
            href={`/po/${encodeURIComponent(poId)}/spk${berjalan ? `?stage=${berjalan.id}` : ""}`}
            target="_blank"
            className={actBlue}
          >
            Cetak SPK
          </Link>
          {pl.qcStatus === "perbaikan" && koordinator && (
            <AForm poId={poId} tabKey={tabKey} aksi="perbaikan-selesai" action={reworkDone}>
              <button type="submit" className={actGreen}>Perbaikan selesai — masuk QC lagi</button>
            </AForm>
          )}
        </>
      )}

      {tabKey === "qc-packing" && (
        <>
          {can("Koordinator Vendor") && (
            <APopup
              poId={poId}
              aksi="tunjuk-qc"
              action={assignQc}
              buttonLabel="Tunjuk petugas QC"
              title="Tunjuk petugas QC"
              submitLabel="Simpan petugas QC"
              variant="blue"
              gridClassName="sm:grid-cols-1"
            >
              <Field label="Petugas QC ditunjuk">
                <select name="qcOfficerUsername" defaultValue={pl.qcOfficerUsername} className={inputCls}>
                  {users.map((u) => (
                    <option key={u.username} value={u.username}>{u.name} ({u.role})</option>
                  ))}
                </select>
              </Field>
            </APopup>
          )}
          {isQcOfficer && pl.qcStatus !== "lolos" && pl.qcStatus !== "reject" && pl.qcStatus !== "perbaikan" && (
            <APopup
              poId={poId}
              aksi="hasil-qc"
              action={submitQc}
              buttonLabel="Input hasil QC"
              title="Hasil QC"
              submitLabel="Simpan hasil QC"
              variant="blue"
            >
              <Field label="Hasil QC *">
                <select name="qcResult" className={inputCls} defaultValue="lolos">
                  <option value="lolos">Lolos</option>
                  <option value="reject">Reject</option>
                </select>
              </Field>
              <Field label="Jumlah lolos">
                <input name="qcPassQty" type="number" min="0" defaultValue={detail.qty} className={inputCls} />
              </Field>
              <Field label="Jumlah reject">
                <input name="qcRejectQty" type="number" min="0" defaultValue={0} className={inputCls} />
              </Field>
              <Field label="Alasan (wajib bila reject)">
                <input name="qcReason" className={inputCls} placeholder="Mis. warna meleset" />
              </Field>
            </APopup>
          )}
          {pl.qcStatus === "reject" && can("Koordinator Vendor") && (
            <APopup
              poId={poId}
              aksi="keputusan-reject"
              action={qcRejectDecision}
              buttonLabel="Input keputusan reject"
              title="Keputusan reject — Koordinator Vendor"
              submitLabel="Simpan keputusan reject"
              variant="blue"
            >
              <Field label="Barang balik ke *">
                <select name="qcRejectTarget" className={inputCls} defaultValue={detail.selectedStages.includes(7) ? "perakitan" : detail.selectedStages.includes(5) ? "finishing" : "qc"}>
                  {detail.selectedStages.includes(4) && <option value="cetak">Cetak (perbaikan)</option>}
                  {detail.selectedStages.includes(5) && <option value="finishing">Finishing (perbaikan)</option>}
                  {detail.selectedStages.includes(6) && <option value="pond">Pond (perbaikan)</option>}
                  {detail.selectedStages.includes(7) && <option value="perakitan">Perakitan (lem lepas/pemasangan — perbaikan)</option>}
                  <option value="qc">QC ulang langsung</option>
                </select>
              </Field>
              <Field label="Keputusan Koordinator Vendor *">
                <input name="qcRejectDecision" required className={inputCls} placeholder="Mis. sortir + lem ulang" />
              </Field>
            </APopup>
          )}
          {pl.qcStatus === "perbaikan" && can("Koordinator Vendor") && (
            <AForm poId={poId} tabKey={tabKey} aksi="perbaikan-selesai" action={reworkDone}>
              <button type="submit" className={actGreen}>Perbaikan selesai — masuk QC lagi</button>
            </AForm>
          )}
          {pl.qcStatus === "lolos" && can("Admin Produksi", "Koordinator Vendor") && pl.packingStatus !== "terjadwal" && (
            <>
              <AForm poId={poId} tabKey={tabKey} aksi="packing" action={packingAction}>
                <input type="hidden" name="packingAction" value="packing" />
                <button type="submit" className={actBlue}>Mulai packing</button>
              </AForm>
              <AForm poId={poId} tabKey={tabKey} aksi="packing-selesai" action={packingAction}>
                <input type="hidden" name="packingAction" value="terjadwal" />
                <button type="submit" className={actGreen}>{detail.selectedStages.includes(9) ? "Packing selesai — naik Pengiriman" : "Packing selesai — PO Selesai"}</button>
              </AForm>
            </>
          )}
        </>
      )}

      {tabKey === "pengiriman" && can("Admin Produksi", "Koordinator Vendor") && (
        <>
          {!pl.deliveryNoteNo && (
            <AForm poId={poId} tabKey={tabKey} aksi="surat-jalan" action={packingAction}>
              <input type="hidden" name="packingAction" value="surat_jalan" />
              <button type="submit" className={actOrange}>Terbitkan surat jalan</button>
            </AForm>
          )}
          {pl.deliveryNoteNo && (
            <Link href={`/po/${encodeURIComponent(poId)}/surat-jalan`} className={actBlue}>
              Lihat / cetak surat jalan →
            </Link>
          )}
          {pl.packingStatus !== "terkirim" && pl.packingStatus !== "diterima" && (
            <APopup
              poId={poId}
              aksi="terkirim"
              action={packingAction}
              buttonLabel="Tandai terkirim"
              title="Tandai terkirim"
              submitLabel="Tandai terkirim"
              variant="blue"
              gridClassName="sm:grid-cols-1"
            >
              <input type="hidden" name="packingAction" value="terkirim" />
              <Field label="Tanggal kirim">
                <input name="shipDate" type="date" className={inputCls} />
              </Field>
              {!pl.deliveryNoteNo && (
                <p className="text-xs font-semibold text-rose-700">Gerbang: ditolak sebelum surat jalan ada.</p>
              )}
              {detail.selectedStages.includes(8) && pl.qcStatus !== "lolos" && (
                <p className="text-xs font-semibold text-rose-700">Gerbang: ditolak sebelum QC lolos.</p>
              )}
            </APopup>
          )}
          {pl.packingStatus === "terkirim" && (
            <APopup
              poId={poId}
              aksi="diterima"
              action={packingAction}
              buttonLabel="Catat bukti terima"
              title="Bukti terima pelanggan"
              submitLabel="Catat bukti terima"
              variant="blue"
            >
              <input type="hidden" name="packingAction" value="diterima" />
              <Field label="Diterima oleh">
                <input name="receiverName" defaultValue={detail.customer} className={inputCls} />
              </Field>
              <Field label="Tanggal terima">
                <input name="receivedAt" type="date" className={inputCls} />
              </Field>
            </APopup>
          )}
        </>
      )}
    </div>
  );
}
