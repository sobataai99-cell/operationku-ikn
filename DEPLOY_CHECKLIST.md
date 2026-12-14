# Deploy Checklist — OperationKu IKN

Status (2026-12-05, 17:43 WIB): **LIVE di https://operationku-ikn.vercel.app** —
deployment produksi pertama dpl_AoV23kpvkQHgZKo82brkrWFa7Zba READY, terverifikasi
(dashboard 2 PO berjalan, Duplek 350gr 500 lembar @ Rp150 = Rp75.000,
HPP PO-2026-001 Rp1.950.000, semua menu HTTP 200).

## Sudah selesai

- [x] Repo GitHub: `sobataai99-cell/operationku-ikn` (publik, kosong saat dibuat)
- [x] Proyek Neon: `operationku-ikn-db` (ID sweet-violet-55550552, Singapore
      aws-ap-southeast-1, Postgres 18, database `neondb`)
- [x] Kode aplikasi lengkap (10 menu) + migrasi Drizzle 0000 + seed
- [x] `npm run build` berhasil, `tsc` bersih
- [x] Logika average diuji (`npm run db:verify`)

## Sudah selesai (lanjutan, 2026-12-05)

- [x] DATABASE_URL (pooled) di `.env.local` (tidak di-commit).
- [x] Migrasi diterapkan manual lewat HTTP driver + jurnal drizzle
      (drizzle-kit migrate keluar kode 0 tanpa membuat tabel); 14 tabel
      terverifikasi ada.
- [x] Seed terverifikasi: 19 proses, 34 vendor, 66 hubungan, 3 bahan,
      3 PO, 12 tahap, 7 invoice; Duplek 350gr stok 500 @ Rp150.
- [x] Push snapshot ke GitHub: 43 file, commit 81ac316; favicon.ico
      (14,7 KB) lewat browser, commit 34a63d3 — repo lengkap 44 file.
- [x] Repo operationku-ikn ditambahkan ke instalasi aplikasi GitHub
      Vercel (kini 2 repo terpilih bersama lamarin-inpack).
- [x] Proyek Vercel `operationku-ikn` (prj_niP8jVZUDklgdfevAStDEgcwFwMO),
      DATABASE_URL sebagai env sensitive production + preview,
      deployment pertama READY, alias operationku-ikn.vercel.app.

## Sidebar: Pengaturan berpanah + simbol menu (2026-12-14)

- [x] Aturan tetap Pengaturan = menu + sub-menu: Pengaturan menjadi menu
      berpanah (▸ tertutup / ▾ terbuka, seluruh baris tombol toggle, klik
      saat terbuka menutup termasuk menu aktif, pindah halaman me-reset
      toggle); halaman /pengaturan menjadi sub-menu pertama "Ringkasan".
      OperationKu belum punya login/role sungguhan (peran masih teks statis
      "Koordinator Produksi"), jadi tidak ada visibilitas per role yang
      berubah.
- [x] Aturan tetap simbol menu: glyph unicode lama (▦ ▤ ◈ ▧ ₍₎ ∑ ⚙ ⚿)
      diganti SVG inline gaya Lucide (lucide-react belum jadi dependensi):
      Dashboard=LayoutDashboard, Pesanan (PO)=ClipboardList,
      Vendor=Factory, Bahan & Titipan=Package, Invoice Vendor=Receipt,
      Register HPP=Calculator, Laporan=BarChart3, Data Master=Database
      (Ringkasan=LayoutDashboard, Vendor=Factory, Jenis Proses=Workflow,
      Hubungan Vendor–Proses=Network), Pengaturan=Settings
      (Ringkasan=SlidersHorizontal). Keadaan ciut: simbol tampil jelas +
      title/aria-label nama menu. Struktur Data Master > Jenis Proses
      tidak diubah.
- [x] Verifikasi lokal: tsc bersih, npm run build bersih, uji HTTP sidebar
      (Pengaturan tertutup default di halaman non-pengaturan, terbuka
      default di /pengaturan, simbol tampil, glyph lama hilang, regresi
      semua menu 200). SHA commit push ini dicatat di sync record
      operationku-ikn.muse-github-snapshot-sync.json.

## Masih harus dilakukan agen utama

- [ ] Minta dari IKN: contoh file export Kledo, subdomain Kledo,
      contoh 1 PO nyata + konversi bahan — untuk sinkron API Kledo.

## Yang belum diklaim

- Sinkron API Kledo BELUM jalan (menunggu subdomain + token).
- Semua PO/invoice/angka di aplikasi adalah data contoh awal dari
  blueprint, bukan data asli IKN.
