-- Satu pengguna bisa beberapa role/jabatan (Amir 2026-12-27).
-- users.role tetap role utama; user_roles daftar lengkapnya.
CREATE TABLE IF NOT EXISTS user_roles (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  role text NOT NULL,
  CONSTRAINT user_roles_user_role_unique UNIQUE (user_id, role)
);
INSERT INTO user_roles (user_id, role)
SELECT id, role FROM users
ON CONFLICT (user_id, role) DO NOTHING;
