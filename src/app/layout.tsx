import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import SidebarLoader, { SidebarSkeleton } from "@/components/SidebarLoader";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "OperationKu — Produksi IKN (Percetakan Box)",
  description:
    "OperationKu: dashboard dan alat update produksi IKN — jejak PO antar vendor, bahan titipan, invoice vendor, dan Register HPP.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-ivory text-slate-900">
        <Suspense fallback={<SidebarSkeleton />}>
          <SidebarLoader />
        </Suspense>
        <div className="pb-16 lg:pb-0 lg:pl-64">
          <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
          <footer className="mx-auto w-full max-w-6xl px-4 pb-8 text-xs leading-relaxed text-slate-400 sm:px-6">
            OperationKu untuk IKN (percetakan box). Kledo tetap mengurus uang dan stok secara resmi;
            OperationKu melengkapinya dari sudut produksi. Data contoh awal ditandai sebagai contoh —
            ganti dengan data asli IKN saat sinkron Kledo tersambung. Vendor tidak punya akses.
          </footer>
        </div>
      </body>
    </html>
  );
}
