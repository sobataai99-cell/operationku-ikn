# OperationKu — Produksi IKN (Percetakan Box)

Dashboard dan alat update produksi untuk perusahaan percetakan box.
OperationKu mengikuti satu pesanan dari PO masuk, pindah dari vendor ke
vendor, sampai barang dikirim — lengkap dengan lama pengerjaan di tiap
vendor, sisa bahan titipan, tagihan vendor, dan perhitungan HPP per pesanan.

Kledo tetap mengurus uang dan stok secara resmi. OperationKu melengkapinya
dari sudut produksi saja. Keduanya tidak saling menggantikan.

- Produk: `operationku.vercel.app`
- IKN (perusahaan pertama): `operationku-ikn.vercel.app`
- Repo GitHub: `sobataai99-cell/operationku-ikn`
- Proyek Neon: `operationku-ikn-db` (Singapore, Postgres 18, database `neondb`)

## Stack (cara Zettbos)

Next.js 16 + TypeScript + Tailwind 4 + Drizzle ORM + Neon Postgres
(Singapore). Tanpa login yang rumit — internal via link; vendor TIDAK
punya akses.

## Menjalankan lokal

```bash
npm install
npm run dev        # http://localhost:3000
```

## Database (Neon)

1. Buka komentar `DATABASE_URL` di `.env.local` dan isi dengan pooled
   connection string dari konsol Neon proyek `operationku-ikn-db`.
   Jangan commit file ini. Selama masih dikomentari, aplikasi memakai
   data contoh lokal (cepat); dengan URL placeholder aktif, halaman
   jadi lambat karena menunggu koneksi yang tidak ada.
2. Buat tabel (migrasi bernomor, bukan `push --force`):

```bash
npx drizzle-kit generate   # kalau skema berubah
npx drizzle-kit migrate
```

Catatan: `drizzle-kit migrate` kadang keluar kode 0 tanpa membuat tabel
(driver HTTP). Setelah migrate, **periksa tabel benar-benar ada** di
Neon; kalau belum, terapkan migrasi manual lewat HTTP driver + baris
jurnal drizzle (lihat `DEPLOY_CHECKLIST.md`).

3. Isi data awal:

```bash
npm run db:seed
```

Seed: 19 proses, 34 vendor, 66 hubungan proses-vendor, 3 bahan,
3 PO contoh lengkap dengan tahap, invoice, dan Register HPP.

4. Uji logika average (tanpa database):

```bash
npm run db:verify
```

## Sistem average bahan baku (WAJIB)

Per SKU, harga bahan memakai rata-rata tertimbang — lihat
`src/lib/average.ts`. Fungsi yang sama dipakai aplikasi dan seed.

Contoh (Duplek 350gr):

- Masuk 1.000 lembar @ Rp100 → stok 1.000, rata-rata Rp100
- Masuk lagi 1.000 lembar @ Rp200 → stok 2.000, rata-rata Rp150
- Dipakai 500 lembar → stok 1.500, rata-rata **tetap Rp150**, nilai Rp225.000

Biaya bahan di Register HPP = qty terpakai × rata-rata saat dipakai
(snapshot), supaya HPP PO lama tidak ikut berubah kalau harga naik.

## Menu

Dashboard, Pesanan (PO), Detail PO, Vendor, Bahan & Titipan, Invoice
Vendor, Register HPP, Laporan, Data Master, Pengaturan.

## Kledo — belum tersambung

Sinkron API Kledo **belum jalan**. Halaman Pengaturan menjelaskan 3
lapis (API → upload export Excel/CSV → input manual minimal) dan apa
yang masih menunggu: contoh file export Kledo, subdomain Kledo IKN,
dan contoh satu PO nyata beserta konversi bahannya.

## Data contoh

Semua PO, vendor, dan angka di aplikasi saat ini adalah **data contoh
awal dari blueprint**, bukan data asli IKN. Ganti dengan data asli saat
sinkron Kledo tersambung dan seed ulang sudah diverifikasi.
