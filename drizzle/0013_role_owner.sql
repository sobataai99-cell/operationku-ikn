-- Role Owner (Amir 2026-12-27): pemilik usaha, Kelola semua menu,
-- baris matriks paling atas. Pengguna Owner belum ditunjuk, jadi
-- migrasi ini TIDAK membuat akun pengguna.
-- Idempoten: aman dijalankan ulang; level Owner ditegaskan Kelola.
INSERT INTO roles (name) VALUES ('Owner')
ON CONFLICT (name) DO NOTHING;
--> statement-breakpoint
INSERT INTO permissions (role_id, module, level)
SELECT r.id, m.module, 'kelola'
FROM roles r
CROSS JOIN (VALUES
  ('Dashboard'),
  ('Antrean'),
  ('Pesanan (PO)'),
  ('Vendor'),
  ('Bahan'),
  ('Invoice'),
  ('HPP'),
  ('Laporan'),
  ('Data Master'),
  ('Pengaturan')
) AS m(module)
WHERE r.name = 'Owner'
ON CONFLICT (role_id, module) DO UPDATE SET level = 'kelola';
