import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { PoDetail } from "@/lib/data";
import { Card, CardBody, CardHeader, Field, btnGhost, btnPrimary, inputCls } from "@/components/ui";
import { PipelineMarker } from "@/components/PipelineMarker";
import { InputPopup } from "@/components/InputPopup";
import {
  INVOICE_STATUS_LABEL,
  MATERIAL_STATUS_LABEL,
  PACKING_STATUS_LABEL,
  QC_STATUS_LABEL,
  stageLabel,
} from "@/lib/pipeline";
import { formatDate, formatDateTimeWib, formatStamp } from "@/lib/format";
import { isFullAccessRole } from "@/lib/rbac";
import {
  accDesign,
  assignQc,
  invoiceAction,
  issueSpk,
  packingAction,
  qcRejectDecision,
  reworkDone,
  setMaterialStatus,
  submitQc,
  validateHpp,
  type PipelineResult,
} from "@/app/actions-pipeline";

/**
 * Panel pipeline 9 tahap di detail PO: penanda tahap, kartu aksi per
 * tahap (hanya tampil untuk yang berhak; yang lain melihat statusnya),
 * gerbang ditegakkan di server (actions-pipeline.ts).
 */

type PanelUser = { name: string; username: string; role: string } | null;

function PForm({
  poId,
  aksi,
  action,
  children,
  className = "flex flex-wrap items-end gap-2",
}: {
  poId: string;
  aksi: string;
  action: (fd: FormData) => Promise<PipelineResult>;
  children: ReactNode;
  className?: string;
}) {
  return (
    <form
      action={async (fd) => {
        "use server";
        const r = await action(fd);
        const key = r.ok ? "pesan" : "galat";
        const text = r.ok ? (r.message ?? "Tersimpan.") : (r.error ?? "Gagal menyimpan.");
        redirect(`/po/${encodeURIComponent(poId)}?${key}=${encodeURIComponent(text)}`);
      }}
      className={className}
    >
      <input type="hidden" name="poId" value={poId} />
      <input type="hidden" name="aksi" value={aksi} />
      {children}
    </form>
  );
}

/**
 * Aksi pipeline yang ada isiannya: tombol aksi membuka pop-up gaya ERP
 * (Amir 2026-12-23), bukan form inline. Hidden poId/aksi ikut terkirim
 * dari dalam pop-up; gagal tetap terbuka dengan pesan server, berhasil
 * menutup + refresh. Aksi satu-klik tanpa isian tetap PForm biasa.
 */
