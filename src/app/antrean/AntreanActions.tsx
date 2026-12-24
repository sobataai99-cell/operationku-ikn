import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { PoDetail, StageView } from "@/lib/data";
import { Field, btnGhost, btnPrimary, inputCls } from "@/components/ui";
import { InputPopup } from "@/components/InputPopup";
import { isFullAccessRole } from "@/lib/rbac";
import { updateStage } from "@/app/actions";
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
import { isCetakProcess, isPondProcess } from "@/lib/pipeline";
import { assignPisauPond } from "@/app/actions-pisau";
import { pisauConditionLabel } from "@/lib/pisau-pond";

export type PisauOption = { id: number; sku: string; name: string; positionLabel: string; condition: string };

/**
 * Tombol aksi langsung di kartu Antrean Produksi (Amir 2026-12-24):
 * aksi server, gerbang, dan hak per tahap sama persis dengan panel
 * pipeline detail PO — bedanya hasil aksi kembali ke sub-menu antrean ini,
 * bukan pindah ke detail PO. Form berisian memakai pop-up tengah gaya
 * ERP; aksi satu-klik tombol biasa. Yang tidak berhak tidak tampil.
 */

type AntreanUser = { name: string; username: string; role: string } | null;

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
  variant?: "orange" | "ghost" | "small";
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

/**
 * Tombol status tahap vendor: dikirim → diterima → dikerjakan →
 * selesai. Label spesifik persis pratinjau (Diterima Vendor / Mulai
 * Dikerjakan / Selesai Cetak / Selesaikan Kepingan / Selesai Pond);
 * warna tombol standar live tetap (selesai oranye, lainnya ghost).
 */
function VendorStageButtons({
  detail,
  stage,
  tabKey,
  banyak = false,
}: {
  detail: PoDetail;
  stage: StageView;
  tabKey: string;
  /** Lebih dari satu tahap vendor berjalan: nama proses ikut disebut. */
  banyak?: boolean;
}) {
  const selesaiLabel =
    tabKey === "cetak" ? "Selesai Cetak" : tabKey === "pond" ? "Selesai Pond" : "Selesaikan Kepingan";
  const next: Record<string, { status: string; label: string }> = {
    dikirim: { status: "diterima", label: "Diterima Vendor" },
    diterima: { status: "dikerjakan", label: "Mulai Dikerjakan" },
    dikerjakan: { status: "selesai", label: selesaiLabel },
  };
  const n = next[stage.status];
  if (!n) return null;
  return (
    <form
      action={async (fd) => {
        "use server";
        const r = await updateStage(fd);
        const key = r.ok ? "pesan" : "galat";
        const text = r.ok
          ? `Tahap ${stage.process} PO ${detail.id} → ${n.status}.`
          : (r.error ?? "Gagal menyimpan tahap.");
        redirect(`/antrean/${tabKey}?${key}=${encodeURIComponent(text)}`);
      }}
      className="inline-flex"
    >
      <input type="hidden" name="stageId" value={stage.id} />
      <input type="hidden" name="poId" value={detail.id} />
      <input type="hidden" name="status" value={n.status} />
      <input type="hidden" name="dateOut" value={stage.dateOut} />
      <input type="hidden" name="qtyDone" value={stage.qtyDone} />
      <input type="hidden" name="qtyReject" value={stage.qtyReject} />
      <input type="hidden" name="note" value={stage.note} />
      <input type="hidden" name="vendorNote" value={stage.vendorNote} />
      <button type="submit" className={n.status === "selesai" ? btnPrimary : btnGhost} title={`${stage.process} — Vendor ${stage.vendor}`}>
        {banyak ? `${n.label} (${stage.process})` : n.label}
      </button>
    </form>
  );
}

