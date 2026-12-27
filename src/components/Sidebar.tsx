"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/actions-auth";
import type { Level } from "@/lib/rbac";

// Simbol menu (aturan tetap 2026-12-14): tiap menu bersimbol yang mewakili
// maknanya, bukan ubin huruf singkatan / glyph tak jelas — saat menu diciutkan
// hanya simbol yang tampil dan harus tetap dikenali. SVG inline gaya Lucide
// (viewBox 24, stroke 2, ujung membulat) karena lucide-react belum jadi
// dependensi; set ikon sama dengan pemetaan baku antar aplikasi Rancang Alur.
type IconName =
  | "layout-dashboard"
  | "list-checks"
  | "clipboard-list"
  | "factory"
  | "package"
  | "receipt"
  | "calculator"
  | "bar-chart-3"
  | "database"
  | "workflow"
  | "network"
  | "settings"
  | "sliders-horizontal"
  | "users"
  | "shield-check"
  | "key-round"
  | "log-out"
  | "menu"
  | "x"
  | "chevrons-left"
  | "chevrons-right"
  | "layers"
  | "hourglass"
  | "pen-tool"
  | "printer"
  | "sparkles"
  | "circle-dot"
  | "package-check"
  | "truck"
  | "history"
  | "briefcase"
  | "slice"
  | "clipboard-check"
  | "wrench"
  | "download"
  | "copy";

