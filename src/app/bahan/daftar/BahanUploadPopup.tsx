"use client";

import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Field, inputCls } from "@/components/ui";
import {
  previewBahanImport,
  importBahan,
  type BahanImportPreview,
  type BahanImportResult,
} from "@/app/actions-bahan-upload";

/**
 * Tombol Upload Data stok bahan dari Kledo (Amir 2026-12-25): bentuk
 * sama Pesanan (PO)/Invoice Vendor — tombol oranye kanan atas,
 * pop-up tengah gaya ERP lewat portal, templat Excel/CSV + pratinjau.
 * Upload = potret saldo posisi, dinyatakan jelas di pop-up.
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

export function BahanUploadButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<BahanImportPreview | null>(null);
  const [result, setResult] = useState<BahanImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  function closeAll() {
    setOpen(false);
    setFileName("");
    setPreview(null);
    setResult(null);
  }

  async function onFileChosen() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setPreview(null);
    setResult(null);
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    setPreview(await previewBahanImport(fd));
    setBusy(false);
  }

  async function onImport() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    const r = await importBahan(fd);
    setResult(r);
    setBusy(false);
    if (r.ok && r.masuk > 0) router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnOrange}>Upload Data</button>
      {open && (
        <Popup
          title="Upload Data — Stok Bahan dari Kledo"
          sub="Upload file ekspor stok bahan dari Kledo (Excel/CSV) supaya saldo posisi tersinkron. Upload ini POTRET SALDO POSISI: qty posisi yang disebut di file diganti sesuai file, bukan ditambah; posisi yang tidak disebut tidak diubah."
          onClose={closeAll}
        >
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <a href="/bahan/daftar/templat?format=xlsx" className={btnBlue}>Unduh Templat Excel</a>
                <a href="/bahan/daftar/templat?format=csv" className={btnGhost}>Unduh Templat CSV</a>
              </div>
              <p className="text-xs text-slate-600">
                Templat / contoh kolom stok bahan dari Kledo (kolom bertanda * wajib): Nama Bahan *, SKU, Qty *,
                Harga Satuan, Supplier, Kirim ke Mana * (Gudang atau nama vendor), Tanggal. Nama Bahan harus dari
                master Bahan yang terdaftar — bahan belum terdaftar tidak dibuatkan otomatis, daftarkan dulu di{" "}
                <a href="/master/bahan" className="font-bold text-blue-800 underline">Data Master › Bahan</a>.
                Satuan mengikuti master bahan.
              </p>
              <Field label="File ekspor Kledo (Excel/CSV)">
                <input ref={fileRef} type="file" accept=".xlsx,.csv" onChange={onFileChosen} className={inputCls} />
              </Field>
              {fileName && <p className="text-xs font-semibold text-slate-700">{fileName}</p>}
              {busy && <p className="text-xs text-slate-600">Memproses…</p>}
              {preview && !preview.ok && <p className="text-xs font-semibold text-rose-700">{preview.error}</p>}
              {preview?.ok && !result && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="font-bold text-slate-900">
                    Pratinjau: {preview.siap} posisi siap tersinkron • {preview.bermasalah} bermasalah
                    {preview.contohDilewati > 0 ? ` • ${preview.contohDilewati} baris contoh dilewati` : ""}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {preview.rows.map((r) => (
                      <li key={r.line}>
                        Baris {r.line}: <strong>{r.bahan}</strong>
                        {r.sku ? ` (${r.sku})` : ""} • {r.posisiLabel} • qty {r.qty.toLocaleString("id-ID")}
                        {r.hargaSatuan !== null ? ` • harga satuan Rp${r.hargaSatuan.toLocaleString("id-ID")}` : ""}
                        {r.supplier ? ` • Supplier ${r.supplier}` : ""}
                        {r.tanggal ? ` • ${r.tanggal}` : ""}
                        {r.state === "bermasalah" && <span className="font-semibold text-rose-700"> — {r.problem}</span>}
                        {r.perluDaftarMaster && (
                          <>
                            {" "}
                            <a href="/master/bahan" className="font-bold text-blue-800 underline">
                              Buka Data Master › Bahan
                            </a>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {result && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                  {result.ok
                    ? `Selesai: ${result.masuk} posisi stok tersinkron, ${result.gagal} gagal${result.contohDilewati ? `, ${result.contohDilewati} baris contoh dilewati` : ""}.`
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
              <button type="button" onClick={closeAll} disabled={busy} className={btnGhost}>Tutup</button>
              {!result && (
                <button
                  type="button"
                  onClick={onImport}
                  disabled={busy || !preview?.ok || preview.siap === 0}
                  className={`${btnOrange} disabled:opacity-60`}
                >
                  {busy ? "Mengupload…" : "Upload & Sinkronkan"}
                </button>
              )}
            </div>
          </div>
        </Popup>
      )}
    </>
  );
}