function PPopup({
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

function StageSection({
  n,
  title,
  active,
  done,
  children,
}: {
  n: number;
  title: string;
  active: boolean;
  done: boolean;
  children: ReactNode;
}) {
  return (
    <details
      open={active}
      className={`rounded-xl border p-3 ${active ? "border-orange-300 bg-orange-50/60 ring-1 ring-orange-200" : "border-slate-200 bg-slate-50"}`}
    >
      <summary className="cursor-pointer text-sm font-bold text-slate-900">
        <span
          className={`mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${
            done ? "bg-emerald-600" : active ? "bg-gradient-to-r from-[#f97316] to-[#ea580c]" : "bg-slate-400"
          }`}
        >
          {done ? "✓" : n}
        </span>
        {title}
        {active && <span className="ml-2 rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white">Tahap aktif</span>}
      </summary>
      <div className="mt-3 space-y-3 text-sm text-slate-700">{children}</div>
    </details>
  );
}

const NoAccess = ({ who }: { who: string }) => (
  <p className="text-xs text-slate-500">Di tangan {who} — kamu bisa melihat statusnya, mengubahnya hak mereka.</p>
);

export function PipelinePanel({
  detail,
  user,
  users,
}: {
  detail: PoDetail;
  user: PanelUser;
  users: { name: string; username: string; role: string }[];
}) {
  const pl = detail.pipeline;
  const stage = detail.pipelineStage;
  const role = user?.role ?? "";
  const isAdmin = isFullAccessRole(role);
  const can = (...roles: string[]) => isAdmin || roles.includes(role);
  const isQcOfficer = isAdmin || (!!user && user.username === pl.qcOfficerUsername);
  // Waktu kejadian tampil tanggal + jam WIB (Amir 2026-12-24). Nilai lama
  // yang hanya tanggal dilengkapi jam dari riwayat kejadian yang cocok.
  const evAt = (match: (event: string) => boolean): string | undefined =>
    [...detail.events].reverse().find((e) => match(e.event))?.createdAt;
  const stamp = (value: string, match: (event: string) => boolean): string =>
    formatStamp(value, evAt(match));

  return (
    <Card className="mb-4">
      <CardHeader
        title="Tahapan PO — sampai mana PO ini"
        sub={`Tahapan terakhir: ${stageLabel(stage)} • PIC ${detail.pipelineHolder}${pl.spkNo ? ` • ${pl.spkNo}` : ""}`}
      />
      <CardBody>
        <PipelineMarker stage={stage} holder={detail.pipelineHolder} detailed variant="pantau" />
        <div className="mt-4 space-y-2">
          <StageSection n={1} title="PO tercatat — Okta (Purchasing)" active={stage === 1} done={stage > 1}>
            <p>
              PO {detail.id} tercatat {formatDate(detail.poDate)} • {detail.customer} • {detail.qty.toLocaleString("id-ID")} {detail.unit}.
              Penawaran di luar aplikasi.
            </p>
          </StageSection>

          <StageSection n={2} title="Desain & SPK — Dhani (ACC), Nella (SPK)" active={stage === 2} done={!!pl.spkNo}>
            <ul className="space-y-1">
              <li>ACC pelanggan: {pl.designAccCustomerAt ? <strong>{stamp(pl.designAccCustomerAt, (e) => e === "Desain di-ACC pelanggan")} oleh {pl.designAccCustomerBy}</strong> : "belum tercatat"}</li>
              <li>ACC percetakan: {pl.designAccPrintAt ? <strong>{stamp(pl.designAccPrintAt, (e) => e === "Desain di-ACC percetakan")} oleh {pl.designAccPrintBy}</strong> : "belum tercatat"}</li>
              <li>SPK: {pl.spkNo ? <><strong>{pl.spkNo}</strong>{` — terbit ${stamp(pl.spkIssuedAt, (e) => e.startsWith("SPK terbit"))} oleh ${pl.spkIssuedBy}`}</> : "belum terbit (nomor otomatis sesudah kedua ACC)"}</li>
            </ul>
            {can("Desain") ? (
              <div className="flex flex-wrap gap-2">
                {!pl.designAccCustomerAt && (
                  <PForm poId={detail.id} aksi="acc-pelanggan" action={accDesign}>
                    <input type="hidden" name="kind" value="pelanggan" />
                    <button type="submit" className={btnPrimary}>Catat ACC pelanggan</button>
                  </PForm>
                )}
                {!pl.designAccPrintAt && (
                  <PForm poId={detail.id} aksi="acc-percetakan" action={accDesign}>
                    <input type="hidden" name="kind" value="percetakan" />
                    <button type="submit" className={btnPrimary}>Catat ACC percetakan</button>
                  </PForm>
                )}
              </div>
            ) : (
              <NoAccess who="Dhani (Desain)" />
            )}
            {can("Admin SPK & Tagih") && !pl.spkNo && (
              <PForm poId={detail.id} aksi="terbitkan-spk" action={issueSpk}>
                <button type="submit" className={btnPrimary}>Terbitkan SPK (nomor otomatis)</button>
                {(!pl.designAccCustomerAt || !pl.designAccPrintAt) && (
                  <span className="text-xs font-semibold text-rose-700">Gerbang: SPK ditolak server sebelum ACC pelanggan + percetakan lengkap.</span>
                )}
              </PForm>
            )}
            {!can("Admin SPK & Tagih") && !pl.spkNo && <NoAccess who="Nella (SPK)" />}
          </StageSection>

          <StageSection n={3} title="Kesiapan bahan — Okta (Purchasing)" active={stage === 3} done={pl.materialStatus === "siap" || pl.materialStatus === "dititipkan"}>
            <p>
              Status: <strong>{MATERIAL_STATUS_LABEL[pl.materialStatus] ?? pl.materialStatus}</strong>
              {pl.materialNote ? ` — ${pl.materialNote}` : ""}
              {(() => {
                const at = evAt((e) => e.startsWith("Kesiapan bahan:"));
                return at ? ` • terakhir diubah ${formatDateTimeWib(at)}` : "";
              })()}
            </p>
            {can("Purchasing") ? (
              <PPopup poId={detail.id} aksi="status-bahan" action={setMaterialStatus} buttonLabel="Ubah status bahan" title="Status kesiapan bahan" submitLabel="Simpan status bahan">
                <Field label="Status bahan">
                  <select name="materialStatus" defaultValue={pl.materialStatus} className={inputCls}>
                    {Object.entries(MATERIAL_STATUS_LABEL).map(([v, label]) => (
                      <option key={v} value={v}>{label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Catatan">
                  <input name="materialNote" defaultValue={pl.materialNote} className={inputCls} placeholder="Mis. Duplek 350gr di Dasa AOP" />
                </Field>
              </PPopup>
            ) : (
              <NoAccess who="Okta (Purchasing)" />
            )}
          </StageSection>

          <StageSection n={4} title="Cetak — Basith/Humam + vendor" active={stage === 4} done={stage > 4}>
            <p>
              {pl.spkNo ? `SPK ${pl.spkNo} didistribusikan Basith/Humam ke vendor. ` : "Menunggu SPK. "}
              Tahap cetak/finishing vendor diatur di garis riwayat vendor di bawah — cetak ditolak server sebelum SPK terbit dan bahan siap.
            </p>
          </StageSection>

          <StageSection n={5} title="Finishing — tahapan ditentukan Basith/Humam" active={stage === 5} done={stage > 5}>
            <p>
              {detail.doneCount}/{detail.stageCount} tahap vendor selesai
              {detail.currentVendor ? ` • sekarang di ${detail.currentStage} (${detail.currentVendor})` : ""}.
              Humam juga mengelola vendor internal (PON/rakit/pengrajin).
            </p>
          </StageSection>

          <StageSection n={6} title={`QC — petugas ditunjuk: ${pl.qcOfficerName}`} active={stage === 6} done={pl.qcStatus === "lolos"}>
            <p>
              Status: <strong>{QC_STATUS_LABEL[pl.qcStatus] ?? pl.qcStatus}</strong>
              {pl.qcAt ? ` • ${stamp(pl.qcAt, (e) => e.startsWith("QC lolos") || e.startsWith("QC reject"))} oleh ${pl.qcBy} • lolos ${pl.qcPassQty.toLocaleString("id-ID")} • reject ${pl.qcRejectQty.toLocaleString("id-ID")}` : ""}
              {pl.qcReason ? ` • alasan: ${pl.qcReason}` : ""}
            </p>
            {pl.qcRejectDecision && (
              <p>Keputusan Basith: <strong>{pl.qcRejectDecision}</strong> (balik ke {pl.qcRejectTarget === "qc" ? "QC ulang" : pl.qcRejectTarget})</p>
            )}
            {can("Koordinator Vendor") && (
              <div>
              <PPopup poId={detail.id} aksi="tunjuk-qc" action={assignQc} buttonLabel="Tunjuk petugas QC" title="Tunjuk petugas QC" submitLabel="Simpan petugas QC" variant="ghost" gridClassName="sm:grid-cols-1">
                <Field label="Petugas QC ditunjuk">
                  <select name="qcOfficerUsername" defaultValue={pl.qcOfficerUsername} className={inputCls}>
                    {users.map((u) => (
                      <option key={u.username} value={u.username}>{u.name} ({u.role})</option>
                    ))}
                  </select>
                </Field>
              </PPopup>
              </div>
            )}
            {isQcOfficer && pl.qcStatus !== "lolos" && pl.qcStatus !== "reject" && pl.qcStatus !== "perbaikan" && (
              <div>
              <PPopup poId={detail.id} aksi="hasil-qc" action={submitQc} buttonLabel="Input hasil QC" title="Hasil QC" submitLabel="Simpan hasil QC">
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
              </PPopup>
              </div>
            )}
            {!isQcOfficer && pl.qcStatus !== "lolos" && <NoAccess who={`${pl.qcOfficerName} (petugas QC ditunjuk)`} />}
            {pl.qcStatus === "reject" &&
              (can("Koordinator Vendor") ? (
                <PPopup poId={detail.id} aksi="keputusan-reject" action={qcRejectDecision} buttonLabel="Input keputusan reject" title="Keputusan reject — Basith" submitLabel="Simpan keputusan reject">
                  <Field label="Barang balik ke *">
                    <select name="qcRejectTarget" className={inputCls} defaultValue="finishing">
                      <option value="cetak">Cetak (perbaikan)</option>
                      <option value="finishing">Finishing (perbaikan)</option>
                      <option value="qc">QC ulang langsung</option>
                    </select>
                  </Field>
                  <Field label="Keputusan Basith *">
                    <input name="qcRejectDecision" required className={inputCls} placeholder="Mis. sortir + lem ulang" />
                  </Field>
                </PPopup>
              ) : (
                <NoAccess who="Basith (keputusan reject)" />
              ))}
            {pl.qcStatus === "perbaikan" &&
              (can("Koordinator Vendor") ? (
                <PForm poId={detail.id} aksi="perbaikan-selesai" action={reworkDone}>
                  <button type="submit" className={btnPrimary}>Perbaikan selesai — masuk QC lagi</button>
                </PForm>
              ) : (
                <NoAccess who="Basith/Humam (perbaikan)" />
              ))}
          </StageSection>

          <StageSection n={7} title="Packing & kirim — Fatma/Humam, surat jalan dari aplikasi" active={stage === 7} done={pl.packingStatus === "diterima"}>
            <p>
              Status: <strong>{PACKING_STATUS_LABEL[pl.packingStatus] ?? pl.packingStatus}</strong>
              {pl.deliveryNoteNo ? ` • surat jalan ${pl.deliveryNoteNo} (${stamp(pl.deliveryNoteAt, (e) => e.startsWith("Surat jalan terbit"))})` : " • surat jalan belum terbit"}
              {detail.shipDate ? ` • terkirim ${stamp(detail.shipDate, (e) => e.startsWith("Terkirim ke pelanggan"))}` : ""}
              {pl.receivedAt ? ` • diterima ${stamp(pl.receivedAt, (e) => e.startsWith("Diterima pelanggan"))} oleh ${pl.receiverName}` : ""}
            </p>
            {pl.deliveryNoteNo && (
              <Link href={`/po/${encodeURIComponent(detail.id)}/surat-jalan`} className={btnGhost}>
                Lihat / cetak surat jalan →
              </Link>
            )}
            {can("Admin Produksi", "Koordinator Vendor") ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <PForm poId={detail.id} aksi="packing" action={packingAction}>
                    <input type="hidden" name="packingAction" value="packing" />
                    <button type="submit" className={btnGhost}>Mulai packing</button>
                  </PForm>
                  <PForm poId={detail.id} aksi="terjadwal" action={packingAction}>
                    <input type="hidden" name="packingAction" value="terjadwal" />
                    <button type="submit" className={btnGhost}>Terjadwal kirim</button>
                  </PForm>
                  {!pl.deliveryNoteNo && (
                    <PForm poId={detail.id} aksi="surat-jalan" action={packingAction}>
                      <input type="hidden" name="packingAction" value="surat_jalan" />
                      <button type="submit" className={btnPrimary}>Terbitkan surat jalan</button>
                    </PForm>
                  )}
                </div>
                {pl.packingStatus !== "terkirim" && pl.packingStatus !== "diterima" && (
                  <PPopup poId={detail.id} aksi="terkirim" action={packingAction} buttonLabel="Tandai terkirim" title="Tandai terkirim" submitLabel="Tandai terkirim" gridClassName="sm:grid-cols-1">
                    <input type="hidden" name="packingAction" value="terkirim" />
                    <Field label="Tanggal kirim">
                      <input name="shipDate" type="date" className={inputCls} />
                    </Field>
                    {!pl.deliveryNoteNo && <p className="text-xs font-semibold text-rose-700">Gerbang: ditolak sebelum surat jalan ada.</p>}
                    {pl.qcStatus !== "lolos" && <p className="text-xs font-semibold text-rose-700">Gerbang: ditolak sebelum QC lolos.</p>}
                  </PPopup>
                )}
                {pl.packingStatus === "terkirim" && (
                  <PPopup poId={detail.id} aksi="diterima" action={packingAction} buttonLabel="Catat bukti terima" title="Bukti terima pelanggan" submitLabel="Catat bukti terima">
                    <input type="hidden" name="packingAction" value="diterima" />
                    <Field label="Diterima oleh">
                      <input name="receiverName" defaultValue={detail.customer} className={inputCls} />
                    </Field>
                    <Field label="Tanggal terima">
                      <input name="receivedAt" type="date" className={inputCls} />
                    </Field>
                  </PPopup>
                )}
              </div>
            ) : (
              <NoAccess who="Fatma/Humam (packing & kirim)" />
            )}
          </StageSection>

          <StageSection n={8} title="Validasi HPP & tagihan vendor — Finance" active={stage === 8} done={!!pl.hppValidatedAt}>
            <p>
              {pl.hppValidatedAt
                ? `Tervalidasi ${stamp(pl.hppValidatedAt, (e) => e.startsWith("Register HPP"))} oleh ${pl.hppValidatedBy} — siap tagih.`
                : "Register HPP di bawah menunggu validasi Finance sesudah bukti terima."}
            </p>
            {can("Finance") && !pl.hppValidatedAt && (
              <PForm poId={detail.id} aksi="validasi-hpp" action={validateHpp}>
                <button type="submit" className={btnPrimary}>Validasi HPP & tagihan vendor</button>
              </PForm>
            )}
            {!can("Finance") && !pl.hppValidatedAt && <NoAccess who="Finance" />}
          </StageSection>

          <StageSection n={9} title="Faktur, tagih & bayar — pantau Kledo (Nella + Finance)" active={stage === 9} done={pl.invoiceStatus === "lunas"}>
            <p>
              Status pantau: <strong>{INVOICE_STATUS_LABEL[pl.invoiceStatus] ?? pl.invoiceStatus}</strong>
              {pl.customerInvoiceNo ? ` • faktur Kledo ${pl.customerInvoiceNo} (${stamp(pl.invoiceIssuedAt, (e) => e.startsWith("Faktur terbit"))})` : ""}
              {pl.paidAt ? ` • lunas ${stamp(pl.paidAt, (e) => e.startsWith("Lunas"))}` : ""}
              . Faktur & piutang resmi tetap di Kledo.
            </p>
            {pl.complaint && (
              <div className="rounded-lg bg-rose-50 p-2 text-xs whitespace-pre-line text-rose-900">
                <strong>Keluhan pelanggan:</strong>
                {"\n"}
                {pl.complaint}
              </div>
            )}
            {can("Admin SPK & Tagih", "Finance") ? (
              <div className="space-y-2">
                {pl.invoiceStatus !== "terbit" && pl.invoiceStatus !== "sebagian" && pl.invoiceStatus !== "lunas" && (
                  <PPopup poId={detail.id} aksi="faktur-terbit" action={invoiceAction} buttonLabel="Catat faktur terbit" title="Faktur Kledo terbit" sub="Faktur & piutang resmi tetap di Kledo — di sini hanya pantau." submitLabel="Catat faktur terbit" gridClassName="sm:grid-cols-1">
                    <input type="hidden" name="invoiceAction" value="terbit" />
                    <Field label="Nomor faktur Kledo *">
                      <input name="customerInvoiceNo" required className={inputCls} placeholder="INV/2026/..." />
                    </Field>
                    {!pl.hppValidatedAt && <p className="text-xs font-semibold text-rose-700">Gerbang: ditolak sebelum HPP divalidasi Finance.</p>}
                  </PPopup>
                )}
                {(pl.invoiceStatus === "terbit" || pl.invoiceStatus === "sebagian") && (
                  <div className="flex flex-wrap gap-2">
                    {pl.invoiceStatus === "terbit" && (
                      <PForm poId={detail.id} aksi="terbayar-sebagian" action={invoiceAction}>
                        <input type="hidden" name="invoiceAction" value="sebagian" />
                        <button type="submit" className={btnGhost}>Terbayar sebagian</button>
                      </PForm>
                    )}
                    <PForm poId={detail.id} aksi="lunas" action={invoiceAction}>
                      <input type="hidden" name="invoiceAction" value="lunas" />
                      <button type="submit" className={btnPrimary}>Lunas — tutup PO</button>
                    </PForm>
                  </div>
                )}
              </div>
            ) : (
              <NoAccess who="Nella/Finance (faktur & tagih)" />
            )}
            {can("Admin SPK & Tagih", "Finance", "Admin Produksi") && (
              <PPopup poId={detail.id} aksi="keluhan" action={invoiceAction} buttonLabel="Catat keluhan pelanggan" title="Keluhan pelanggan" submitLabel="Simpan keluhan" variant="ghost" gridClassName="sm:grid-cols-1">
                <input type="hidden" name="invoiceAction" value="keluhan" />
                <Field label="Catat keluhan pelanggan">
                  <input name="complaint" className={inputCls} placeholder="Mis. 20 box penyok di perjalanan" />
                </Field>
              </PPopup>
            )}
          </StageSection>
        </div>
      </CardBody>
    </Card>
  );
}
