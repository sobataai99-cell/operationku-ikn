import Link from "next/link";

/** Kepala kolom bisa sortir ▲▼ — header tabel 15px bold hitam (Amir 2026-12-25). */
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
    <th className={`px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap ${className}`}>
      <Link
        href={`${basePath}?${qs.toString()}`}
        className="inline-flex items-center gap-1 font-bold text-black hover:underline"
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
