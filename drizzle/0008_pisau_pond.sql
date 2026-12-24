-- Pelacakan Pisau Pond (Amir 2026-12-25): pisau pond milik IKN sendiri,
-- berpindah-pindah antar vendor pond. Masuk daftar "Stok Bahan dan
-- Peralatan" sebagai sub-menu Pisau Pond di menu BOM dan Stock.
-- Tiap pisau punya SKU unik; posisi terakhir Gudang / Di Vendor pond;
-- tiap perpindahan tercatat riwayatnya. Aditif & idempoten.
CREATE TABLE IF NOT EXISTS pisau_pond (
  id serial PRIMARY KEY,
  sku text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT '',
  customer text NOT NULL DEFAULT '',
  size text NOT NULL DEFAULT '',
  condition text NOT NULL DEFAULT 'baik',
  vendor_id integer REFERENCES vendors(id),
  position_since timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL DEFAULT '',
  is_example boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pisau_pond_moves (
  id serial PRIMARY KEY,
  pisau_id integer NOT NULL REFERENCES pisau_pond(id),
  from_vendor_id integer REFERENCES vendors(id),
  to_vendor_id integer REFERENCES vendors(id),
  po_id text REFERENCES pos(id),
  stage_id integer,
  note text NOT NULL DEFAULT '',
  actor_name text NOT NULL DEFAULT '',
  actor_role text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE po_stages ADD COLUMN IF NOT EXISTS pisau_pond_id integer REFERENCES pisau_pond(id);
