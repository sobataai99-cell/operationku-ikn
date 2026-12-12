"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string; icon: string; children?: { href: string; label: string }[] };

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "▦" },
  { href: "/po", label: "Pesanan (PO)", icon: "▤" },
  { href: "/vendor", label: "Vendor", icon: "◈" },
  { href: "/bahan", label: "Bahan & Titipan", icon: "▧" },
  { href: "/invoice", label: "Invoice Vendor", icon: "₍₎" },
  { href: "/hpp", label: "Register HPP", icon: "∑" },
  { href: "/laporan", label: "Laporan", icon: "▦" },
  {
    href: "/master",
    label: "Data Master",
    icon: "⚙",
    children: [
      { href: "/master", label: "Ringkasan" },
      { href: "/master/vendor", label: "Vendor" },
      { href: "/master/proses", label: "Jenis Proses" },
      { href: "/master/hubungan", label: "Hubungan Vendor–Proses" },
    ],
  },
  { href: "/pengaturan", label: "Pengaturan", icon: "⚿" },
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
          const linkCls = `mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
            active ? "bg-blue-800 text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]" : "text-blue-100 hover:bg-blue-900/60 hover:text-white"
          }`;
          if (!n.children) {
            return (
              <Link key={n.href} href={n.href} onClick={() => setMobileOpen(false)} className={linkCls}>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center text-base">{n.icon}</span>
                {!collapsed && <span className="min-w-0 flex-1 truncate">{n.label}</span>}
              </Link>
            );
          }
          const childActive = n.children.some((c) => pathname === c.href);
          const expanded = openOverride[n.href] ?? childActive;
          if (collapsed) {
            return (
              <Link key={n.href} href={n.href} onClick={() => setMobileOpen(false)} className={linkCls}>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center text-base">{n.icon}</span>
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
                <span className="flex h-6 w-6 shrink-0 items-center justify-center text-base">{n.icon}</span>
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
                      className={`mt-1 block rounded-lg px-3 py-2 text-sm font-semibold transition ${
                        pathname === c.href ? "bg-blue-800 text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]" : "text-blue-100 hover:bg-blue-900/60 hover:text-white"
                      }`}
                    >
                      {c.label}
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
          className="w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-blue-200 hover:bg-blue-900/60 hover:text-white"
        >
          {collapsed ? "»" : "« Ciutkan menu"}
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
          className="rounded-xl border border-slate-200 px-3 py-2 text-base font-bold text-slate-700"
        >
          ☰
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
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Tutup" className="rounded-lg px-3 py-2 text-lg text-blue-200 hover:text-white">
                ✕
              </button>
            </div>
            <div className="h-[calc(100%-3rem)]">{nav}</div>
          </aside>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden" aria-label="Navigasi cepat">
        {[
          { href: "/", label: "Dashboard" },
          { href: "/po", label: "Pesanan" },
          { href: "/vendor", label: "Vendor" },
          { href: "/bahan", label: "Bahan" },
          { href: "/hpp", label: "HPP" },
        ].map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`flex-1 px-1 py-2.5 text-center text-[11px] font-semibold ${isActive(pathname, n.href) ? "text-blue-800" : "text-slate-400"}`}
          >
            {n.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
