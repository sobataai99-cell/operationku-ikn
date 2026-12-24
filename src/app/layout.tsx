import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import "./globals.css";
import SidebarLoader, { SidebarSkeleton } from "@/components/SidebarLoader";
import { getSessionUser } from "@/lib/auth";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "OperationKu — Produksi IKN (Percetakan Box)",
  description:
    "OperationKu: dashboard dan alat update produksi IKN — jejak PO antar vendor, bahan titipan, invoice vendor, dan Register HPP.",
};

/**
 * Kerangka halaman yang bergantung pada sesi login (pola ERP). Dijalankan di
 * dalam <Suspense> supaya shell statis tetap bisa diprerender saat build —
 * cookies() hanya boleh dibaca saat ada permintaan.
 * Belum masuk → hanya halaman /login yang tampil polos; halaman lain
 * dialihkan ke /login (proxy sudah mengalihkan yang tanpa cookie, di sini
 * sesi yang kedaluwarsa/nonaktif ikut tertangkap).
 */
async function Shell({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) {
    const pathname = (await headers()).get("x-pathname");
    if (pathname && pathname !== "/login") redirect("/login");
    return <main>{children}</main>;
  }
  return (
    <>
      <Suspense fallback={<SidebarSkeleton />}>
        <SidebarLoader />
      </Suspense>
      <div className="pb-16 lg:pb-0 lg:pl-64">
        {/* Wadah isi full selebar area kanan menu seperti pratinjau
            (Amir 2026-12-25 pilihan 1): tanpa lebar maksimum, padding
            sisi 22px PC / 12px HP persis .main pratinjau. */}
        <main className="w-full px-3 pt-3.5 pb-8 sm:px-[22px] sm:pt-5 sm:pb-10">{children}</main>
        <footer className="w-full px-3 pb-8 text-xs leading-relaxed text-slate-400 sm:px-[22px]">
          OperationKu untuk IKN (percetakan box). Kledo tetap mengurus uang dan stok secara resmi;
          OperationKu melengkapinya dari sudut produksi. Data contoh awal ditandai sebagai contoh —
          ganti dengan data asli IKN saat sinkron Kledo tersambung. Vendor tidak punya akses.
        </footer>
      </div>
    </>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-ivory text-slate-900">
        <Suspense fallback={<SidebarSkeleton />}>
          <Shell>{children}</Shell>
        </Suspense>
      </body>
    </html>
  );
}
