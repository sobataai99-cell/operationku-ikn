"use client";

import { useMemo, useState } from "react";

export type MasterOption = { id: string; label: string; hint?: string };

/**
 * Pencarian data master (aturan tetap 2026-12-16): daftar hasil TIDAK
 * tampil sebelum pengguna mengetik; muncul setelah mengetik sebagian
 * nama/ID/nomor/akun/SKU.
 */
export function MasterSearch({
  name,
  options,
  placeholder,
  required = false,
  defaultId = "",
  className = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200",
}: {
  name: string;
  options: MasterOption[];
  placeholder: string;
  required?: boolean;
  defaultId?: string;
  className?: string;
}) {
  const initial = options.find((o) => o.id === defaultId);
  const [query, setQuery] = useState(initial ? `${initial.label} (${initial.id})` : "");
  const [selected, setSelected] = useState(defaultId);
  const [open, setOpen] = useState(false);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || selected) return [];
    return options
      .filter((o) => `${o.label} ${o.id} ${o.hint ?? ""}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [query, options, selected]);
  return (
    <span className="relative block">
      <input type="hidden" name={name} value={selected} />
      <input
        value={query}
        required={required && !selected}
        placeholder={placeholder}
        autoComplete="off"
        className={className}
        onChange={(e) => { setQuery(e.target.value); setSelected(""); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && query.trim() && !selected && (
        <span className="absolute z-30 mt-1 block max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {results.length === 0 ? (
            <span className="block px-3 py-2 text-sm text-slate-400">Tidak ada yang cocok.</span>
          ) : results.map((o) => (
            <button
              key={o.id}
              type="button"
              className="block w-full px-3 py-2 text-left text-sm hover:bg-blue-50"
              onMouseDown={(e) => { e.preventDefault(); setSelected(o.id); setQuery(`${o.label} (${o.id})`); setOpen(false); }}
            >
              <span className="font-semibold text-slate-900">{o.label}</span>{" "}
              <span className="text-xs text-slate-400">{o.id}{o.hint ? ` · ${o.hint}` : ""}</span>
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
