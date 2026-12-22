"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Filter otomatis compact (gaya Amir: flow otomatis, tombol kecil,
 * begitu terpilih langsung jalan tanpa tombol Filter). Dropdown filter
 * begitu diganti langsung jalan; kolom Cari jalan otomatis sesudah
 * berhenti mengetik sebentar (debounce) atau Enter.
 *
 * URL dibangun dari parameter yang sedang aktif (supaya filter waktu
 * panel bulan dan tab yang tidak jadi isian form tetap terbawa) ditimpa
 * isian form filter saat ini; halaman direset ke 1 dan pesan hasil aksi
 * lama dibuang.
 */
function useApplyFilter() {
  const router = useRouter();
  const pathname = usePathname();
  return (el: HTMLElement, replace = false) => {
    const qs = new URLSearchParams(window.location.search);
    qs.delete("page");
    qs.delete("pesan");
    qs.delete("detail");
    const form = el.closest("form");
    if (form) {
      for (const [key, value] of new FormData(form).entries()) {
        if (key === "page") continue;
        const v = String(value).trim();
        if (v) qs.set(key, v);
        else qs.delete(key);
      }
    }
    const s = qs.toString();
    const url = s ? `${pathname}?${s}` : pathname;
    if (replace) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };
}

/** Dropdown filter yang langsung jalan begitu diganti. */
export function AutoSelect({
  name,
  defaultValue,
  className,
  ariaLabel,
  children,
}: {
  name: string;
  defaultValue: string;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const apply = useApplyFilter();
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      className={className}
      aria-label={ariaLabel}
      onChange={(e) => apply(e.currentTarget)}
    >
      {children}
    </select>
  );
}

/**
 * Kolom Cari otomatis: debounce sesudah berhenti mengetik, Enter
 * langsung jalan. Sesudah navigasi fokus dikembalikan ke kolom ini
 * supaya mengetik tidak terputus.
 */
export function AutoSearchInput({
  name,
  defaultValue,
  className,
  placeholder,
  ariaLabel,
}: {
  name: string;
  defaultValue: string;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const apply = useApplyFilter();
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusKey = `auto-search-focus:${pathname}:${name}`;

  useEffect(() => {
    if (sessionStorage.getItem(focusKey) === "1") {
      sessionStorage.removeItem(focusKey);
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }
  }, [focusKey]);

  function run(el: HTMLInputElement) {
    if (el.value.trim() === defaultValue.trim()) return;
    sessionStorage.setItem(focusKey, "1");
    apply(el, true);
  }

  return (
    <input
      ref={inputRef}
      name={name}
      defaultValue={defaultValue}
      className={className}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => {
        const el = e.currentTarget;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => run(el), 600);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (timer.current) clearTimeout(timer.current);
          run(e.currentTarget);
        }
      }}
    />
  );
}
