# Deploy Checklist — OperationKu IKN

Status awal (2026-12-05): kode selesai dibangun lokal, `npm run build`
berhasil. Repo GitHub dan proyek Neon sudah dibuat agen utama.

## Sudah selesai

- [x] Repo GitHub: `sobataai99-cell/operationku-ikn` (publik, kosong saat dibuat)
- [x] Proyek Neon: `operationku-ikn-db` (ID sweet-violet-55550552, Singapore
      aws-ap-southeast-1, Postgres 18, database `neondb`)
- [x] Kode aplikasi lengkap (10 menu) + migrasi Drizzle 0000 + seed
- [x] `npm run build` berhasil, `tsc` bersih
- [x] Logika average diuji (`npm run db:verify`)

## Masih harus dilakukan agen utama

- [ ] Ambil DATABASE_URL (pooled) dari tab konsol Neon yang dibiarkan
      terbuka, isi ke `.env.local` (ganti placeholder). Jangan commit.
- [ ] `npx drizzle-kit migrate` — lalu **periksa tabel benar-benar ada**
      di Neon (migrate bisa keluar kode 0 tanpa membuat tabel dengan
      driver HTTP). Kalau belum ada, terapkan migrasi manual lewat
      HTTP driver + baris jurnal drizzle.
- [ ] `npm run db:seed` — periksa jumlah baris: 19 proses, 34 vendor,
      66 hubungan proses-vendor, 3 bahan, 3 PO, 12 tahap, 7 invoice.
      Periksa Duplek 350gr: stok 500 lembar, rata-rata Rp150.
- [ ] Push snapshot ke GitHub (hanya file teks UTF-8; `favicon.ico`
      terpisah lewat browser). Riwayat Git lokal tidak ikut ter-push.
- [ ] Buat proyek Vercel `operationku-ikn`, set `DATABASE_URL` sebagai
      env production + preview, deploy, verifikasi
      https://operationku-ikn.vercel.app (dashboard, /po, /vendor,
      /bahan, /hpp).
- [ ] Minta dari IKN: contoh file export Kledo, subdomain Kledo,
      contoh 1 PO nyata + konversi bahan — untuk sinkron API Kledo.

## Yang belum diklaim

- Sinkron API Kledo BELUM jalan (menunggu subdomain + token).
- Semua PO/invoice/angka di aplikasi adalah data contoh awal dari
  blueprint, bukan data asli IKN.
