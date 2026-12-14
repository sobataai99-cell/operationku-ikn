"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Simbol menu (aturan tetap 2026-12-14): tiap menu bersimbol yang mewakili
// maknanya, bukan ubin huruf singkatan / glyph tak jelas — saat menu diciutkan
// hanya simbol yang tampil dan harus tetap dikenali. SVG inline gaya Lucide
// (viewBox 24, stroke 2, ujung membulat) karena lucide-react belum jadi
// dependensi; set ikon sama dengan pemetaan baku antar aplikasi Rancang Alur.
type IconName =
  | "layout-dashboard"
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
  | "menu"
  | "x"
  | "chevrons-left"
  | "chevrons-right";

const ICON_PATHS: Record<IconName, ReactNode> = {
  "layout-dashboard": (
    <>
      <rect width="7" height="9" x="3" y="3" rx="1" />
      <rect width="7" height="5" x="14" y="3" rx="1" />
      <rect width="7" height="9" x="14" y="12" rx="1" />
      <rect width="7" height="5" x="3" y="16" rx="1" />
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

type NavChild = { href: string; label: string; icon: IconName };
type NavItem = { href: string; label: string; icon: IconName; children?: NavChild[] };

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "layout-dashboard" },
  { href: "/po", label: "Pesanan (PO)", icon: "clipboard-list" },
  { href: "/vendor", label: "Vendor", icon: "factory" },
  { href: "/bahan", label: "Bahan & Titipan", icon: "package" },
  { href: "/invoice", label: "Invoice Vendor", icon: "receipt" },
  { href: "/hpp", label: "Register HPP", icon: "calculator" },
  { href: "/laporan", label: "Laporan", icon: "bar-chart-3" },
  {
    href: "/master",
    label: "Data Master",
    icon: "database",
    children: [
      { href: "/master", label: "Ringkasan", icon: "layout-dashboard" },
      { href: "/master/vendor", label: "Vendor", icon: "factory" },
      { href: "/master/proses", label: "Jenis Proses", icon: "workflow" },
      { href: "/master/hubungan", label: "Hubungan Vendor–Proses", icon: "network" },
    ],
  },
  {
    // Pengaturan = menu berpanah + sub-menu (aturan tetap 2026-12-14), bukan
    // label bagian yang selalu terbuka. Halaman landing /pengaturan menjadi
    // item pertama sub-menu berlabel "Ringkasan".
    href: "/pengaturan",
    label: "Pengaturan",
    icon: "settings",
    children: [{ href: "/pengaturan", label: "Ringkasan", icon: "sliders-horizontal" }],
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export default function Sidebar() {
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
      {!collapsed && (
        <div className="px-4 pb-3">
          <p className="rounded-xl border border-blue-800/60 bg-blue-950/70 px-3 py-2 text-xs font-semibold text-blue-100">
            Masuk sebagai: Koordinator Produksi
          </p>
          <p className="mt-1.5 text-[11px] leading-snug text-blue-200/80">Internal saja. Vendor tidak punya akses.</p>
        </div>
      )}
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Menu utama">
        {NAV.map((n) => {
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
          const childActive = n.children.some((c) => pathname === c.href);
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
                  {n.children.map((c) => (
                    <Link
                      key={c.href}
                      href={c.href}
                      onClick={() => setMobileOpen(false)}
                      className={`mt-1 flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                        pathname === c.href ? "bg-blue-800 text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]" : "text-blue-100 hover:bg-blue-900/60 hover:text-white"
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
          <div className="mx-auto mt-1 w-[140px] rounded-xl bg-white p-1.5">
            <img src="/logo-rancang-alur.png" alt="Rancang Alur" className="h-auto w-full" />
          </div>
          <p className="mt-1.5 text-[11px] font-medium leading-tight text-blue-200">Rancang Sistem Sesuai Alurmu</p>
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
        <span className="shrink-0 rounded-full bg-blue-800 px-3 py-1 text-xs font-semibold text-white">Koordinator</span>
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
            { href: "/", label: "Dashboard", icon: "layout-dashboard" },
            { href: "/po", label: "Pesanan", icon: "clipboard-list" },
            { href: "/vendor", label: "Vendor", icon: "factory" },
            { href: "/bahan", label: "Bahan", icon: "package" },
            { href: "/hpp", label: "HPP", icon: "calculator" },
          ] as { href: string; label: string; icon: IconName }[]
        ).map((n) => (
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
