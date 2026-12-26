"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Field, inputCls } from "@/components/ui";
import { MasterSearch } from "@/components/MasterSearch";
import { addInvoice } from "@/app/actions";
import { PROCESS_GROUPS, processGroupOf, processLabelWithGroup } from "@/lib/pipeline";
import {
  previewInvoiceImport,
  importInvoices,
  type InvoiceImportPreview,
  type InvoiceImportResult,
} from "@/app/actions-invoice";

/**
 * Tombol Invoice Vendor seperti PO (Amir 2026-12-24): Upload Data
 * oranye + Input Invoice Vendor biru pojok kanan atas, pop-up tengah
 * gaya ERP lewat portal. Invoice resmi di Kledo; app mencatat untuk
 * Register HPP dan Vendor History, nomor sama tidak dobel.
 */

const btnOrange =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)] hover:from-[#ea580c] hover:to-[#c2410c] sm:px-3.5 sm:text-sm";
const btnBlue =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(29,78,216,0.4)] hover:from-[#1e40af] hover:to-[#1e3a8a] sm:px-3.5 sm:text-sm";
const btnGhost =
  "shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:px-3.5 sm:text-sm";

function Popup({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="modal-backdrop fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-xl sm:max-h-[90vh] sm:max-w-3xl sm:rounded-xl sm:border sm:border-slate-300">
        <div className="flex shrink-0 items-start justify-between gap-2 bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-3 text-white">
          <div>
            <h3 className="text-sm font-bold">{title}</h3>
            {sub && <p className="text-xs text-white/85">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-md px-2 py-0.5 text-sm font-bold text-white/90 hover:bg-white/15">✕</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function InvoiceInputButtons({
  vendors,
  pos,
  processes,
}: {
  vendors: { id: number; name: string }[];
  pos: { id: string; kledoNo: string; product: string }[];
  processes: { name: string; kelompok: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"" | "input" | "upload">("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const submitting = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<InvoiceImportPreview | null>(null);
  const [result, setResult] = useState<InvoiceImportResult | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);

  function closeAll() {
    setOpen("");
    setErrorMsg("");
    setFileName("");
    setPreview(null);
    setResult(null);
  }

  async function onSubmitInput(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await addInvoice(new FormData(e.currentTarget));
      if (res.ok) {
        closeAll();
        router.refresh();
      } else setErrorMsg(res.error ?? "Belum tersimpan — periksa isian wajib lalu simpan lagi.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  async function onFileChosen() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setPreview(null);
    setResult(null);
    setUploadBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    setPreview(await previewInvoiceImport(fd));
    setUploadBusy(false);
  }

  async function onImport() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setUploadBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    const r = await importInvoices(fd);
    setResult(r);
    setUploadBusy(false);
    if (r.ok && r.masuk > 0) router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setOpen("upload")} className={btnOrange}>Upload Data</button>
      <button type="button" onClick={() => setOpen("input")} className={btnBlue}>+ Input Invoice Vendor</button>

      {open === "input" && (
        <Popup title="Input Invoice Vendor" sub="Input manual invoice vendor yang resmi tercatat di Kledo — dicatat/dicocokkan nomor + nilainya per PO/proses untuk Register HPP." onClose={closeAll}>
          <form onSubmit={onSubmitInput} className="flex min-h-0 flex-1 flex-col">
            <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2">
              <Field label="No. Invoice Vendor (Kledo) *">
                <input name="invoiceNo" required className={inputCls} placeholder="mis. INV/VND/2026/12/053" />
              </Field>
              <Field label="Vendor * — ketik untuk mencari">
                <MasterSearch name="vendorId" required options={vendors.map((v) => ({ id: String(v.id), label: v.name }))} placeholder="Ketik nama vendor…" />
              </Field>
              <Field label="PO / SO Terkait *">
                <MasterSearch name="poId" required options={pos.map((p) => ({ id: p.id, label: p.kledoNo || p.id, hint: p.product }))} placeholder="Ketik nomor SO/PO…" />
              </Field>
              <Field label="Proses *">
                <select name="processName" required className={inputCls} defaultValue="">
                  <option value="" disabled>Pilih proses…</option>
                  {PROCESS_GROUPS.map((g) => {
                    const items = processes.filter((x) => processGroupOf(x.name, x.kelompok) === g.key);
                    return items.length ? (
                      <optgroup key={g.key} label={g.label}>
                        {items.map((x) => <option key={x.name} value={x.name}>{processLabelWithGroup(x.name, x.kelompok)}</option>)}
                      </optgroup>
                    ) : null;
                  })}
                </select>
              </Field>
              <Field label="Nilai (Rp) *">
                <input name="amount" type="number" min={1} required className={inputCls} placeholder="mis. 350000" />
              </Field>
              <Field label="Tanggal">
                <input name="date" type="date" className={inputCls} />
              </Field>
              <Field label="Catatan">
                <input name="note" className={inputCls} />
              </Field>
              {errorMsg && <p className="text-xs font-semibold text-rose-700 sm:col-span-2">{errorMsg}</p>}
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white px-3 py-2.5">
              <button type="button" onClick={closeAll} disabled={saving} className={btnGhost}>Batal</button>
              <button type="submit" disabled={saving} className={`${btnOrange} disabled:opacity-60`}>
                {saving ? "Menyimpan…" : "Simpan Invoice"}
              </button>
            </div>
          </form>
        </Popup>
      )}

      {open === "upload" && (
        <Popup title="Upload Data — Invoice Vendor dari Kledo" sub="Upload file ekspor invoice vendor dari Kledo (Excel/CSV). Invoice yang nomornya sudah tercatat dicocokkan (tidak dobel), yang baru masuk sebagai catatan untuk menyusun Register HPP." onClose={closeAll}>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <a href="/invoice/templat?format=xlsx" className={btnBlue}>Unduh Templat Excel</a>
                <a href="/invoice/templat?format=csv" className={btnGhost}>Unduh Templat CSV</a>
              </div>
              <p className="text-xs text-slate-600">
                Templat / contoh kolom invoice vendor dari Kledo (kolom bertanda * wajib): No. Invoice Vendor *, Vendor *, PO / SO Terkait *, Proses *, Nilai *, Tanggal *.
              </p>
              <Field label="File ekspor Kledo (Excel/CSV)">
                <input ref={fileRef} type="file" accept=".xlsx,.csv" onChange={onFileChosen} className={inputCls} />
              </Field>
              {fileName && <p className="text-xs font-semibold text-slate-700">{fileName}</p>}
              {uploadBusy && <p className="text-xs text-slate-600">Memproses…</p>}
              {preview && !preview.ok && <p className="text-xs font-semibold text-rose-700">{preview.error}</p>}
              {preview?.ok && !result && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="font-bold text-slate-900">
                    Pratinjau: {preview.siap} siap masuk • {preview.sudahAda} sudah tercatat (dilewati) •{" "}
                    {preview.bermasalah} bermasalah
                    {preview.contohDilewati > 0 ? ` • ${preview.contohDilewati} baris contoh dilewati` : ""}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {preview.rows.map((r) => (
                      <li key={r.line}>
                        Baris {r.line}: <strong>{r.invoiceNo}</strong> — {r.vendor} • {r.poRef}
                        {r.process ? ` • ${processLabelWithGroup(r.process)}` : ""} • Rp{r.amount.toLocaleString("id-ID")}
                        {r.state !== "siap" && <span className="font-semibold text-rose-700"> — {r.problem}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {result && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                  {result.ok
                    ? `Selesai: ${result.masuk} invoice masuk, ${result.dilewati} dilewati (sudah tercatat), ${result.gagal} gagal${result.contohDilewati ? `, ${result.contohDilewati} baris contoh dilewati` : ""}.`
                    : result.error}
                  {result.gagalDetail.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 font-normal text-rose-800">
                      {result.gagalDetail.map((g) => <li key={g}>{g}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white px-3 py-2.5">
              <button type="button" onClick={closeAll} disabled={uploadBusy} className={btnGhost}>Tutup</button>
              {!result && (
                <button
                  type="button"
                  onClick={onImport}
                  disabled={uploadBusy || !preview?.ok || preview.siap === 0}
                  className={`${btnOrange} disabled:opacity-60`}
                >
                  {uploadBusy ? "Mengupload…" : "Upload & Cocokkan"}
                </button>
              )}
            </div>
          </div>
        </Popup>
      )}
    </div>
  );
}
