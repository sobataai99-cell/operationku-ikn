-- Matriks hak akses disederhanakan jadi 3 level (Amir 2026-12-27):
-- Tidak bisa (none) / Lihat (lihat) / Kelola (kelola).
-- Level lama Approve dan Penuh tidak pernah dibedakan dari Kelola di
-- kode, jadi nilainya diubah menjadi Kelola; tidak ada yang kehilangan
-- akses. ACC tetap diatur jabatan, bukan level matriks.
-- Idempoten dan aman diterapkan sebelum kode baru live: kode lama pun
-- membaca "kelola" sebagai level yang boleh mengelola.
UPDATE permissions
SET level = 'kelola'
WHERE level IN ('approve', 'penuh');
