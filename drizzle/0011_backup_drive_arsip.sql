-- Backup Google Drive + riwayat backup + arsip gambar kerja
-- (Amir 2026-12-27). Aditif + idempoten: tabel/kolom baru saja,
-- tidak mengubah/menghapus data lama. Aman diterapkan sebelum kode
-- live berubah (kode lama mengabaikan tabel/kolom baru ini).
--
-- backup_history: satu baris = satu percobaan backup (PC / Drive /
--   otomatis terjadwal), berhasil maupun gagal, supaya riwayat di
--   Pengaturan → Backup jujur (gagal pun tercatat).
-- drive_connection: satu baris (id = 1) sambungan Google Drive
--   perusahaan. refresh_token_encrypted = token Google yang sudah
--   dienkripsi AES-256-GCM di server (kunci env BACKUP_ENCRYPTION_KEY),
--   TIDAK pernah mentah dan TIDAK ikut file backup.
-- gambar_kerja kolom arsip/hapus/ukuran: fondasi arsip gambar kerja
--   lama ke Drive + hapus isi base64 dari Neon dengan jejak siapa/
--   kapan/alasan (logika arsipnya menyusul, migrasi ini kolomnya saja).
CREATE TABLE IF NOT EXISTS backup_history (
  id serial PRIMARY KEY,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  oleh text NOT NULL DEFAULT '',
  jalur text NOT NULL CHECK (jalur IN ('pc', 'drive', 'otomatis')),
  hasil text NOT NULL CHECK (hasil IN ('berhasil', 'gagal')),
  nama_file text NOT NULL DEFAULT '',
  jumlah_baris integer NOT NULL DEFAULT 0,
  tujuan text NOT NULL DEFAULT '',
  pesan text NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS backup_history_dibuat_pada_idx
  ON backup_history (dibuat_pada DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS drive_connection (
  id integer PRIMARY KEY CHECK (id = 1),
  email text NOT NULL DEFAULT '',
  folder text NOT NULL DEFAULT '',
  folder_id text NOT NULL DEFAULT '',
  refresh_token_encrypted text NOT NULL DEFAULT '',
  jadwal_mode text NOT NULL DEFAULT 'mati'
    CHECK (jadwal_mode IN ('mati', 'harian', 'mingguan')),
  -- jadwal_hari: 0 = Minggu, 1 = Senin, ..., 6 = Sabtu (konvensi JS).
  -- Hanya dipakai jadwal mingguan. jadwal_jam: jam WIB 0-23.
  jadwal_hari integer NOT NULL DEFAULT 1 CHECK (jadwal_hari BETWEEN 0 AND 6),
  jadwal_jam integer NOT NULL DEFAULT 2 CHECK (jadwal_jam BETWEEN 0 AND 23),
  terhubung_pada timestamptz,
  oleh text NOT NULL DEFAULT ''
);
--> statement-breakpoint
-- Bentuk kolom gambar mengikuti skema src/db/schema.ts (pekerjaan
-- kompresi+arsip gambar): teks NOT NULL DEFAULT '', ukuran integer
-- byte (file gambar kerja maks 10 MB, jauh di bawah batas integer;
-- bigint tidak dipakai supaya tipe DB = tipe skema aplikasi).
ALTER TABLE gambar_kerja ADD COLUMN IF NOT EXISTS arsip_url text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE gambar_kerja ADD COLUMN IF NOT EXISTS arsip_pada timestamptz;
--> statement-breakpoint
ALTER TABLE gambar_kerja ADD COLUMN IF NOT EXISTS hapus_pada timestamptz;
--> statement-breakpoint
ALTER TABLE gambar_kerja ADD COLUMN IF NOT EXISTS hapus_oleh text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE gambar_kerja ADD COLUMN IF NOT EXISTS hapus_alasan text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE gambar_kerja ADD COLUMN IF NOT EXISTS ukuran_asli integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE gambar_kerja ADD COLUMN IF NOT EXISTS ukuran_tersimpan integer NOT NULL DEFAULT 0;