export function AntreanActions({
  detail,
  tabKey,
  user,
  users,
  pisauOptions = [],
}: {
  detail: PoDetail;
  tabKey: string;
  user: AntreanUser;
  users: { name: string; username: string; role: string }[];
  pisauOptions?: PisauOption[];
}) {
  const pl = detail.pipeline;
  const role = user?.role ?? "";
  const isAdmin = isFullAccessRole(role);
  const can = (...roles: string[]) => isAdmin || roles.includes(role);
  const isQcOfficer = isAdmin || (!!user && user.username === pl.qcOfficerUsername);
  const poId = detail.id;

  const openStages = detail.stages.filter((s) =>
    ["dikirim", "diterima", "dikerjakan"].includes(s.status),
  );
  const cetakStages = openStages.filter((s) => isCetakProcess(s.process));
  const pondStages = openStages.filter((s) => isPondProcess(s.process));
  const finishingStages = openStages.filter((s) => !isCetakProcess(s.process) && !isPondProcess(s.process));

  return (
    <div className="flex flex-wrap items-center gap-2">
      {tabKey === "desain" && (
        <>
          {can("Desain") && !pl.designAccCustomerAt && (
            <AForm poId={poId} tabKey={tabKey} aksi="acc-pelanggan" action={accDesign}>
              <input type="hidden" name="kind" value="pelanggan" />
              <button type="submit" className={btnPrimary}>Catat ACC pelanggan</button>
            </AForm>
          )}
          {can("Desain") && !pl.designAccPrintAt && (
            <AForm poId={poId} tabKey={tabKey} aksi="acc-percetakan" action={accDesign}>
              <input type="hidden" name="kind" value="percetakan" />
              <button type="submit" className={btnPrimary}>Catat ACC percetakan</button>
            </AForm>
          )}
          {can("Admin SPK & Tagih") && !pl.spkNo && (
            <AForm poId={poId} tabKey={tabKey} aksi="terbitkan-spk" action={issueSpk}>
              <button type="submit" className={btnPrimary}>Terbitkan SPK (nomor otomatis)</button>
              {(!pl.designAccCustomerAt || !pl.designAccPrintAt) && (
                <span className="text-xs font-semibold text-rose-700">
                  Gerbang: SPK ditolak server sebelum ACC pelanggan + percetakan lengkap.
                </span>
              )}
            </AForm>
          )}
        </>
      )}

      {tabKey === "menunggu-bahan" && (
        <span className="inline-flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {detail.bomItems.length === 0 ? (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 font-bold text-orange-800">BOM belum diisi</span>
          ) : detail.bomShortages.length > 0 ? (
            <span className="rounded-full bg-blue-100 px-2 py-0.5 font-bold text-blue-800">
              Sudah ACC — bahan menyusul kurang{" "}
              {detail.bomShortages.map((x) => `${x.material} ${x.qty.toLocaleString("id-ID")} ${x.unit}`).join(", ")}
              {detail.purchasingStatus === "dipesan" ? " • dipesan" : " • belum dipesan"}
            </span>
          ) : detail.purchasingStatus === "dipesan" ? (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 font-bold text-orange-800">
              Dipesan — menunggu bahan datang
            </span>
          ) : (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-800">Stok belum cukup</span>
          )}
          <span>Pesan bahan dan ACC naik ke Desain paralel di menu BOM dan Stock (Purchasing).</span>
          <Link href="/bahan" className={btnPrimary}>Buka BOM dan Stock →</Link>
        </span>
      )}

      {(tabKey === "cetak" || tabKey === "finishing" || tabKey === "pond") && (
        <>
          {can("Koordinator Vendor") &&
            (tabKey === "cetak" ? cetakStages : tabKey === "pond" ? pondStages : finishingStages).map((s, _i, arr) => (
              <VendorStageButtons key={s.id} detail={detail} stage={s} tabKey={tabKey} banyak={arr.length > 1} />
            ))}
          {tabKey === "pond" &&
            can("Koordinator Vendor") &&
            pondStages.map((s) => (
              <span key={`pisau-${s.id}`} className="inline-flex flex-wrap items-center gap-2">
                {s.pisauSku ? (
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                    Pisau {s.pisauSku} • posisi Di Vendor {s.vendor}
                  </span>
                ) : (
                  <span className="text-xs text-slate-500">Pisau pond belum dipilih (tidak wajib).</span>
                )}
                <InputPopup
                  buttonLabel={s.pisauSku ? "Ganti pisau" : "Pilih pisau pond"}
                  title={`Pisau pond untuk ${detail.kledoNo && detail.kledoNo !== detail.id ? detail.kledoNo : detail.id}`}
                  sub={`Pisau milik IKN yang dipakai di Vendor ${s.vendor} — posisinya berubah otomatis ke vendor itu dan riwayatnya tercatat. Kosongkan untuk melepas.`}
                  submitLabel="Simpan pisau"
                  action={assignPisauPond}
                  variant="small"
                  gridClassName="sm:grid-cols-1"
                >
                  <input type="hidden" name="stageId" value={s.id} />
                  <Field label="Pisau pond (SKU)">
                    <select name="pisauId" defaultValue={s.pisauPondId ?? ""} className={inputCls}>
                      <option value="">— tanpa pisau tercatat —</option>
                      {pisauOptions.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.sku} — {x.name} • {x.positionLabel} • {pisauConditionLabel(x.condition)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {pisauOptions.length === 0 && (
                    <p className="text-xs text-slate-600">
                      Belum ada pisau terdaftar — daftarkan dulu di Data Master › Pisau Pond.
                    </p>
                  )}
                </InputPopup>
              </span>
            ))}
          {can("Koordinator Vendor") &&
            (tabKey === "cetak" ? cetakStages : tabKey === "pond" ? pondStages : finishingStages).length === 0 && (
              <span className="text-xs text-slate-500">
                Belum ada tahap vendor {tabKey} yang berjalan —{" "}
                <Link href={`/po/${encodeURIComponent(poId)}`} className="font-semibold text-blue-800 underline">
                  tambah tahap di detail PO
                </Link>
                .
              </span>
            )}
          {pl.qcStatus === "perbaikan" && can("Koordinator Vendor") && (
            <AForm poId={poId} tabKey={tabKey} aksi="perbaikan-selesai" action={reworkDone}>
              <button type="submit" className={btnPrimary}>Perbaikan selesai — masuk QC lagi</button>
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
              variant="ghost"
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
            >
              <Field label="Barang balik ke *">
                <select name="qcRejectTarget" className={inputCls} defaultValue={detail.selectedStages.includes(5) ? "finishing" : "qc"}>
                  {detail.selectedStages.includes(4) && <option value="cetak">Cetak (perbaikan)</option>}
                  {detail.selectedStages.includes(5) && <option value="finishing">Finishing (perbaikan)</option>}
                  {detail.selectedStages.includes(6) && <option value="pond">Pond (perbaikan)</option>}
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
              <button type="submit" className={btnPrimary}>Perbaikan selesai — masuk QC lagi</button>
            </AForm>
          )}
          {pl.qcStatus === "lolos" && can("Admin Produksi", "Koordinator Vendor") && pl.packingStatus !== "terjadwal" && (
            <>
              <AForm poId={poId} tabKey={tabKey} aksi="packing" action={packingAction}>
                <input type="hidden" name="packingAction" value="packing" />
                <button type="submit" className={btnGhost}>Mulai packing</button>
              </AForm>
              <AForm poId={poId} tabKey={tabKey} aksi="packing-selesai" action={packingAction}>
                <input type="hidden" name="packingAction" value="terjadwal" />
                <button type="submit" className={btnPrimary}>{detail.selectedStages.includes(8) ? "Packing selesai — naik Pengiriman" : "Packing selesai — PO Selesai"}</button>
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
              <button type="submit" className={btnPrimary}>Terbitkan surat jalan</button>
            </AForm>
          )}
          {pl.deliveryNoteNo && (
            <Link href={`/po/${encodeURIComponent(poId)}/surat-jalan`} className={btnGhost}>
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
              gridClassName="sm:grid-cols-1"
            >
              <input type="hidden" name="packingAction" value="terkirim" />
              <Field label="Tanggal kirim">
                <input name="shipDate" type="date" className={inputCls} />
              </Field>
              {!pl.deliveryNoteNo && (
                <p className="text-xs font-semibold text-rose-700">Gerbang: ditolak sebelum surat jalan ada.</p>
              )}
              {detail.selectedStages.includes(7) && pl.qcStatus !== "lolos" && (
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
