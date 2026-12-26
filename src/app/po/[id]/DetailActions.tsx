"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sudahSampaiPerlengkapan } from "@/app/actions-distribusi";
import { inputCls } from "@/components/ui";
import { formatUkuranFile } from "@/lib/format";

/**
 * Aksi kecil detail PO ramping yang butuh klien: tombol "Sudah sampai"
 * perlengkapan (langsung, tanpa pop-up) dan isian file Gambar Kerja
 * dengan pratinjau sebelum diunggah (JPG/PNG/PDF, maks 10 MB).
 */

export function SudahSampaiButton({
  poId,
  stageId,
  equipmentId,
  sku,
}: {
  poId: string;
  stageId: number;
  equipmentId: number;
  sku: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function onClick() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("poId", poId);
      fd.set("stageId", String(stageId));
      fd.set("stageEquipmentId", String(equipmentId));
      fd.set("equipmentId", String(equipmentId));
      fd.set("pisauPondId", String(equipmentId));
      fd.set("sku", sku);
      const res = await sudahSampaiPerlengkapan(fd);
      if (res && res.ok === false) setError(res.error ?? "Belum tercatat — coba lagi.");
      else router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Belum tercatat — coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="rounded-lg bg-gradient-to-r from-[#16a34a] to-[#15803d] px-2.5 py-1 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(22,163,74,0.35)] hover:from-[#15803d] hover:to-[#166534] disabled:opacity-60"
      >
        {busy ? "Mencatat..." : "Sudah sampai"}
      </button>
      {error && <span className="text-xs font-semibold text-rose-700">{error}</span>}
    </span>
  );
}

export const GAMBAR_MAX_BYTES = 10 * 1024 * 1024;
export const GAMBAR_ACCEPT = ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf";

export function validasiGambarKerja(file: File): string {
  const okType =
    ["image/jpeg", "image/png", "application/pdf"].includes(file.type) ||
    /\.(jpe?g|png|pdf)$/i.test(file.name);
  if (!okType) return "Gambar kerja harus JPG, PNG, atau PDF.";
  if (file.size > GAMBAR_MAX_BYTES) return "Gambar kerja maksimal 10 MB.";
  if (file.size === 0) return "File gambar kerja kosong.";
  return "";
}

/** Isian file gambar kerja + pratinjau (gambar tampil, PDF disebut namanya). */
export function GambarKerjaField({
  name = "file",
  required = false,
}: {
  name?: string;
  required?: boolean;
}) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [fileIsPdf, setFileIsPdf] = useState(false);
  const [error, setError] = useState("");
  const urlRef = useRef("");
  function onPick(file: File | undefined) {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = "";
    setPreviewUrl("");
    setError("");
    if (!file) {
      setFileName("");
      setFileSize(0);
      setFileIsPdf(false);
      return;
    }
    setFileName(file.name);
    setFileSize(file.size);
    setFileIsPdf(file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    const err = validasiGambarKerja(file);
    if (err) {
      setError(err);
      return;
    }
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file);
      urlRef.current = url;
      setPreviewUrl(url);
    }
  }
  return (
    <div>
      <input
        name={name}
        type="file"
        required={required}
        accept={GAMBAR_ACCEPT}
        onChange={(e) => onPick(e.currentTarget.files?.[0])}
        className={`${inputCls} file:mr-2 file:rounded-md file:border-0 file:bg-blue-800 file:px-2 file:py-1 file:text-xs file:font-bold file:text-white`}
      />
      {fileName && !error && (
        <p className="mt-1 text-xs text-slate-600">
          File terpilih: <strong>{fileName}</strong> ({formatUkuranFile(fileSize)}).{" "}
          {fileIsPdf
            ? "PDF disimpan apa adanya."
            : "JPG/PNG dikompresi otomatis di server (lebar maks 2000px) — ukuran tersimpan tampil sesudah unggah."}
        </p>
      )}
      {error && <p className="mt-1 text-xs font-semibold text-rose-700">{error}</p>}
      {previewUrl && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
          {/* Pratinjau file lokal sebelum unggah. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Pratinjau gambar kerja terpilih" className="mx-auto max-h-64 max-w-full rounded-md" />
        </div>
      )}
    </div>
  );
}
