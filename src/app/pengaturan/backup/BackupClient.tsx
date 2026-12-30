"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { BackupHistoryRow, BackupPreview } from "@/lib/backup";
import type { DriveConnectionInfo, JadwalMode } from "@/lib/backup-drive";
import type { ArsipStatus, GambarArsipItem } from "@/lib/arsip-gambar";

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

/* ── Jalur 2: Google Drive + jadwal otomatis ─────────────────────────── */

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200 disabled:bg-slate-100 disabled:text-slate-500";
const labelCls = "mb-0.5 block text-[11px] font-bold tracking-wide text-slate-600 uppercase";
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export type DrivePanelProps = {
  connection: (DriveConnectionInfo & { envSiap: boolean; envKurang: string[]; cronSiap: boolean }) | null;
  env: { siap: boolean; kurang: string[]; cronSiap: boolean };
  loadError: string;
  defaultFolder: string;
};

export function DrivePanel({ connection, env, loadError, defaultFolder }: DrivePanelProps) {
  const router = useRouter();
  const [email, setEmail] = useState(connection?.email ?? "");
  const [folder, setFolder] = useState(connection?.folder ?? defaultFolder);
  const [mode, setMode] = useState<JadwalMode>(connection?.jadwalMode ?? "mati");
  const [hari, setHari] = useState(connection?.jadwalHari ?? 1);
  const [jam, setJam] = useState(connection?.jadwalJam ?? 2);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [confirmPutus, setConfirmPutus] = useState(false);

  const envSiap = env.siap && !loadError;

  function hubungkan(e: React.MouseEvent<HTMLAnchorElement>) {
    setError("");
    setDone("");
    if (!envSiap) {
      e.preventDefault();
      setError(
        loadError ||
          `Backup Google Drive belum diaktifkan di server: pengaturan ${env.kurang.join(", ")} belum diisi.`,
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      e.preventDefault();
      setError("Isi dulu email tujuan Google Drive perusahaan, mis. perusahaan@gmail.com.");
      return;
    }
    if (!folder.trim()) {
      e.preventDefault();
      setError("Isi dulu folder tujuan di Google Drive, mis. OperationKu/Backup.");
    }
  }

  async function postJson(url: string, body?: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok: boolean; error?: string; [k: string]: unknown }
      | null;
    if (!res.ok || !data?.ok) throw new Error(data?.error ?? "Permintaan gagal — coba lagi.");
    return data;
  }

  async function backupSekarang() {
    if (busy) return;
    setBusy("sekarang");
    setError("");
    setDone("");
    try {
      const data = await postJson("/pengaturan/backup/drive/sekarang");
      setDone(
        `Backup terunggah ke Google Drive ${String(data.email ?? "")} folder ${String(data.folder ?? "")}: ` +
          `${String(data.fileName ?? "")} (${Number(data.jumlahBaris ?? 0).toLocaleString("id-ID")} baris, ${String(data.dibuatPadaWib ?? "")}).`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Backup ke Google Drive gagal.");
      router.refresh();
    } finally {
      setBusy("");
    }
  }

  async function simpanJadwal() {
    if (busy) return;
    setBusy("jadwal");
    setError("");
    setDone("");
    try {
      await postJson("/pengaturan/backup/drive/jadwal", { mode, hari, jam });
      setDone(
        mode === "mati"
          ? "Jadwal backup otomatis dimatikan."
          : `Jadwal backup otomatis disimpan: ${mode === "harian" ? "setiap hari" : `setiap ${HARI[hari]}`} pukul ${String(jam).padStart(2, "0")}.00 WIB.` +
              (env.cronSiap ? "" : " Catatan: pengaturan CRON_SECRET di server belum diisi, jadi jadwal belum benar-benar jalan sampai Konsultan Sistem mengisinya."),
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Jadwal backup otomatis gagal disimpan.");
    } finally {
      setBusy("");
    }
  }

  async function putuskan() {
    if (busy) return;
    setBusy("putus");
    setError("");
    setDone("");
    try {
      await postJson("/pengaturan/backup/drive/putuskan");
      setConfirmPutus(false);
      setDone("Sambungan Google Drive diputuskan. File backup yang sudah ada di Drive tidak dihapus.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sambungan Google Drive gagal diputuskan.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div>
      {!env.siap && (
        <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900">
          Backup Google Drive belum diaktifkan di server: pengaturan <strong>{env.kurang.join(", ")}</strong> belum
          diisi. Minta Konsultan Sistem mengisinya di Vercel Environment Variables, lalu muat ulang halaman ini.
          Backup unduh ke PC (Jalur 1) tetap bisa dipakai.
        </p>
      )}
      {loadError && (
        <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900">
          Sambungan Google Drive belum bisa dibaca: {loadError} Backup unduh ke PC (Jalur 1) tetap bisa dipakai.
        </p>
      )}

      {connection ? (
        <p className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <strong>Terhubung</strong> ke Google Drive <strong>{connection.email}</strong>, folder{" "}
          <strong>{connection.folder}</strong>
          {connection.terhubungPadaWib ? ` • dihubungkan ${connection.terhubungPadaWib}` : ""}
          {connection.oleh ? ` oleh ${connection.oleh}` : ""}. Jadwal otomatis:{" "}
          <strong>
            {connection.jadwalMode === "mati"
              ? "mati"
              : connection.jadwalMode === "harian"
                ? `setiap hari ${String(connection.jadwalJam).padStart(2, "0")}.00 WIB`
                : `setiap ${HARI[connection.jadwalHari]} ${String(connection.jadwalJam).padStart(2, "0")}.00 WIB`}
          </strong>
          .
        </p>
      ) : (
        <p className="mb-3 text-xs leading-relaxed text-slate-600">
          Google Drive belum terhubung. Isi email tujuan dan foldernya, lalu klik Hubungkan — kamu akan diminta
          masuk dengan <strong>akun email itu</strong> dan menyetujui izin <strong>sekali saja</strong>. Sesudah itu
          backup manual dan otomatis jalan sendiri tanpa login lagi. Aplikasi hanya bisa mengakses file/folder yang
          dibuatnya sendiri di Drive itu, bukan seluruh isi Drive.
        </p>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>Email tujuan Google Drive</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="perusahaan@gmail.com"
            disabled={!envSiap}
            className={inputCls}
          />
          <small className="mt-0.5 block text-[11px] text-slate-500">
            Izin diberikan sekali dengan akun email ini; pakai email perusahaan, bukan email pribadi karyawan.
          </small>
        </label>
        <label className="block">
          <span className={labelCls}>Folder di Google Drive</span>
          <input
            type="text"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder={defaultFolder}
            disabled={!envSiap}
            className={inputCls}
          />
          <small className="mt-0.5 block text-[11px] text-slate-500">
            Folder bertingkat dibuat otomatis bila belum ada, mis. {defaultFolder}.
          </small>
        </label>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-2">
        <a
          href={`/pengaturan/backup/drive/hubungkan?folder=${encodeURIComponent(folder.trim() || defaultFolder)}&email=${encodeURIComponent(email.trim())}`}
          onClick={hubungkan}
          aria-disabled={!envSiap}
          className={`${btnOrange} inline-block ${envSiap ? "" : "pointer-events-none opacity-50"}`}
        >
          {connection ? "Hubungkan Ulang / Ganti Akun" : "Hubungkan Google Drive"}
        </a>
        {connection && (
          <>
            <button type="button" onClick={backupSekarang} disabled={!!busy || !envSiap} className={btnOrange}>
              {busy === "sekarang" ? "Mengunggah backup…" : "⬆ Backup ke Drive Sekarang"}
            </button>
            {confirmPutus ? (
              <>
                <span className="text-sm font-semibold text-rose-800">
                  Putuskan sambungan? Jadwal otomatis ikut berhenti.
                </span>
                <button type="button" onClick={putuskan} disabled={!!busy} className={btnOrange}>
                  {busy === "putus" ? "Memutuskan…" : "Ya, Putuskan"}
                </button>
                <button type="button" onClick={() => setConfirmPutus(false)} disabled={!!busy} className={btnGhost}>
                  Batal
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmPutus(true)} disabled={!!busy} className={btnGhost}>
                Putuskan
              </button>
            )}
          </>
        )}
      </p>

      {/* Jadwal otomatis */}
      <div className="mt-4 border-t border-slate-200 pt-3">
        <p className="mb-2 text-sm font-bold text-slate-800">Jadwal backup otomatis</p>
        {connection ? (
          <>
            <div className="flex flex-wrap items-end gap-2.5">
              <label className="block">
                <span className={labelCls}>Mode</span>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as JadwalMode)}
                  className={`${inputCls} w-auto`}
                >
                  <option value="mati">Mati</option>
                  <option value="harian">Harian</option>
                  <option value="mingguan">Mingguan</option>
                </select>
              </label>
              <label className="block">
                <span className={labelCls}>Hari</span>
                <select
                  value={hari}
                  onChange={(e) => setHari(Number(e.target.value))}
                  disabled={mode !== "mingguan"}
                  className={`${inputCls} w-auto`}
                >
                  {HARI.map((nama, i) => (
                    <option key={nama} value={i}>
                      {nama}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={labelCls}>Jam (WIB)</span>
                <select
                  value={jam}
                  onChange={(e) => setJam(Number(e.target.value))}
                  disabled={mode === "mati"}
                  className={`${inputCls} w-auto`}
                >
                  {Array.from({ length: 24 }, (_, i) => (
                    <option key={i} value={i}>
                      {String(i).padStart(2, "0")}.00
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={simpanJadwal} disabled={!!busy} className={btnOrange}>
                {busy === "jadwal" ? "Menyimpan…" : "Simpan Jadwal"}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Backup otomatis jalan pada jam WIB yang dipilih dan tercatat di riwayat sebagai jalur Otomatis.
              {!env.cronSiap &&
                " Pengaturan CRON_SECRET di server belum diisi — jadwal bisa disimpan, tapi belum benar-benar jalan sampai Konsultan Sistem mengisinya."}
            </p>
          </>
        ) : (
          <p className="text-xs text-slate-600">
            Hubungkan Google Drive dulu — sesudah terhubung, jadwal mati / harian / mingguan bisa diatur di sini.
          </p>
        )}
      </div>

      {done && (
        <p className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">
          {done}
        </p>
      )}
      {error && <p className="mt-3 text-sm font-bold text-rose-700">{error}</p>}
    </div>
  );
}

/* ── Arsip gambar kerja ──────────────────────────────────────────────── */

/** GET arsip saat ini: kandidat + status Neon; daftar terarsip dirender bila server mengirimnya. */
type ArsipStatusUi = ArsipStatus & { terarsip?: GambarArsipItem[] };

function ukuranLabel(bytes: number): string {
  if (!bytes) return "0 B";
  const satuan = ["B", "KB", "MB", "GB"];
  const i = Math.min(satuan.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${satuan[i]}`;
}

function tanggalWib(iso: string | null): string {
  if (!iso) return "—";
  return (
    new Date(iso).toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB"
  );
}

export function ArsipPanel({ riwayat }: { riwayat: BackupHistoryRow[] }) {
  const router = useRouter();
  const [status, setStatus] = useState<ArsipStatusUi | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [hapusTarget, setHapusTarget] = useState<GambarArsipItem | null>(null);
  const [alasan, setAlasan] = useState("");

  const muat = useCallback(async () => {
    try {
      const res = await fetch("/pengaturan/backup/arsip");
      const data = (await res.json().catch(() => null)) as ({ ok: boolean; error?: string } & ArsipStatusUi) | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "Status arsip gambar belum bisa dibaca.");
      setStatus(data);
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Status arsip gambar belum bisa dibaca.");
    }
  }, []);

  useEffect(() => {
    let batal = false;
    fetch("/pengaturan/backup/arsip")
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | ({ ok: boolean; error?: string } & ArsipStatusUi)
          | null;
        if (batal) return;
        if (!res.ok || !data?.ok) {
          setLoadError(data?.error ?? "Status arsip gambar belum bisa dibaca.");
        } else {
          setStatus(data);
        }
      })
      .catch(() => {
        if (!batal) setLoadError("Status arsip gambar belum bisa dibaca.");
      });
    return () => {
      batal = true;
    };
  }, []);

  async function postArsip(body: Record<string, unknown>) {
    const res = await fetch("/pengaturan/backup/arsip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok: boolean; error?: string; message?: string; gagal?: { id: number; poId: string; error: string }[] }
      | null;
    if (!res.ok || !data?.ok) throw new Error(data?.error ?? "Permintaan arsip gagal — coba lagi.");
    return data;
  }

  async function aksi(nama: string, body: Record<string, unknown>) {
    if (busy) return;
    setBusy(nama);
    setError("");
    setDone("");
    try {
      const data = await postArsip(body);
      setDone(
        (data.message ?? "Berhasil.") +
          (data.gagal && data.gagal.length > 0
            ? ` Gagal: ${data.gagal.map((g) => `${g.poId} (${g.error})`).join("; ")}`
            : ""),
      );
      setHapusTarget(null);
      setAlasan("");
      await muat();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permintaan arsip gagal — coba lagi.");
    } finally {
      setBusy("");
    }
  }

  if (!status) {
    return (
      <p className={`text-sm ${loadError ? "font-semibold text-amber-900" : "text-slate-600"}`}>
        {loadError
          ? `Status arsip gambar belum bisa dibaca: ${loadError}`
          : "Memuat status arsip gambar kerja…"}
      </p>
    );
  }

  const masaPilihan = status.masaPilihan.length > 0 ? status.masaPilihan : [30, 90, 180];

  return (
    <div>
      <p className="mb-3 text-xs leading-relaxed text-slate-600">
        Gambar kerja PO yang sudah <strong>Selesai</strong> dan lebih tua dari masa simpan dipindah ke Google Drive
        (folder Arsip Gambar Kerja), lalu isinya dikosongkan dari database Neon — tautannya tetap tampil di detail
        PO. Gambar PO yang belum selesai tidak pernah diarsipkan.
      </p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold text-slate-800">Masa simpan di database:</span>
        {masaPilihan.map((hari) => (
          <button
            key={hari}
            type="button"
            disabled={!!busy}
            onClick={() => aksi(`masa-${hari}`, { aksi: "masa-simpan", hari })}
            className={
              status.masaHari === hari
                ? btnOrange
                : "rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            }
          >
            {busy === `masa-${hari}` ? "Menyimpan…" : `${hari} hari`}
          </button>
        ))}
        <small className="text-slate-500">Terpilih langsung tersimpan.</small>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Ukuran database Neon", status.neon.ukuranDatabaseLabel],
          ["Gambar di database", status.neon.gambarBase64Label],
          ["Total gambar kerja", status.neon.jumlahGambar.toLocaleString("id-ID")],
          ["Sudah terarsip", status.neon.jumlahTerarsip.toLocaleString("id-ID")],
          ["Dihapus permanen", status.neon.jumlahTerhapus.toLocaleString("id-ID")],
          ["Siap arsip", `${status.kandidat.length.toLocaleString("id-ID")} (${status.kandidatLabel})`],
        ].map(([judul, nilai]) => (
          <div key={judul} className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
            <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">{judul}</p>
            <p className="text-[clamp(1rem,5vw,1.25rem)] leading-tight font-bold break-words text-slate-900">
              {nilai}
            </p>
          </div>
        ))}
      </div>

      {!status.driveTerhubung && (
        <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900">
          Google Drive belum terhubung — arsip gambar belum bisa jalan. Hubungkan dulu di Jalur 2 di atas.
        </p>
      )}

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold text-slate-800">
          Siap arsip ({status.kandidat.length.toLocaleString("id-ID")} gambar, {status.kandidatLabel})
        </p>
        <button
          type="button"
          disabled={!!busy || !status.driveTerhubung || status.kandidat.length === 0}
          onClick={() => aksi("arsipkan", { aksi: "arsipkan" })}
          className={btnOrange}
        >
          {busy === "arsipkan" ? "Mengarsipkan…" : "Arsipkan Sekarang"}
        </button>
      </div>
      {status.kandidat.length === 0 ? (
        <p className="mb-3 text-sm text-slate-600">
          Tidak ada gambar PO selesai yang lebih tua dari {status.masaHari} hari dan masih menempati database.
        </p>
      ) : (
        <div className="mb-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-3 py-2">PO</th>
                <th className="px-3 py-2">Gambar</th>
                <th className="px-3 py-2 text-right">Umur</th>
                <th className="px-3 py-2 text-right">Di database</th>
                <th className="px-3 py-2">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {status.kandidat.map((g) => (
                <tr key={g.id} className="border-b border-slate-100 align-top">
                  <td className="px-3 py-1.5">
                    <strong>{g.poId}</strong>
                    <span className="block text-xs text-slate-600">
                      {g.customer} — {g.product}
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    v{g.version} • {g.filename || "gambar kerja"}
                    <span className="block text-xs text-slate-600">{tanggalWib(g.createdAt)}</span>
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{g.umurHari} hari</td>
                  <td className="px-3 py-1.5 text-right font-bold tabular-nums">
                    {ukuranLabel(g.bytesDiDatabase)}
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        setHapusTarget(g);
                        setAlasan("");
                        setError("");
                      }}
                      className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      Hapus Permanen
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mb-2 text-sm font-bold text-slate-800">
        Sudah terarsip ({status.neon.jumlahTerarsip.toLocaleString("id-ID")} gambar)
      </p>
      {status.terarsip && status.terarsip.length > 0 ? (
        <div className="mb-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-3 py-2">PO</th>
                <th className="px-3 py-2">Gambar</th>
                <th className="px-3 py-2">Diarsipkan</th>
                <th className="px-3 py-2">Tautan</th>
                <th className="px-3 py-2">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {status.terarsip.map((g) => (
                <tr key={g.id} className="border-b border-slate-100 align-top">
                  <td className="px-3 py-1.5">
                    <strong>{g.poId}</strong>
                    <span className="block text-xs text-slate-600">
                      {g.customer} — {g.product}
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    v{g.version} • {g.filename || "gambar kerja"}
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap">{tanggalWib(g.arsipPada)}</td>
                  <td className="px-3 py-1.5">
                    {g.arsipUrl ? (
                      <a
                        href={g.arsipUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-blue-700 underline"
                      >
                        Buka di Drive
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        setHapusTarget(g);
                        setAlasan("");
                        setError("");
                      }}
                      className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      Hapus Permanen
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mb-3 text-sm text-slate-600">
          {status.neon.jumlahTerarsip > 0
            ? "Tautan gambar terarsip tampil di detail PO masing-masing (daftar tautan terpusat belum disediakan server)."
            : "Belum ada gambar yang terarsip ke Google Drive."}
        </p>
      )}

      <p className="mb-2 text-sm font-bold text-slate-800">Riwayat arsip</p>
      {riwayat.length === 0 ? (
        <p className="text-sm text-slate-600">Belum ada riwayat arsip gambar kerja.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-3 py-2">Tanggal / jam</th>
                <th className="px-3 py-2">Oleh</th>
                <th className="px-3 py-2">Hasil</th>
                <th className="px-3 py-2">Keterangan</th>
              </tr>
            </thead>
            <tbody>
              {riwayat.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 align-top">
                  <td className="px-3 py-1.5 whitespace-nowrap">{r.dibuatPadaWib}</td>
                  <td className="px-3 py-1.5">{r.oleh || "—"}</td>
                  <td className="px-3 py-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        r.hasil === "berhasil" ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900"
                      }`}
                    >
                      {r.hasil === "berhasil" ? "Berhasil" : "Gagal"}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 text-xs text-slate-600">
                    {r.namaFile && <span className="font-semibold text-slate-800">{r.namaFile}</span>}
                    {r.pesan && <span className="block">{r.pesan}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {done && (
        <p className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">
          {done}
        </p>
      )}
      {error && <p className="mt-3 text-sm font-bold text-rose-700">{error}</p>}

      {hapusTarget &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/45 sm:items-center sm:p-4">
            <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-[0_18px_44px_rgba(15,23,42,0.35)] sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl">
              <div className="flex items-center bg-gradient-to-br from-[#1d4ed8] to-[#1e40af] px-4 py-3 text-white">
                <strong className="text-base">Hapus gambar permanen</strong>
                <button
                  type="button"
                  aria-label="Tutup"
                  onClick={() => setHapusTarget(null)}
                  className="ml-auto text-lg opacity-85 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
              <div className="overflow-y-auto px-4 py-3.5">
                <p className="mb-2.5 text-sm text-slate-700">
                  Gambar kerja <strong>v{hapusTarget.version}</strong> PO <strong>{hapusTarget.poId}</strong> (
                  {hapusTarget.customer} — {hapusTarget.product}) akan dihapus permanen
                  {hapusTarget.arsipUrl ? ", termasuk tautan arsipnya" : ""}. Tindakan ini tidak bisa dibatalkan;
                  catatan siapa/kapan/alasan tetap tersimpan.
                </p>
                <label className="block">
                  <span className={labelCls}>Alasan hapus (wajib)</span>
                  <textarea
                    value={alasan}
                    onChange={(e) => setAlasan(e.target.value)}
                    rows={3}
                    placeholder="Mis. gambar salah unggah / PO dibatalkan pelanggan"
                    className={inputCls}
                  />
                </label>
                {error && <p className="mt-2 text-sm font-bold text-rose-700">{error}</p>}
              </div>
              <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3">
                <button
                  type="button"
                  onClick={() => setHapusTarget(null)}
                  disabled={!!busy}
                  className={btnGhost}
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!!busy || !alasan.trim()}
                  onClick={() => aksi("hapus", { aksi: "hapus", id: hapusTarget.id, alasan: alasan.trim() })}
                  className={btnOrange}
                  style={{ opacity: alasan.trim() ? 1 : 0.45 }}
                >
                  {busy === "hapus" ? "Menghapus…" : "Ya, Hapus Permanen"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
