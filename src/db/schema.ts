import { integer, pgTable, serial, text, timestamp, boolean, unique } from "drizzle-orm/pg-core";

/**
 * OperationKu — skema Postgres (Neon, region Singapore).
 * Perusahaan pertama: IKN (percetakan box). Satu perusahaan = satu database.
 * Uang disimpan sebagai integer rupiah. Tanggal disimpan sebagai teks
 * YYYY-MM-DD supaya gampang diisi dari formulir dan dihitung selisih harinya.
 *
 * Status PO: berjalan | selesai | terkirim
 * Status tahap: dikirim | diterima | dikerjakan | selesai | lanjut
 *   (Dikirim / Diterima vendor / Sedang dikerjakan / Selesai /
 *    Dikirim ke tahap berikutnya)
 * Status invoice: belum | lunas
 */

export const companies = pgTable("companies", {
  id: text("id").primaryKey(), // "IKN"
  name: text("name").notNull(),
  domain: text("domain").notNull().default(""), // operationku-ikn.vercel.app
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const processes = pgTable("processes", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(), // mis. "Cetak", "Pond"
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const vendors = pgTable("vendors", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(), // mis. "Dasa AOP"
  contact: text("contact").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Hubungan vendor <-> jenis proses yang bisa ia kerjakan. */
export const vendorProcesses = pgTable("vendor_processes", {
  id: serial("id").primaryKey(),
  vendorId: integer("vendor_id")
    .notNull()
    .references(() => vendors.id),
  processId: integer("process_id")
    .notNull()
    .references(() => processes.id),
  starred: boolean("starred").notNull().default(false), // penanda bintang 5
});

export const materials = pgTable("materials", {
  id: serial("id").primaryKey(),
  sku: text("sku").notNull().unique(), // mis. "DUPLEK-350"
  name: text("name").notNull(), // mis. "Duplek 350gr"
  unit: text("unit").notNull().default("lembar"),
  /** Stok saat ini (satuan di atas). */
  qtyOnHand: integer("qty_on_hand").notNull().default(0),
  /** Harga rata-rata tertimbang per satuan (rupiah). Lihat src/lib/average.ts. */
  avgCost: integer("avg_cost").notNull().default(0),
  /** Nilai stok = qtyOnHand * avgCost. */
  totalValue: integer("total_value").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Riwayat masuk / pakai bahan — jejak audit sistem average. */
export const materialMovements = pgTable("material_movements", {
  id: serial("id").primaryKey(),
  materialId: integer("material_id")
    .notNull()
    .references(() => materials.id),
  type: text("type").notNull(), // masuk | pakai
  qty: integer("qty").notNull(),
  /** Harga per satuan pada transaksi ini (untuk masuk = harga beli). */
  unitCost: integer("unit_cost").notNull().default(0),
  avgBefore: integer("avg_before").notNull().default(0),
  avgAfter: integer("avg_after").notNull().default(0),
  qtyBefore: integer("qty_before").notNull().default(0),
  qtyAfter: integer("qty_after").notNull().default(0),
  poId: text("po_id"),
  vendorId: integer("vendor_id"),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Bahan yang dititipkan ke vendor (biasanya vendor awal / vendor cetak). */
export const consignments = pgTable("consignments", {
  id: serial("id").primaryKey(),
  materialId: integer("material_id")
    .notNull()
    .references(() => materials.id),
  vendorId: integer("vendor_id")
    .notNull()
    .references(() => vendors.id),
  qtyTitip: integer("qty_titip").notNull(),
  qtyTerpakai: integer("qty_terpakai").notNull().default(0),
  date: text("date").notNull().default(""), // YYYY-MM-DD
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const pos = pgTable("pos", {
  id: text("id").primaryKey(), // mis. PO-2026-001
  kledoNo: text("kledo_no").notNull().default(""), // nomor PO dari Kledo
  customer: text("customer").notNull(),
  product: text("product").notNull(),
  qty: integer("qty").notNull(),
  unit: text("unit").notNull().default("box"),
  poDate: text("po_date").notNull().default(""), // YYYY-MM-DD
  dueDate: text("due_date").notNull().default(""),
  shipDate: text("ship_date").notNull().default(""),
  status: text("status").notNull().default("berjalan"), // berjalan | selesai | terkirim
  notes: text("notes").notNull().default(""),
  isExample: boolean("is_example").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Satu tahap produksi dalam satu PO. Urutan custom per PO. */
export const poStages = pgTable("po_stages", {
  id: serial("id").primaryKey(),
  poId: text("po_id")
    .notNull()
    .references(() => pos.id),
  seq: integer("seq").notNull(), // 1, 2, 3, ...
  processId: integer("process_id")
    .notNull()
    .references(() => processes.id),
  vendorId: integer("vendor_id")
    .notNull()
    .references(() => vendors.id),
  status: text("status").notNull().default("dikirim"), // dikirim | diterima | dikerjakan | selesai | lanjut
  dateIn: text("date_in").notNull().default(""), // tanggal masuk ke vendor
  dateOut: text("date_out").notNull().default(""), // tanggal selesai
  qtyIn: integer("qty_in").notNull().default(0),
  qtyDone: integer("qty_done").notNull().default(0),
  qtyReject: integer("qty_reject").notNull().default(0),
  note: text("note").notNull().default(""),
  vendorNote: text("vendor_note").notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Pemakaian bahan untuk satu PO (biaya = qty x avg_cost saat dipakai). */
export const materialUsages = pgTable("material_usages", {
  id: serial("id").primaryKey(),
  poId: text("po_id")
    .notNull()
    .references(() => pos.id),
  materialId: integer("material_id")
    .notNull()
    .references(() => materials.id),
  vendorId: integer("vendor_id"),
  qty: integer("qty").notNull(),
  /** Snapshot avg_cost bahan saat dipakai — inilah yang masuk Register HPP. */
  unitCost: integer("unit_cost").notNull(),
  totalCost: integer("total_cost").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const vendorInvoices = pgTable("vendor_invoices", {
  id: serial("id").primaryKey(),
  invoiceNo: text("invoice_no").notNull(),
  vendorId: integer("vendor_id")
    .notNull()
    .references(() => vendors.id),
  poId: text("po_id")
    .notNull()
    .references(() => pos.id),
  stageId: integer("stage_id"),
  date: text("date").notNull().default(""), // YYYY-MM-DD
  amount: integer("amount").notNull(), // rupiah
  status: text("status").notNull().default("belum"), // belum | lunas
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Register HPP per PO: ongkir & biaya lain (dipisah, opsional). */
export const hppRegisters = pgTable("hpp_registers", {
  poId: text("po_id")
    .primaryKey()
    .references(() => pos.id),
  shippingCost: integer("shipping_cost").notNull().default(0),
  otherCost: integer("other_cost").notNull().default(0),
  note: text("note").notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Pengaturan sambungan Kledo (tanpa menyimpan token mentah di sini). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const activityLog = pgTable("activity_log", {
  id: serial("id").primaryKey(),
  poId: text("po_id").notNull().default(""),
  actor: text("actor").notNull().default("Koordinator"),
  action: text("action").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/* ── Login & hak akses per SDM (tahap 1 swimlane, pola ERP) ─────────────
 * Satu perusahaan = satu database, jadi tanpa company_id.
 * Level hak akses: none | lihat | kelola | approve | penuh.
 * Modul = menu OperationKu (lihat src/lib/rbac.ts MODULES). */

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(), // mis. "Admin", "Purchasing"
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const permissions = pgTable(
  "permissions",
  {
    id: serial("id").primaryKey(),
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id),
    module: text("module").notNull(), // nama modul, mis. "Pesanan (PO)"
    level: text("level", {
      enum: ["none", "lihat", "kelola", "approve", "penuh"],
    })
      .notNull()
      .default("none"),
  },
  (t) => [unique("permissions_role_module_unique").on(t.roleId, t.module)],
);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(), // huruf kecil, mis. "okta"
  /** Hash bcrypt dari kata sandi (tidak pernah simpan kata sandi mentah). */
  passwordHash: text("password_hash").notNull(),
  /** Nama role — harus ada di tabel roles. */
  role: text("role").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const sessions = pgTable("sessions", {
  /** Token acak (cookie httpOnly "operationku-session"). */
  id: text("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
