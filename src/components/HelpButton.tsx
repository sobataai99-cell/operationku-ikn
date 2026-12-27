"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Tombol bantuan simbol "?" bersama: klik membuka kartu penjelasan
 * pop-up gaya ERP (pola persis InputPopup) — backdrop dirender lewat
 * portal ke <body> (kepala halaman sticky ber-backdrop-blur membuat
 * `fixed` di dalamnya nempel ke header), di tengah halaman di PC,
 * selebar layar di HP, kepala gradien biru berisi judul, isi penjelasan
 * bisa di-scroll, tombol Tutup menempel di bawah. Tidak tertutup klik
 * luar; tutup lewat tombol Tutup, tanda ✕, atau tombol Escape.
 * Dipakai memindahkan penjelasan panjang kepala halaman/kartu ke
 * pop-up supaya kepala tetap ringkas satu baris + simbol "?".
 */
export function HelpButton({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Penjelasan: ${title}`}
        title={`Penjelasan: ${title}`}
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-blue-300 bg-white text-[11px] leading-none font-extrabold text-blue-800 shadow-sm hover:bg-blue-50 ${className}`}
      >
        ?
      </button>

      {open &&
        createPortal(
          <div
            className="modal-backdrop fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-xl sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl sm:border sm:border-slate-300">
              <div className="flex shrink-0 items-start justify-between gap-2 bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-3 text-white">
                <h3 className="text-sm font-bold">{title}</h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup"
                  className="rounded-md px-2 py-0.5 text-sm font-bold text-white/90 hover:bg-white/15"
                >
                  ✕
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4 text-sm leading-relaxed text-slate-700">
                {children}
              </div>
              <div className="flex shrink-0 justify-end border-t border-slate-200 bg-white px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="shrink-0 rounded-lg bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-3.5 py-1.5 text-sm font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(29,78,216,0.4)] hover:from-[#1e40af] hover:to-[#1e3a8a]"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
