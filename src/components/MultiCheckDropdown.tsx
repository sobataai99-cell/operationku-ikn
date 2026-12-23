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
  starName,
  defaultStarred = [],
}: {
  name: string;
  options: { id: string; label: string }[];
  placeholder?: string;
  defaultSelected?: string[];
  /** Bila diisi, tiap pilihan tercentang punya tombol ★ unggulan;
   *  id yang berbintang terkirim sebagai nilai `starName` (Amir 2026-12-24:
   *  vendor unggulan diatur di menu Vendor, bukan sub-menu Hubungan). */
  starName?: string;
  defaultStarred?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(defaultSelected);
  const [starred, setStarred] = useState<string[]>(defaultStarred);

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
    if (!checked) setStarred((prev) => prev.filter((x) => x !== id));
  }

  function toggleStar(id: string) {
    setStarred((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const labels = options
    .filter((o) => selected.includes(o.id))
    .map((o) => o.label + (starred.includes(o.id) ? " ★" : ""));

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
              <span className="flex-1 font-medium text-slate-800">{o.label}</span>
              {starName && (
                <button
                  type="button"
                  disabled={!selected.includes(o.id)}
                  onClick={(e) => {
                    e.preventDefault();
                    toggleStar(o.id);
                  }}
                  title={
                    selected.includes(o.id)
                      ? starred.includes(o.id)
                        ? "Unggulan untuk proses ini — klik untuk mencabut"
                        : "Tandai unggulan (bintang 5) untuk proses ini"
                      : "Centang dulu jenis pekerjaannya"
                  }
                  aria-pressed={starred.includes(o.id)}
                  className={
                    "shrink-0 rounded-md px-1.5 py-0.5 text-base leading-none " +
                    (starred.includes(o.id)
                      ? "text-amber-500"
                      : selected.includes(o.id)
                        ? "text-slate-300 hover:text-amber-400"
                        : "cursor-not-allowed text-slate-200")
                  }
                >
                  ★
                </button>
              )}
            </label>
          ))}
          {options.length === 0 && <p className="px-2 py-1.5 text-sm text-slate-500">Belum ada pilihan.</p>}
        </div>
      )}
      {/* Pilihan tetap terkirim walau daftar ditutup lagi. */}
      {!open &&
        selected.map((id) => <input key={id} type="hidden" name={name} value={id} />)}
      {starName &&
        starred
          .filter((id) => selected.includes(id))
          .map((id) => <input key={"star-" + id} type="hidden" name={starName} value={id} />)}
      {starName && (
        <p className="mt-1 text-xs text-slate-500">
          Klik ★ di samping jenis pekerjaan tercentang untuk menandai vendor unggulan (bintang 5) pada proses itu.
        </p>
      )}
    </div>
  );
}
