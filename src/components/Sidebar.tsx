"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Dashboard", icon: "▦" },
  { href: "/po", label: "Pesanan (PO)", icon: "▤" },
  { href: "/vendor", label: "Vendor", icon: "◈" },
  { href: "/bahan", label: "Bahan & Titipan", icon: "▧" },
  { href: "/invoice", label: "Invoice Vendor", icon: "₍₎" },
  { href: "/hpp", label: "Register HPP", icon: "∑" },
  { href: "/laporan", label: "Laporan", icon: "▦" },
  { href: "/master", label: "Data Master", icon: "⚙" },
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
            <p className="truncate text-xs text-blue-300">IKN — Percetakan Box</p>
          </div>
        )}
      </div>
      {!collapsed && (
        <div className="px-4 pb-3">
          <p className="rounded-xl border border-blue-700/60 bg-blue-900/60 px-3 py-2 text-xs font-semibold text-blue-100">
            Masuk sebagai: Koordinator Produksi
          </p>
          <p className="mt-1.5 text-[11px] leading-snug text-blue-300/80">Internal saja. Vendor tidak punya akses.</p>
        </div>
      )}
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Menu utama">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setMobileOpen(false)}
            className={`mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
              isActive(pathname, n.href) ? "bg-blue-700 text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]" : "text-blue-100 hover:bg-blue-800/60 hover:text-white"
            }`}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center text-base">{n.icon}</span>
            {!collapsed && <span className="min-w-0 flex-1 truncate">{n.label}</span>}
          </Link>
        ))}
      </nav>
      <div className="hidden border-t border-blue-800/60 p-3 lg:block">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-blue-200 hover:bg-blue-800/60 hover:text-white"
        >
          {collapsed ? "»" : "« Ciutkan menu"}
        </button>
      </div>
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
        <span className="shrink-0 rounded-full bg-blue-700 px-3 py-1 text-xs font-semibold text-white">Koordinator</span>
      </div>

      <aside className={`fixed inset-y-0 left-0 z-40 hidden bg-gradient-to-b from-[#16215c] to-[#1e2f7a] transition-all lg:block ${collapsed ? "w-20" : "w-64"}`} aria-label="Sidebar">
        {nav}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Tutup menu" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-[#16215c]/60" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-gradient-to-b from-[#16215c] to-[#1e2f7a] shadow-2xl">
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
            className={`flex-1 px-1 py-2.5 text-center text-[11px] font-semibold ${isActive(pathname, n.href) ? "text-blue-700" : "text-slate-400"}`}
          >
            {n.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
