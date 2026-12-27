import { integer, pgTable, serial, text, timestamp, boolean, unique } from "drizzle-orm/pg-core";

/**
 * OperationKu — skema Postgres (Neon, region Singapore).
 * Perusahaan pertama: IKN (percetakan box). Satu perusahaan = satu database.
 * Uang disimpan sebagai integer rupiah. Tanggal disimpan sebagai teks
 * YYYY-MM-DD supaya gampang diisi dari formulir dan dihitung selisih harinya.
 *
 * Status PO: berjalan | selesai | terkirim
 * Status tahap: belum_vendor | dikirim | diterima | dikerjakan |
 *   selesai | lanjut (Belum ditentukan vendor sejak PO / Dikirim /
 *   Diterima vendor / Sedang dikerjakan / Selesai / Dikirim ke tahap
 *   berikutnya)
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
  /** Kelompok proses: cetak | finishing | pond | perakitan | lainnya
   * (2026-12-26). Kosong = diturunkan dari nama (pipeline.ts). */
  kelompok: text("kelompok").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const vendors = pgTable("vendors", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(), // mis. "Dasa AOP"
  // Kontak lama (satu kolom bebas); sejak 2026-12-23 dipecah jadi
  // alamat + nama PIC + no PIC di bawah, contact tetap disimpan
  // (diisi no PIC) supaya data lama tidak hilang.
  contact: text("contact").notNull().default(""),
  address: text("address").notNull().default(""),
  picName: text("pic_name").notNull().default(""),
  picPhone: text("pic_phone").notNull().default(""),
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
  /* Rangkaian tahapan (2026-12-26): 1 PO → 2 Cek Bahan → 3 Desain →
   * 4 Cetak → 5 Finishing → 6 Pond → 7 Perakitan → 8 QC & Packing →
   * 9 Pengiriman → 10 Selesai. pipeline_stage dihitung ulang tiap aksi. */
  pipelineStage: integer("pipeline_stage").notNull().default(2),
  designAccCustomerAt: text("design_acc_customer_at").notNull().default(""),
  designAccCustomerBy: text("design_acc_customer_by").notNull().default(""),
  designAccPrintAt: text("design_acc_print_at").notNull().default(""),
  designAccPrintBy: text("design_acc_print_by").notNull().default(""),
  spkNo: text("spk_no").notNull().default(""),
  spkIssuedAt: text("spk_issued_at").notNull().default(""),
  spkIssuedBy: text("spk_issued_by").notNull().default(""),
  materialStatus: text("material_status").notNull().default("cek_stok"), // cek_stok | perlu_pesan | stok_cukup | siap | dititipkan
  materialNote: text("material_note").notNull().default(""),
  /* Paket papan pantau + BOM (2026-12-24): status purchasing satu data
   * dibaca menu BOM dan Stock + sub-menu Menunggu Bahan. */
  purchasingStatus: text("purchasing_status").notNull().default("belum_dipesan"), // belum_dipesan | dipesan | siap
  purchasingAt: text("purchasing_at").notNull().default(""),
  purchasingBy: text("purchasing_by").notNull().default(""),
  /* Pipeline disesuaikan sejak PO (2026-12-24 malam): tahapan terpilih
   * (koma kunci cek-bahan,desain,cetak,finishing,pond,perakitan,
   * qc-packing,pengiriman; kosong = lengkap termasuk Perakitan —
   * PO lama lengkap dipetakan eksplisit migrasi 0010) + rencana
   * kepingan finishing cetak dan perakitan (JSON array nama proses,
   * masing-masing 1-5; kosong = belum ditentukan/tidak ada bila
   * tahapannya tidak dicentang). */
  selectedStages: text("selected_stages").notNull().default(""),
  finishingPlan: text("finishing_plan").notNull().default(""),
  perakitanPlan: text("perakitan_plan").notNull().default(""),
  bomAccAt: text("bom_acc_at").notNull().default(""),
  bomAccBy: text("bom_acc_by").notNull().default(""),
  qcOfficerUsername: text("qc_officer_username").notNull().default("humam"),
  qcOfficerName: text("qc_officer_name").notNull().default("Humam"),
  qcStatus: text("qc_status").notNull().default("menunggu"), // menunggu | lolos | reject | perbaikan
  qcPassQty: integer("qc_pass_qty").notNull().default(0),
  qcRejectQty: integer("qc_reject_qty").notNull().default(0),
  qcReason: text("qc_reason").notNull().default(""),
  qcAt: text("qc_at").notNull().default(""),
  qcBy: text("qc_by").notNull().default(""),
  qcRejectDecision: text("qc_reject_decision").notNull().default(""),
  qcRejectTarget: text("qc_reject_target").notNull().default(""), // cetak | finishing | pond | perakitan | qc
  packingStatus: text("packing_status").notNull().default("belum"), // belum | packing | terjadwal | surat_jalan | terkirim | diterima
  deliveryNoteNo: text("delivery_note_no").notNull().default(""),
  deliveryNoteAt: text("delivery_note_at").notNull().default(""),
  shippedBy: text("shipped_by").notNull().default(""),
  receivedAt: text("received_at").notNull().default(""),
  receivedBy: text("received_by").notNull().default(""),
  receiverName: text("receiver_name").notNull().default(""),
  hppValidatedAt: text("hpp_validated_at").notNull().default(""),
  hppValidatedBy: text("hpp_validated_by").notNull().default(""),
  invoiceStatus: text("invoice_status").notNull().default("belum"), // belum | siap_tagih | terbit | sebagian | lunas
  customerInvoiceNo: text("customer_invoice_no").notNull().default(""),
  invoiceIssuedAt: text("invoice_issued_at").notNull().default(""),
  paidAt: text("paid_at").notNull().default(""),
  complaint: text("complaint").notNull().default(""),
  closedAt: text("closed_at").notNull().default(""),
});

