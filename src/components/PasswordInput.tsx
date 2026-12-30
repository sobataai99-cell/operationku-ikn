"use client";

import { useState } from "react";
import { inputCls } from "@/components/ui";

/**
 * Kolom kata sandi + tombol mata di dalam kolom sebelah kanan
 * (aturan tetap Rancang Alur 2026-12-30, gaya sama di semua aplikasi).
 * Klik mata: sandi yang sedang diinput terlihat; klik lagi: tersembunyi.
 * Isian tidak terhapus saat berganti. `className` menempel di pembungkus
 * (mis. margin), gaya kolomnya tetap inputCls + ruang kanan untuk mata.
 */
export function PasswordInput({
  className,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <span className={`relative block ${className ?? ""}`}>
      <input {...props} type={show ? "text" : "password"} className={`${inputCls} pr-11`} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
        aria-pressed={show}
        title={show ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-600"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
          {show ? (
            <path d="m4 4 16 16" />
          ) : (
            <circle cx="12" cy="12" r="3" />
          )}
        </svg>
      </button>
    </span>
  );
}