const ICON_PATHS: Record<IconName, ReactNode> = {
  "layout-dashboard": (
    <>
      <rect width="7" height="9" x="3" y="3" rx="1" />
      <rect width="7" height="5" x="14" y="3" rx="1" />
      <rect width="7" height="9" x="14" y="12" rx="1" />
      <rect width="7" height="5" x="3" y="16" rx="1" />
    </>
  ),
  "list-checks": (
    <>
      <path d="M3 17l2 2 4-4" />
      <path d="M3 7l2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </>
  ),
  "clipboard-list": (
    <>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </>
  ),
  factory: (
    <>
      <path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M17 18h1" />
      <path d="M12 18h1" />
      <path d="M7 18h1" />
    </>
  ),
  package: (
    <>
      <path d="m7.5 4.27 9 5.15" />
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </>
  ),
  receipt: (
    <>
      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
      <path d="M14 8H8" />
      <path d="M16 12H8" />
      <path d="M13 16H8" />
    </>
  ),
  calculator: (
    <>
      <rect width="16" height="20" x="4" y="2" rx="2" />
      <line x1="8" x2="16" y1="6" y2="6" />
      <line x1="16" x2="16" y1="14" y2="18" />
      <path d="M16 10h.01" />
      <path d="M12 10h.01" />
      <path d="M8 10h.01" />
      <path d="M12 14h.01" />
      <path d="M8 14h.01" />
      <path d="M12 18h.01" />
      <path d="M8 18h.01" />
    </>
  ),
  "bar-chart-3": (
    <>
      <path d="M3 3v18h18" />
      <path d="M18 17V9" />
      <path d="M13 17V5" />
      <path d="M8 17v-3" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M3 5v14a9 3 0 0 0 18 0V5" />
      <path d="M3 12a9 3 0 0 0 18 0" />
    </>
  ),
  workflow: (
    <>
      <rect width="8" height="8" x="3" y="3" rx="2" />
      <path d="M7 11v4a2 2 0 0 0 2 2h4" />
      <rect width="8" height="8" x="13" y="13" rx="2" />
    </>
  ),
  network: (
    <>
      <rect x="9" y="2" width="6" height="6" rx="1" />
      <rect x="2" y="16" width="6" height="6" rx="1" />
      <rect x="16" y="16" width="6" height="6" rx="1" />
      <path d="M12 8v4" />
      <path d="M5 16v-2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "sliders-horizontal": (
    <>
      <line x1="21" x2="14" y1="4" y2="4" />
      <line x1="10" x2="3" y1="4" y2="4" />
      <line x1="21" x2="12" y1="12" y2="12" />
      <line x1="8" x2="3" y1="12" y2="12" />
      <line x1="21" x2="16" y1="20" y2="20" />
      <line x1="12" x2="3" y1="20" y2="20" />
      <line x1="14" x2="14" y1="2" y2="6" />
      <line x1="8" x2="8" y1="10" y2="14" />
      <line x1="16" x2="16" y1="18" y2="22" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  "shield-check": (
    <>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  "key-round": (
    <>
      <path d="M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4Z" />
      <circle cx="16.5" cy="7.5" r=".5" />
    </>
  ),
  "log-out": (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" x2="9" y1="12" y2="12" />
    </>
  ),
  menu: (
    <>
      <line x1="4" x2="20" y1="6" y2="6" />
      <line x1="4" x2="20" y1="12" y2="12" />
      <line x1="4" x2="20" y1="18" y2="18" />
    </>
  ),
  x: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
  "chevrons-left": (
    <>
      <path d="m11 17-5-5 5-5" />
      <path d="m18 17-5-5 5-5" />
    </>
  ),
  layers: (
    <>
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </>
  ),
  hourglass: (
    <>
      <path d="M5 22h14" /><path d="M5 2h14" />
      <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
      <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
    </>
  ),
  "pen-tool": (
    <>
      <path d="m12 19 7-7 3 3-7 7-3-3z" /><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
      <path d="m2 2 7.586 7.586" /><circle cx="11" cy="11" r="2" />
    </>
  ),
  printer: (
    <>
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" />
      <rect x="6" y="14" width="12" height="8" rx="1" />
    </>
  ),
  sparkles: (
    <>
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
      <path d="M20 3v4" /><path d="M22 5h-4" />
    </>
  ),
  "circle-dot": (
    <>
      <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="1" />
    </>
  ),
  "package-check": (
    <>
      <path d="M16 16h6" /><path d="M19 13v6" />
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14" />
      <path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" />
    </>
  ),
  truck: (
    <>
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18h-5" /><path d="M15 8h4l3 5v4a1 1 0 0 1-1 1h-2" />
      <circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" /><path d="M12 7v5l4 2" />
    </>
  ),
  briefcase: (
    <>
      <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
      <rect width="20" height="14" x="2" y="6" rx="2" />
    </>
  ),
  "clipboard-check": (
    <>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </>
  ),
  wrench: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
  ),
  download: (
    <>
      <path d="M12 3v10" />
      <path d="m7 9 5 5 5-5" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </>
  ),
  copy: (
    <>
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  slice: (
    <>
      <path d="m8 14-6 6h9v-3" />
      <path d="M18.37 3.63 8 14l3 3L21.37 6.63a2.12 2.12 0 1 0-3-3Z" />
    </>
  ),
  "chevrons-right": (
    <>
      <path d="m6 17 5-5-5-5" />
      <path d="m13 17 5-5-5-5" />
    </>
  ),
};

function MenuIcon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      data-icon={name}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

type NavChild = { href: string; label: string; icon: IconName; fullAccessOnly?: boolean };
/** module = nama modul di matriks hak akses; menu level "none" tidak tampil. */
type NavItem = { href: string; label: string; icon: IconName; module: string; children?: NavChild[] };

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "layout-dashboard", module: "Dashboard" },
  { href: "/po", label: "Pesanan (PO)", icon: "clipboard-list", module: "Pesanan (PO)" },
  // Modul matriks tetap "Bahan" — label menu BOM dan Stock (2026-12-24).
  // Sub-menu (2026-12-25): Bill Of Material (antrean konfirmasi BOM),
  // Daftar Bahan (stok By Bahan/By Vendor), Perlengkapan Cetak (peralatan).
  {
    href: "/bahan",
    label: "BOM dan Stock",
    icon: "layers",
    module: "Bahan",
    children: [
      { href: "/bahan", label: "Bill Of Material", icon: "clipboard-check" },
      { href: "/bahan/daftar", label: "Daftar Bahan", icon: "copy" },
      { href: "/bahan/perlengkapan-cetak", label: "Perlengkapan Cetak", icon: "slice" },
    ],
  },
  {
    href: "/antrean",
    label: "Antrean Produksi",
    icon: "list-checks",
    module: "Antrean",
    children: [
      { href: "/antrean/menunggu-bahan", label: "Menunggu Bahan", icon: "hourglass" },
      { href: "/antrean/desain", label: "Desain & SPK", icon: "pen-tool" },
      { href: "/antrean/cetak", label: "Cetak", icon: "printer" },
      { href: "/antrean/finishing", label: "Finishing", icon: "sparkles" },
      { href: "/antrean/pond", label: "Pond", icon: "circle-dot" },
      { href: "/antrean/perakitan", label: "Perakitan", icon: "wrench" },
      { href: "/antrean/qc-packing", label: "QC & Packing", icon: "package-check" },
      { href: "/antrean/pengiriman", label: "Pengiriman", icon: "truck" },
    ],
  },
  {
    href: "/vendor",
    label: "Vendor",
    icon: "factory",
    module: "Vendor",
    children: [
      { href: "/vendor/aktif", label: "Vendor Aktif", icon: "briefcase" },
      { href: "/vendor/history", label: "History", icon: "history" },
    ],
  },
  { href: "/invoice", label: "Invoice Vendor", icon: "receipt", module: "Invoice" },
  { href: "/hpp", label: "Register HPP", icon: "calculator", module: "HPP" },
  { href: "/laporan", label: "Laporan", icon: "bar-chart-3", module: "Laporan" },
  {
    href: "/master",
    label: "Data Master",
    icon: "database",
    module: "Data Master",
    children: [
      { href: "/master", label: "Ringkasan", icon: "layout-dashboard" },
      { href: "/master/vendor", label: "Vendor", icon: "factory" },
      { href: "/master/proses", label: "Jenis Proses", icon: "workflow" },
      { href: "/master/bahan", label: "Bahan", icon: "package" },
      { href: "/master/perlengkapan-cetak", label: "Perlengkapan Cetak", icon: "slice" },
    ],
  },
  {
    // Pengaturan = menu berpanah + sub-menu (aturan tetap 2026-12-14).
    href: "/pengaturan",
    label: "Pengaturan",
    icon: "settings",
    module: "Pengaturan",
    children: [
      { href: "/pengaturan", label: "Ringkasan", icon: "sliders-horizontal" },
      { href: "/pengaturan/pengguna", label: "Pengguna", icon: "users" },
      { href: "/pengaturan/hak-akses", label: "Hak Akses", icon: "shield-check" },
      { href: "/pengaturan/keamanan", label: "Keamanan", icon: "key-round" },
      // Backup & Pulihkan hanya Owner / Admin / Konsultan Sistem (server juga menolak role lain).
      { href: "/pengaturan/backup", label: "Backup & Pulihkan", icon: "download", fullAccessOnly: true },
    ],
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export default function Sidebar({
  userName,
  userRole,
  levels,
}: {
  userName: string;
  userRole: string;
  levels: Record<string, Level>;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // Menu berpanah: seluruh baris = tombol buka/tutup. Default: menu yang
  // memuat halaman aktif terbuka; klik manual menang sampai pindah halaman.
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({});
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setOpenOverride({});
  }

  const nav = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 pt-5 pb-4">
        <img
          src="/logo-operationku.png"
          alt="Logo OperationKu"
          className="h-10 w-10 shrink-0 rounded-xl bg-white object-contain p-1"
        />
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-white">OperationKu</p>
            <p className="truncate text-xs text-blue-200">IKN — Percetakan Box</p>
          </div>
        )}
      </div>
      {!collapsed ? (
        <div className="px-4 pb-3">
          <div className="rounded-xl border border-blue-800/60 bg-blue-950/70 px-3 py-2">
            <p className="truncate text-xs font-semibold text-blue-100">
              Masuk sebagai: {userName}
            </p>
            <p className="truncate text-[11px] text-blue-200/80">{userRole}</p>
            <div className="mt-2 flex gap-2">
              <Link
                href="/pengaturan/keamanan"
                onClick={() => setMobileOpen(false)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-900/70 px-2 py-1.5 text-[11px] font-semibold text-blue-100 hover:bg-blue-800 hover:text-white"
              >
                <MenuIcon name="key-round" className="h-3.5 w-3.5" />
                Kata sandi
              </Link>
              <form action={logoutAction} className="flex-1">
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-900/70 px-2 py-1.5 text-[11px] font-semibold text-blue-100 hover:bg-blue-800 hover:text-white"
                >
                  <MenuIcon name="log-out" className="h-3.5 w-3.5" />
                  Keluar
                </button>
              </form>
            </div>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-blue-200/80">Internal saja. Vendor tidak punya akses.</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 px-2 pb-3">
          <Link
            href="/pengaturan/keamanan"
            title={`${userName} (${userRole}) — ganti kata sandi`}
            aria-label="Ganti kata sandi"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-blue-100 hover:bg-blue-900/60 hover:text-white"
          >
            <MenuIcon name="key-round" />
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              title="Keluar"
              aria-label="Keluar"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-blue-100 hover:bg-blue-900/60 hover:text-white"
            >
              <MenuIcon name="log-out" />
            </button>
          </form>
        </div>
      )}
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Menu utama">
        {NAV.filter((n) => (levels[n.module] ?? "none") !== "none").map((n) => {
          const active = isActive(pathname, n.href);
          const linkCls = `mt-1 flex items-center gap-3 rounded-xl py-2.5 text-sm font-semibold transition ${
            collapsed ? "justify-center px-0" : "px-3"
          } ${
            active ? "bg-blue-800 text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]" : "text-blue-100 hover:bg-blue-900/60 hover:text-white"
          }`;
          if (!n.children) {
            return (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setMobileOpen(false)}
                className={linkCls}
                title={collapsed ? n.label : undefined}
                aria-label={collapsed ? n.label : undefined}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                  <MenuIcon name={n.icon} />
                </span>
                {!collapsed && <span className="min-w-0 flex-1 truncate">{n.label}</span>}
              </Link>
            );
          }
          const children = n.children.filter(
            (c) => !c.fullAccessOnly || userRole === "Owner" || userRole === "Admin" || userRole === "Konsultan Sistem",
          );
          const childActive = children.some((c) => pathname === c.href || (c.href !== n.href && pathname.startsWith(c.href + "/")));
          const expanded = openOverride[n.href] ?? childActive;
          if (collapsed) {
            return (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setMobileOpen(false)}
                className={linkCls}
                title={n.label}
                aria-label={n.label}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                  <MenuIcon name={n.icon} />
                </span>
              </Link>
            );
          }
          return (
            <div key={n.href}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={expanded ? `Tutup sub-menu ${n.label}` : `Buka sub-menu ${n.label}`}
                onClick={() => setOpenOverride((prev) => ({ ...prev, [n.href]: !expanded }))}
                className={`mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-blue-900/60 ${
                  active ? "text-white" : "text-blue-100 hover:text-white"
                }`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                  <MenuIcon name={n.icon} />
                </span>
                <span className="min-w-0 flex-1 truncate">{n.label}</span>
                <span className="shrink-0 px-1 text-xs font-bold">{expanded ? "▾" : "▸"}</span>
              </button>
              {expanded && (
                <div className="ml-6 border-l border-blue-800/60 pl-2">
                  {children.map((c) => (
                    <Link
                      key={c.href}
                      href={c.href}
                      onClick={() => setMobileOpen(false)}
                      className={`mt-1 flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                        (pathname === c.href || (c.href !== n.href && pathname.startsWith(c.href + "/"))) ? "bg-blue-800 text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]" : "text-blue-100 hover:bg-blue-900/60 hover:text-white"
                      }`}
                    >
                      <MenuIcon name={c.icon} className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className="hidden border-t border-blue-900/60 p-3 lg:block">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Bentangkan menu" : undefined}
          aria-label={collapsed ? "Bentangkan menu" : "Ciutkan menu"}
          className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-blue-200 hover:bg-blue-900/60 hover:text-white ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <MenuIcon name={collapsed ? "chevrons-right" : "chevrons-left"} className="h-4 w-4 shrink-0" />
          {!collapsed && "Ciutkan menu"}
        </button>
      </div>
      {!collapsed && (
        <div className="border-t border-blue-900/60 px-4 pt-2 pb-4 text-center">
          <p className="text-[11px] font-semibold leading-tight tracking-wide text-blue-200">by</p>
          <div className="mx-auto mt-1 w-[70px] rounded-xl bg-white p-1">
            <img src="/logo-rancang-alur.png" alt="Rancang Alur" className="h-auto w-full" />
          </div>
          <p className="mt-1.5 text-[10px] font-medium leading-tight text-blue-200">Rancang Sistem Sesuai Alurmu</p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="sticky top-0 z-40 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Buka menu"
          className="rounded-xl border border-slate-200 px-3 py-2 text-slate-700"
        >
          <MenuIcon name="menu" />
        </button>
        <img src="/logo-operationku.png" alt="Logo OperationKu" className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain p-0.5" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold tracking-tight text-slate-900">OperationKu</p>
          <p className="truncate text-xs text-slate-500">IKN — Percetakan Box</p>
        </div>
        <span className="shrink-0 rounded-full bg-blue-800 px-3 py-1 text-xs font-semibold text-white">{userRole}</span>
      </div>

      <aside className={`fixed inset-y-0 left-0 z-40 hidden bg-gradient-to-b from-[#0a0f38] to-[#141a52] transition-all lg:block ${collapsed ? "w-20" : "w-64"}`} aria-label="Sidebar">
        {nav}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Tutup menu" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-[#0a0f38]/60" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-gradient-to-b from-[#0a0f38] to-[#141a52] shadow-2xl">
            <div className="flex justify-end p-2">
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Tutup" className="rounded-lg px-3 py-2 text-blue-200 hover:text-white">
                <MenuIcon name="x" />
              </button>
            </div>
            <div className="h-[calc(100%-3rem)]">{nav}</div>
          </aside>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden" aria-label="Navigasi cepat">
        {(
          [
            { href: "/", label: "Dashboard", icon: "layout-dashboard", module: "Dashboard" },
            { href: "/po", label: "Pesanan", icon: "clipboard-list", module: "Pesanan (PO)" },
            { href: "/bahan", label: "BOM", icon: "layers", module: "Bahan" },
            { href: "/antrean", label: "Antrean", icon: "list-checks", module: "Antrean" },
            { href: "/vendor", label: "Vendor", icon: "factory", module: "Vendor" },
            { href: "/hpp", label: "HPP", icon: "calculator", module: "HPP" },
          ] as { href: string; label: string; icon: IconName; module: string }[]
        )
          .filter((n) => (levels[n.module] ?? "none") !== "none")
          .map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-center text-[11px] font-semibold ${isActive(pathname, n.href) ? "text-blue-800" : "text-slate-400"}`}
          >
            <MenuIcon name={n.icon} className="h-5 w-5" />
            {n.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
