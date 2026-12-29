"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

/**
 * Pop-up input bersama gaya ERP (Amir 2026-12-23): seluruh proses yang
 * ada input datanya memakai tombol di atas + pop-up, bukan form inline.
 * Pola persis PoPopups: backdrop dirender lewat portal ke <body> (tombol
 * ada di kepala sticky ber-backdrop-blur, `fixed` di dalamnya nempel ke
 * header), di tengah halaman di PC, selebar layar di HP, kepala gradien
 * biru, tombol Batal/Simpan menempel di bawah, tidak tertutup klik luar.
 * Gagal (action mengembalikan ok:false) pop-up tetap terbuka dengan pesan
 * dan isian dipertahankan; berhasil menutup + refresh di tempat.
 * Aksi void yang redirect (pengguna/role) dibiarkan redirect seperti biasa.
 */

const btnOrange =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)] hover:from-[#ea580c] hover:to-[#c2410c] sm:px-3.5 sm:text-sm";
const btnBlue =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(29,78,216,0.4)] hover:from-[#1e40af] hover:to-[#1e3a8a] sm:px-3.5 sm:text-sm";
const btnGhost =
  "shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:px-3.5 sm:text-sm";
const btnRed =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#dc2626] to-[#b91c1c] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(220,38,38,0.4)] hover:from-[#b91c1c] hover:to-[#991b1b] sm:px-3.5 sm:text-sm";
const btnSmall =
  "shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50";

export function InputPopup({
  buttonLabel,
  title,
  sub,
  submitLabel = "Simpan",
  action,
  children,
  variant = "orange",
  gridClassName = "sm:grid-cols-2",
}: {
  buttonLabel: string;
  title: string;
  sub?: string;
  submitLabel?: string;
  action: (fd: FormData) => Promise<{ ok: boolean; error?: string; message?: string } | void>;
  children: ReactNode;
  variant?: "orange" | "blue" | "ghost" | "small" | "red";
  gridClassName?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const submitting = useRef(false);

  function close() {
    setOpen(false);
    setErrorMsg("");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await action(new FormData(e.currentTarget));
      if (res && res.ok === false) {
        setErrorMsg(res.error ?? "Belum tersimpan — periksa isian wajib bertanda * lalu simpan lagi.");
      } else {
        const pesan = res?.message ?? "";
        close();
        if (pesan) {
          setSuccessMsg(pesan);
          window.setTimeout(() => setSuccessMsg(""), 6000);
        }
        router.refresh();
      }
    } catch (err) {
      // Redirect dari aksi server (mis. pengguna/role → ?pesan=) bukan
      // kegagalan: ikuti tujuannya supaya pesan hasil tetap tampil.
      const digest = (err as { digest?: string })?.digest ?? "";
      if (digest.startsWith("NEXT_REDIRECT")) {
        const tujuan = digest.split(";")[2];
        close();
        if (tujuan) router.push(tujuan);
        router.refresh();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Belum tersimpan — coba lagi.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={variant === "orange" ? btnOrange : variant === "blue" ? btnBlue : variant === "red" ? btnRed : variant === "ghost" ? btnGhost : btnSmall}
      >
        {buttonLabel}
      </button>

      {successMsg &&
        createPortal(
          <div className="fixed right-3 bottom-3 z-[60] max-w-sm rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 shadow-xl" role="status">
            {successMsg}
            <button type="button" onClick={() => setSuccessMsg("")} aria-label="Tutup pesan" className="ml-2 font-bold text-emerald-700">✕</button>
          </div>,
          document.body,
        )}
      {open &&
        createPortal(
          <div
            className="modal-backdrop fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-xl sm:max-h-[90vh] sm:max-w-3xl sm:rounded-xl sm:border sm:border-slate-300">
              <div className="flex shrink-0 items-start justify-between gap-2 bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-3 text-white">
                <div>
                  <h3 className="text-sm font-bold">{title}</h3>
                  {sub && <p className="text-xs text-white/85">{sub}</p>}
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Tutup"
                  className="rounded-md px-2 py-0.5 text-sm font-bold text-white/90 hover:bg-white/15"
                >
                  ✕
                </button>
              </div>
              <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
                <div className={`grid min-h-0 flex-1 content-start gap-2.5 overflow-y-auto p-3 ${gridClassName}`}>
                  {children}
                  {errorMsg && <p className="col-span-full text-xs font-semibold text-rose-700">{errorMsg}</p>}
                </div>
                <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white px-3 py-2.5">
                  <button
                    type="button"
                    onClick={close}
                    disabled={saving}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Batal
                  </button>
                  <button type="submit" disabled={saving} className={`${btnOrange} disabled:opacity-60`}>
                    {saving ? "Menyimpan..." : submitLabel}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
