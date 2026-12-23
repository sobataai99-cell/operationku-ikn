"use client";

import { useState } from "react";

/**
 * Droplist centang banyak untuk pilihan tetap (mis. jenis pekerjaan
 * vendor dari daftar jenis proses): klik membuka daftar, centang boleh
 * lebih dari satu, ringkasan terpilih tampil di tombolnya. Tiap pilihan
 * terkirim sebagai satu nilai `name` di FormData (getAll di server).
 * Daftar dibuka sebaris (bukan melayang) supaya tidak terpotong area
 * scroll pop-up.
 */
export function MultiCheckDropdown({
  name,
  options,
  placeholder = "Pilih…",
  defaultSelected = [],
}: {
  name: string;
  options: { id: string; label: string }[];
  placeholder?: string;
  defaultSelected?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(defaultSelected);

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  }

  const labels = options.filter((o) => selected.includes(o.id)).map((o) => o.label);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-left text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200"
      >
        <span className={labels.length ? "font-semibold" : "text-slate-500"}>
          {labels.length ? `${labels.length} terpilih: ${labels.join(", ")}` : placeholder}
        </span>
        <span aria-hidden className="shrink-0 text-slate-500">{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-300 bg-white p-1.5">
          {options.map((o) => (
            <label
              key={o.id}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-blue-50"
            >
              <input
                type="checkbox"
                name={name}
                value={o.id}
                checked={selected.includes(o.id)}
                onChange={(e) => toggle(o.id, e.target.checked)}
                className="h-4 w-4 shrink-0"
              />
              <span className="font-medium text-slate-800">{o.label}</span>
            </label>
          ))}
          {options.length === 0 && <p className="px-2 py-1.5 text-sm text-slate-500">Belum ada pilihan.</p>}
        </div>
      )}
      {/* Pilihan tetap terkirim walau daftar ditutup lagi. */}
      {!open &&
        selected.map((id) => <input key={id} type="hidden" name={name} value={id} />)}
    </div>
  );
}
