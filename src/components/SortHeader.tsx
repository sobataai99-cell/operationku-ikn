import Link from "next/link";

/** Kepala kolom bisa sortir ▲▼ (Amir 2026-12-24) — gaya sama halaman PO. */
export function SortHeader({
  label,
  sortKey,
  sort,
  dir,
  basePath,
  params,
  className = "",
}: {
  label: string;
  sortKey: string;
  sort: string;
  dir: string;
  basePath: string;
  params: Record<string, string | undefined>;
  className?: string;
}) {
  const active = sort === sortKey;
  const nextDir = active && dir === "asc" ? "desc" : "asc";
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v && k !== "sort" && k !== "dir" && k !== "page" && k !== "pesan" && k !== "galat") qs.set(k, v);
  }
  qs.set("sort", sortKey);
  qs.set("dir", nextDir);
  return (
    <th className={`px-3 py-2 font-semibold whitespace-nowrap ${className}`}>
      <Link
        href={`${basePath}?${qs.toString()}`}
        className={`inline-flex items-center gap-1 hover:text-blue-800 ${active ? "font-bold text-blue-800" : ""}`}
        title={`Sortir ${label}`}
      >
        {label}
        <span aria-hidden>{active ? (dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </Link>
    </th>
  );
}

export function sortRows<T>(
  rows: T[],
  sort: string,
  dir: string,
  value: (row: T, key: string) => string | number,
): T[] {
  return [...rows].sort((a, b) => {
    const va = value(a, sort);
    const vb = value(b, sort);
    const cmp =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb), "id", { numeric: true });
    return dir === "desc" ? -cmp : cmp;
  });
}
