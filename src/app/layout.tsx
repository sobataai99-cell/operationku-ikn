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
  const pathname = (await headers()).get("x-pathname") ?? "";
  const isPo = pathname === "/po" || pathname.startsWith("/po/");
  // Lebar wadah (Amir 2026-12-25): full ternyata tidak enak. Pesanan
  // (PO) sedikit di bawah full — maks 1360px supaya kolom Tahapan
  // Terakhir lega dan label Selesai tidak terpotong. Halaman lain
  // kembali ke ukuran semula tetapi sedikit lebih besar: max-w-7xl
  // (1280px, semula max-w-6xl 1152px). Padding sisi 22px PC / 12px
  // HP; di HP lebar maks tidak mengikat, tampilan sama seperti semula.
  const widthCls = isPo ? "max-w-[1360px]" : "max-w-7xl";
  return (
    <>
      <Suspense fallback={<SidebarSkeleton />}>
        <SidebarLoader />
      </Suspense>
      <div className="pb-16 lg:pb-0 lg:pl-64">
        <main className={`mx-auto w-full px-3 pt-3.5 pb-8 sm:px-[22px] sm:pt-5 sm:pb-10 ${widthCls}`}>{children}</main>
        <footer className={`print:hidden mx-auto w-full px-3 pb-8 text-xs leading-relaxed text-slate-400 sm:px-[22px] ${widthCls}`}>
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