/** Riwayat kejadian pipeline per PO — siapa, kapan, dari apa menjadi apa. */
export const poStageEvents = pgTable("po_stage_events", {
  id: serial("id").primaryKey(),
  poId: text("po_id")
    .notNull()
    .references(() => pos.id),
  stage: integer("stage").notNull(), // 1-10
  stageKey: text("stage_key").notNull(), // po | cek-bahan | desain | cetak | finishing | pond | perakitan | qc-packing | pengiriman | selesai
  event: text("event").notNull(), // kalimat kejadian bahasa awam
  fromValue: text("from_value").notNull().default(""),
  toValue: text("to_value").notNull().default(""),
  actorName: text("actor_name").notNull().default(""),
  actorRole: text("actor_role").notNull().default(""),
  note: text("note").notNull().default(""),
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
  /** Kosong = vendor belum ditentukan (status belum_vendor, sejak PO). */
  vendorId: integer("vendor_id").references(() => vendors.id),
  status: text("status").notNull().default("dikirim"), // belum_vendor | dikirim | diterima | dikerjakan | selesai | lanjut
  dateIn: text("date_in").notNull().default(""), // tanggal masuk ke vendor
  dateOut: text("date_out").notNull().default(""), // tanggal selesai
  qtyIn: integer("qty_in").notNull().default(0),
  qtyDone: integer("qty_done").notNull().default(0),
  qtyReject: integer("qty_reject").notNull().default(0),
  note: text("note").notNull().default(""),
  vendorNote: text("vendor_note").notNull().default(""),
  /** Kendala di vendor + perkiraan kendala selesai (2026-12-26). */
  kendala: text("kendala").notNull().default(""),
  kendalaEta: text("kendala_eta").notNull().default(""),
  /** Pisau pond yang dipakai tahap Pond ini (opsional, 2026-12-25). */
  pisauPondId: integer("pisau_pond_id").references(() => pisauPond.id),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Perlengkapan Cetak milik IKN sendiri (Amir 2026-12-25, diperluas
 * 2026-12-26): Pisau Pond, Plat, Film, Klise, dst dalam daftar
 * "Stok Bahan dan Peralatan". SKU unik per perlengkapan; posisi
 * terakhir Gudang (vendor_id kosong) atau Di Vendor; tidak berkurang
 * seperti bahan. Nama = nama perlengkapan + spek (ukuran/pelanggan).
 * condition: baik | perlu_servis | rusak.
 */
export const pisauPond = pgTable("pisau_pond", {
  id: serial("id").primaryKey(),
  sku: text("sku").notNull().unique(), // mis. "PP-001", "PL-004"
  /** Jenis perlengkapan: Pisau Pond | Plat | Film | Klise | ... */
  jenis: text("jenis").notNull().default("Pisau Pond"),
  name: text("name").notNull().default(""), // nama perlengkapan + spek
  customer: text("customer").notNull().default(""),
  size: text("size").notNull().default(""), // ukuran, mis. "30 x 40 cm"
  condition: text("condition").notNull().default("baik"),
  /** Posisi terakhir: kosong = Gudang, terisi = Di Vendor pond itu. */
  vendorId: integer("vendor_id").references(() => vendors.id),
  /** Sejak kapan di posisi terakhir (timestamptz, tampil jam WIB). */
  positionSince: timestamp("position_since", { withTimezone: true }).defaultNow().notNull(),
  note: text("note").notNull().default(""),
  isExample: boolean("is_example").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Riwayat perpindahan pisau pond — dari mana ke mana, kapan, siapa, PO apa. */
export const pisauPondMoves = pgTable("pisau_pond_moves", {
  id: serial("id").primaryKey(),
  pisauId: integer("pisau_id")
    .notNull()
    .references(() => pisauPond.id),
  /** Kosong = Gudang. */
  fromVendorId: integer("from_vendor_id").references(() => vendors.id),
  toVendorId: integer("to_vendor_id").references(() => vendors.id),
  /** PO yang memakai pisau ini (bila pindah karena antrean Pond). */
  poId: text("po_id").references(() => pos.id),
  stageId: integer("stage_id"),
  note: text("note").notNull().default(""),
  actorName: text("actor_name").notNull().default(""),
  actorRole: text("actor_role").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Perlengkapan yang dipakai satu tahap vendor PO (2026-12-26).
 * Posisi fisik perlengkapan langsung pindah ke vendor tujuan saat
 * ditentukan Koordinator Vendor; status menunggu = badge Menunggu
 * perlengkapan sampai ditandai Sudah sampai.
 */
export const stageEquipment = pgTable(
  "stage_equipment",
  {
    id: serial("id").primaryKey(),
    stageId: integer("stage_id")
      .notNull()
      .references(() => poStages.id),
    equipmentId: integer("equipment_id")
      .notNull()
      .references(() => pisauPond.id),
    poId: text("po_id")
      .notNull()
      .references(() => pos.id),
    status: text("status").notNull().default("menunggu"), // menunggu | sudah
    /** Kosong = Gudang. */
    fromVendorId: integer("from_vendor_id").references(() => vendors.id),
    toVendorId: integer("to_vendor_id").references(() => vendors.id),
    arrivedAt: timestamp("arrived_at", { withTimezone: true }),
    arrivedBy: text("arrived_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("stage_equipment_stage_equipment_unique").on(t.stageId, t.equipmentId)],
);

/**
 * Gambar kerja nempel ke PO, berversi (2026-12-26): unggah ulang =
 * versi baru, versi lama tetap tersimpan. File base64 di Neon
 * (JPG/PNG/PDF maks 10 MB, validasi server) tanpa biaya baru.
 * data_base64 TIDAK pernah dikirim ke client — client menerima
 * metadata + url /po/<id>/gambar?v=<version>.
 */
export const gambarKerja = pgTable(
  "gambar_kerja",
  {
    id: serial("id").primaryKey(),
    poId: text("po_id")
      .notNull()
      .references(() => pos.id),
    version: integer("version").notNull(),
    filename: text("filename").notNull().default(""),
    mime: text("mime").notNull().default(""),
    size: integer("size").notNull().default(0),
    dataBase64: text("data_base64").notNull().default(""),
    uploadedBy: text("uploaded_by").notNull().default(""),
    /* Kompresi + arsip gambar (migrasi 0011): JPG/PNG dikompresi
     * server saat unggah (maks lebar 2000px, JPEG q80); ukuran_asli =
     * byte file yang diunggah, ukuran_tersimpan = byte sesudah
     * kompresi (0 = baris lama sebelum kompresi, pakai size).
     * Gambar PO selesai yang lebih tua dari masa simpan diarsipkan ke
     * Google Drive: arsip_url terisi + data_base64 dikosongkan.
     * Hapus permanen (Admin, wajib alasan): arsip_url + data
     * dikosongkan, hapus_* mencatat siapa/kapan/alasannya. */
    ukuranAsli: integer("ukuran_asli").notNull().default(0),
    ukuranTersimpan: integer("ukuran_tersimpan").notNull().default(0),
    arsipUrl: text("arsip_url").notNull().default(""),
    arsipPada: timestamp("arsip_pada", { withTimezone: true }),
    hapusPada: timestamp("hapus_pada", { withTimezone: true }),
    hapusOleh: text("hapus_oleh").notNull().default(""),
    hapusAlasan: text("hapus_alasan").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("gambar_kerja_po_version_unique").on(t.poId, t.version)],
);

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

/**
 * BOM per PO (2026-12-24): hanya bahan kertas terdaftar yang dibeli
 * sendiri. Satu BOM per PO (unik po_id+material_id), diinput/diubah
 * Okta di menu BOM dan Stock. PO boleh belum punya BOM.
 */
export const poBomItems = pgTable(
  "po_bom_items",
  {
    id: serial("id").primaryKey(),
    poId: text("po_id").notNull().references(() => pos.id),
    materialId: integer("material_id").notNull().references(() => materials.id),
    qty: integer("qty").notNull(),
    // Sudah terpotong dari stok saat ACC / bahan menyusul datang.
    // Kekurangan = qty - deductedQty (satu catatan per baris BOM).
    deductedQty: integer("deducted_qty").notNull().default(0),
    unit: text("unit").notNull().default("lembar"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [unique("po_bom_items_po_material_unique").on(t.poId, t.materialId)],
);

/**
 * Posisi stok per bahan (2026-12-24): satu saldo per bahan per posisi
 * (Gudang atau Di Vendor X). Total semua posisi = materials.qty_on_hand
 * (stok universal). position_key: "gudang" | "vendor:<id>".
 */
export const materialStockPositions = pgTable(
  "material_stock_positions",
  {
    id: serial("id").primaryKey(),
    materialId: integer("material_id").notNull().references(() => materials.id),
    vendorId: integer("vendor_id").references(() => vendors.id),
    positionKey: text("position_key").notNull(),
    qty: integer("qty").notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [unique("material_stock_positions_unique").on(t.materialId, t.positionKey)],
);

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
  /** Nama proses bila invoice dicatat tanpa tahap vendor (upload Kledo). */
  processName: text("process_name").notNull().default(""),
  source: text("source").notNull().default("manual"), // manual | upload-kledo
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

/**
 * Log sinkronisasi data masuk (Amir 2026-12-24): fondasi keterangan
 * "terakhir disinkron dengan Kledo kapan" di halaman PO.
 * Sumber: "kledo" (sinkron API Kledo — BELUM terhubung, menunggu contoh
 * export/subdomain IKN) atau "impor-file" (Upload Data templat).
 * Satu baris = satu kejadian sinkron/impor yang memasukkan PO.
 */
export const syncLog = pgTable("sync_log", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(), // kledo | impor-file
  kind: text("kind").notNull().default("po"), // po | invoice-vendor
  /** Waktu kejadian (timestamptz supaya jam WIB tidak bergeser). */
  syncedAt: timestamp("synced_at", { withTimezone: true }).defaultNow().notNull(),
  /** Jumlah PO yang masuk pada kejadian ini. */
  poCount: integer("po_count").notNull().default(0),
  /** Nomor PO terakhir yang masuk pada kejadian ini. */
  lastPoNo: text("last_po_no").notNull().default(""),
  note: text("note").notNull().default(""),
  /** Siapa yang menjalankan (nama pengguna / "Sistem"). */
  actor: text("actor").notNull().default(""),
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
 * Level hak akses: none | lihat | kelola.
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
      enum: ["none", "lihat", "kelola"],
    })
      .notNull()
      .default("none"),
  },
  (t) => [unique("permissions_role_module_unique").on(t.roleId, t.module)],
);

/** Satu pengguna bisa beberapa role/jabatan (Amir 2026-12-27). */
export const userRoles = pgTable(
  "user_roles",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id),
    role: text("role").notNull(),
  },
  (t) => [unique("user_roles_user_role_unique").on(t.userId, t.role)],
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

/**
 * Riwayat backup (migrasi 0011): satu baris = satu percobaan backup
 * PC / Google Drive / otomatis terjadwal, berhasil maupun gagal.
 * jalur: pc | drive | otomatis. hasil: berhasil | gagal.
 * TIDAK ikut file backup (riwayat + sambungan Drive tetap tinggal
 * sesudah pulihkan).
 */
export const backupHistory = pgTable("backup_history", {
  id: serial("id").primaryKey(),
  dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).defaultNow().notNull(),
  /** Nama + role pelaku, atau "Otomatis (jadwal)". */
  oleh: text("oleh").notNull().default(""),
  jalur: text("jalur").notNull(),
  hasil: text("hasil").notNull(),
  namaFile: text("nama_file").notNull().default(""),
  jumlahBaris: integer("jumlah_baris").notNull().default(0),
  /** Tujuan terbaca manusia, mis. "PC (unduhan)" / "Google Drive a@b / OperationKu/Backup". */
  tujuan: text("tujuan").notNull().default(""),
  pesan: text("pesan").notNull().default(""),
});

/**
 * Sambungan Google Drive perusahaan (migrasi 0011): satu baris id = 1.
 * refresh_token_encrypted = token Google terenkripsi AES-256-GCM
 * (kunci env BACKUP_ENCRYPTION_KEY), tidak pernah mentah, tidak ikut
 * file backup, tidak pernah dikirim ke client.
 * jadwal_mode: mati | harian | mingguan. jadwal_hari 0=Minggu..6=Sabtu
 * (mingguan saja). jadwal_jam = jam WIB 0-23.
 */
export const driveConnection = pgTable("drive_connection", {
  id: integer("id").primaryKey(),
  email: text("email").notNull().default(""),
  folder: text("folder").notNull().default(""),
  folderId: text("folder_id").notNull().default(""),
  refreshTokenEncrypted: text("refresh_token_encrypted").notNull().default(""),
  jadwalMode: text("jadwal_mode").notNull().default("mati"),
  jadwalHari: integer("jadwal_hari").notNull().default(1),
  jadwalJam: integer("jadwal_jam").notNull().default(2),
  terhubungPada: timestamp("terhubung_pada", { withTimezone: true }),
  oleh: text("oleh").notNull().default(""),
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
