"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { BackupPreview } from "@/lib/backup";

/**
 * Backup & Pulihkan (pratinjau 2026-12-26): tombol unduh satu file
 * .json, lalu pulihkan dengan pratinjau server dulu + centang
 * konfirmasi + pop-up konfirmasi gaya ERP (portal ke body, di tengah
 * halaman, kepala gradien biru, tombol menempel di bawah).
 */

const btnOrange =
  "rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3.5 py-1.5 text-sm font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)] hover:from-[#ea580c] hover:to-[#c2410c] disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-50";

export function DownloadBackupButton({ label }: { label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function download() {
    if (busy) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await fetch("/pengaturan/backup/unduh");
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Backup gagal dibuat.");
      }
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "operationku-ikn-backup.json";
      const jumlah = Number(res.headers.get("X-Backup-Jumlah-Baris") ?? 0);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDone(
        `Backup terunduh: ${name}${jumlah ? ` (${jumlah.toLocaleString("id-ID")} baris, tanpa kata sandi)` : ""}. Simpan di tempat aman milik perusahaan.`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Backup gagal dibuat.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={download} disabled={busy} className={btnOrange}>
        {busy ? "Membuat backup…" : label}
      </button>
      {done && <small className="font-semibold text-emerald-800">{done}</small>}
      {error && <small className="font-semibold text-rose-700">{error}</small>}
    </span>
  );
}

export function RestoreBackup() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  async function onFileChosen(chosen: File | null) {
    setFile(chosen);
    setPreview(null);
    setConfirmed(false);
    setError("");
    setDone("");
    if (!chosen) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", chosen);
      const res = await fetch("/pengaturan/backup/pratinjau", { method: "POST", body: form });
      const data = (await res.json().catch(() => null)) as
        | { ok: boolean; preview?: BackupPreview; error?: string }
        | null;
      if (!res.ok || !data?.ok || !data.preview) {
        throw new Error(data?.error ?? "File ini bukan file backup OperationKu — tidak ada data yang ditimpa.");
      }
      setPreview(data.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "File backup tidak bisa dibaca.");
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!file || !preview || !confirmed || busy) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("konfirmasi", "1");
      const res = await fetch("/pengaturan/backup/pulihkan", { method: "POST", body: form });
      const data = (await res.json().catch(() => null)) as
        | {
            ok: boolean;
            jumlahBaris?: number;
            dibuatPadaWib?: string;
            penggunaBaru?: string[];
            error?: string;
          }
        | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error ?? "Pulihkan gagal — data sekarang tidak berubah.");
      }
      setPopupOpen(false);
      setPreview(null);
      setConfirmed(false);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      setDone(
        `Data dipulihkan dari backup ${data.dibuatPadaWib ?? ""} (${(data.jumlahBaris ?? 0).toLocaleString("id-ID")} baris). ` +
          "Kata sandi pengguna yang sudah ada tetap; pengguna baru dari backup diatur ulang kata sandinya oleh Admin" +
          (data.penggunaBaru && data.penggunaBaru.length > 0
            ? ` (${data.penggunaBaru.join(", ")}).`
            : "."),
      );
      router.refresh();
    } catch (err) {
      setPopupOpen(false);
      setError(err instanceof Error ? err.message : "Pulihkan gagal — data sekarang tidak berubah.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="mb-2.5 text-xs text-slate-600">
        Pilih file backup OperationKu. Isinya <strong>dipratinjau dulu</strong> — belum ada data yang ditimpa
        sampai kamu mencentang konfirmasi dan menekan tombol pulihkan.
      </p>
      <label className="block">
        <span className="mb-0.5 block text-[11px] font-bold tracking-wide text-slate-600 uppercase">
          File backup (.json)
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => onFileChosen(e.target.files?.[0] ?? null)}
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200"
        />
      </label>
      {busy && !preview && <p className="mt-2 text-xs font-semibold text-slate-600">Memeriksa file backup…</p>}
      {error && <p className="mt-2.5 text-sm font-bold text-rose-700">{error}</p>}
      {done && (
        <p className="mt-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">
          {done}
        </p>
      )}

      {preview && (
        <div className="mt-3">
          <p className="mb-2 text-sm text-slate-700">
            <strong>Pratinjau isi file</strong> {file ? `(${file.name}) ` : ""}— perusahaan{" "}
            <strong>{preview.perusahaan}</strong>, dibuat <strong>{preview.dibuatPadaWib}</strong>, total{" "}
            <strong>{preview.jumlahBaris.toLocaleString("id-ID")} baris</strong>. Belum ada data yang ditimpa.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-3 py-2">Bagian</th>
                  <th className="px-3 py-2 text-right">Jumlah baris di file</th>
                </tr>
              </thead>
              <tbody>
                {preview.perBagian.map((r) => (
                  <tr key={r.table} className="border-b border-slate-100">
                    <td className="px-3 py-1.5 font-semibold">{r.label}</td>
                    <td className="px-3 py-1.5 text-right font-bold tabular-nums">
                      {r.jumlah.toLocaleString("id-ID")}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50">
                  <td className="px-3 py-1.5 font-bold">Total</td>
                  <td className="px-3 py-1.5 text-right font-bold tabular-nums">
                    {preview.jumlahBaris.toLocaleString("id-ID")}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3">
            <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>
                <strong>Saya paham data yang sekarang akan ditimpa</strong> isi file ini, dan saya sudah membuat
                backup data sekarang.
              </span>
            </label>
          </p>
          <p className="mt-3">
            <button
              type="button"
              disabled={!confirmed || busy}
              onClick={() => setPopupOpen(true)}
              className={btnOrange}
              style={{ opacity: confirmed ? 1 : 0.45 }}
            >
              Pulihkan Sekarang
            </button>
          </p>
        </div>
      )}

      {popupOpen &&
        preview &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/45 sm:items-center sm:p-4">
            <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-[0_18px_44px_rgba(15,23,42,0.35)] sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl">
              <div className="flex items-center bg-gradient-to-br from-[#1d4ed8] to-[#1e40af] px-4 py-3 text-white">
                <strong className="text-base">Konfirmasi pulihkan data</strong>
                <button
                  type="button"
                  aria-label="Tutup"
                  onClick={() => setPopupOpen(false)}
                  className="ml-auto text-lg opacity-85 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
              <div className="overflow-y-auto px-4 py-3.5">
                <p className="mb-2.5 text-sm text-slate-700">
                  Data sekarang akan ditimpa backup <strong>{preview.perusahaan}</strong> dibuat{" "}
                  <strong>{preview.dibuatPadaWib}</strong> ({preview.jumlahBaris.toLocaleString("id-ID")} baris).
                </p>
                <p className="text-sm text-slate-700">
                  Tindakan ini tidak bisa dibatalkan dari halaman ini. Kata sandi pengguna tidak ikut dipulihkan —
                  pengguna yang sudah ada mempertahankan kata sandinya, pengguna baru dari backup diatur ulang kata
                  sandinya oleh Admin.
                </p>
              </div>
              <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3">
                <button type="button" onClick={() => setPopupOpen(false)} disabled={busy} className={btnGhost}>
                  Batal
                </button>
                <button type="button" onClick={restore} disabled={busy} className={btnOrange}>
                  {busy ? "Memulihkan…" : "Ya, Pulihkan"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
