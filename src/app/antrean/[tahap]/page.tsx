import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { loadMaterials, loadPoDetail, loadPos, loadProcesses, type PoDetail } from "@/lib/data";
import { getSessionUser, hasRole } from "@/lib/auth";
import { antreanTabByKey, visibleAntreanTabs } from "@/lib/antrean";
import { isFinishingProcess, isPerakitanProcess, stageLabel } from "@/lib/pipeline";
import { checkBomQueue, confirmationQueue, isMenungguBahan, type BomCheck } from "@/lib/bom-stock";
import { formatDate, todayIso } from "@/lib/format";
import { Card, CardBody, CardHeader, Empty, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { HelpButton } from "@/components/HelpButton";
import { AntreanActions } from "../AntreanActions";
import { SudahSampaiButton } from "../DistribusiPopups";
import {
  isVendorTab,
  relevantStages,
  runningStage,
  stageStatusCls,
  stageStatusText,
  type EquipmentOption,
  type GambarKerja,
  type StageLite,
  type VendorOption,
} from "../distribusi";
import { loadPisauPond } from "@/lib/pisau-pond";
import { ensurePlannedStages, loadVendorOptions } from "@/lib/planned-stages";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";

/**
 * Antrean Produksi per sub-menu sidebar persis pratinjau papan pantau
 * (Amir 2026-12-26): tabel PO / Produk / Vendor <tahap> (Finishing/
 * Perakitan: Kepingan Prosesnya) / Status / Aksi, kepala kartu oranye +
 * penjelasan pratinjau, filter compact Cari/Status/Vendor. Baris dari
 * PO yang pipelineStage-nya tahap itu; tahap berjalan = tahap proses
 * terkait pertama belum selesai urut seq. Tahap terencana
 * (belum_vendor) dipastikan ada lewat ensurePlannedStages sebelum
 * dibaca, satu data yang sama dengan papan pantau/detail PO.
 */

const TAHAP_INFO: Record<string, { head: string; pageDesc: string; cardDesc: ReactNode }> = {
  "menunggu-bahan": {
    head: "Menunggu Bahan • Dikawal tim Purchasing",
    pageDesc:
      "Hanya PO yang bahannya belum ada: BOM belum diisi, stok kurang, sudah ACC bahan menyusul, atau dipesan menunggu datang. PO stok cukup yang belum ACC tetap di Bill Of Material menunggu ACC Purchasing — tidak tampil di sini. Di sini tidak ada tombol ACC.",
    cardDesc: (
      <>
        Sub-menu ini hanya untuk <strong>PO yang bahannya belum ada</strong>: BOM belum diisi, stok
        kurang, sudah ACC bahan menyusul, atau dipesan menunggu datang. PO yang stoknya sudah cukup
        tetapi belum ACC tetap di <strong>Bill Of Material</strong> menunggu ACC Purchasing — tidak
        tampil di sini. Konfirmasi bahan dan <strong>ACC naik ke Desain</strong> dilakukan di menu{" "}
        <strong>BOM dan Stock</strong> — di sini <strong>tidak ada tombol ACC</strong>. Sesudah bahan
        datang sampai cukup, PO hilang dari sub-menu ini.
      </>
    ),
  },
  desain: {
    head: "Desain & SPK • Desain / Admin SPK",
    pageDesc: "Tim Desain mengurus ACC desain, Admin SPK menerbitkan SPK. PO yang bahannya sudah ACC di BOM dan Stock naik ke sini.",
    cardDesc: (
      <>
        PO yang bahannya sudah ACC di menu <strong>BOM dan Stock</strong> naik ke sini. Tim Desain
        mengurus ACC desain ke pelanggan dan percetakan, sesudah itu Admin SPK menerbitkan SPK — PO
        lanjut ke sub-menu Cetak. <strong>Gambar kerja diunggah sekali di awal</strong> (di Input PO
        atau di sini sebelum SPK terbit), nempel ke PO, dan otomatis tampil di lembar Cetak SPK
        semua tahap vendor.
      </>
    ),
  },
  cetak: {
    head: "Cetak • PIC Koordinator Vendor, vendor terpantau",
    pageDesc:
      "Tahapan sudah diketahui sejak input PO — Koordinator Vendor tinggal mendistribusikan proses Cetak ini ke vendor mana. Vendor cetak tetap terpantau siapa yang mengerjakan.",
    cardDesc: (
      <>
        Mulai Cetak PIC-nya <strong>Koordinator Vendor</strong>, vendor yang mengerjakan tetap
        terpantau siapa. Alur per PO: <strong>Tentukan vendor</strong> cetak sekaligus perlengkapan
        cetaknya — klise/film/plat produk itu (vendor sesuai jenis proses, unggulan ★ tampil paling
        atas; posisi perlengkapan ikut pindah ke vendor cetak, keterangan perlu dikirim bila belum
        di sana) → diterima vendor → dikerjakan → selesai, lalu lanjut ke tahapan berikutnya yang
        dicentang sejak PO — PO tanpa finishing langsung ke Pond. Koreksi qty
        jadi/reject/tanggal/catatan lewat tombol <strong>Catatan</strong>.
      </>
    ),
  },
  finishing: {
    head: "Finishing • PIC Koordinator Vendor, vendor terpantau",
    pageDesc:
      "Finishing cetak sebelum Pond: laminating, hotprint, spot UV, UV varnish, microembos, dan sejenisnya. Prosesnya dipilih sejak input PO — Koordinator Vendor mendistribusikan tiap kepingan ke vendor mana. Pengeleman/pemasangan box bukan di sini, itu tahap Perakitan sesudah Pond. PO tanpa finishing cetak tidak masuk sini.",
    cardDesc: (
      <>
        Finishing cetak bisa 1–5 proses atau tidak ada, dipilih sejak Input PO dan tampil sebagai
        kepingan berurutan; <strong>Tentukan vendor</strong> tiap kepingan di sini (vendor sesuai
        jenis proses, unggulan ★ paling atas, proses kepingan bisa dipilih untuk perencanaan di
        muka). <strong>Tambah proses finishing</strong> untuk perubahan di tengah proses: pilih dari
        master Jenis Proses kelompok Finishing Cetak, kepingan baru masuk antrean, penanda tahapan
        PO ikut bertambah, tercatat di log. Koreksi qty jadi/reject/tanggal/catatan lewat tombol{" "}
        <strong>Catatan</strong>, lembar kerja lewat <strong>Cetak SPK</strong>. Selesaikan kepingan
        yang berjalan, sesudah semua tuntas PO lanjut ke tahapan berikutnya yang dicentang.
      </>
    ),
  },
  pond: {
    head: "Pond • PIC Koordinator Vendor, vendor terpantau",
    pageDesc: "PIC Koordinator Vendor, vendor pond tetap terpantau siapa yang mengerjakan.",
    cardDesc: (
      <>
        Pond hanya dilalui PO yang mencentangnya sejak Input PO. PIC Koordinator Vendor menentukan
        vendor pond sekaligus perlengkapan pond (jenis Pisau Pond) yang dipakai dalam satu pop-up —
        posisi perlengkapan berubah otomatis ke vendor itu dan riwayatnya tercatat (boleh kosong,
        alur tetap jalan). Selesai pond PO lanjut ke Perakitan bila dicentang, selain itu ke tahapan
        berikutnya yang dicentang; perlengkapan tetap di vendor terakhir.
      </>
    ),
  },
  perakitan: {
    head: "Perakitan • PIC Koordinator Vendor, vendor terpantau",
    pageDesc:
      "Tahap sesudah Pond, sebelum QC & Packing: pengeleman dan pemasangan box — Lem Box, Lem Samping, Lem Hangtag, Lem Manual, Vendor Packing. Ini bukan finishing cetak. Kepingannya dicentang sejak input PO, Koordinator Vendor mendistribusikannya ke vendor mana; bisa ditambah di tengah proses bila berubah. PO tanpa perakitan tidak masuk sini.",
    cardDesc: (
      <>
        Urutan baku: <strong>Cetak → Finishing → Pond → Perakitan → QC &amp; Packing → Pengiriman</strong>.
        Logic vendornya sama seperti Finishing: <strong>Tentukan vendor</strong> tiap kepingan (vendor
        sesuai jenis proses, unggulan ★ paling atas, proses kepingan bisa dipilih untuk perencanaan
        di muka), Diterima Vendor → Mulai Dikerjakan → Selesaikan Kepingan wajib qty riil + waste
        tercatat ke bahan/Register. <strong>+ Tambah proses perakitan</strong> untuk perubahan di
        tengah proses. Koreksi/kendala lewat <strong>Catatan</strong>, lembar kerja lewat{" "}
        <strong>Cetak SPK</strong> bergambar kerja.
      </>
    ),
  },
  "qc-packing": {
    head: "QC & Packing • Petugas QC ditunjuk per PO",
    pageDesc: "Petugas QC ditunjuk per PO (bawaan Koordinator Vendor); reject diputuskan Koordinator Vendor per kejadian.",
    cardDesc: (
      <>
        QC oleh petugas yang ditunjuk per PO (bawaan <strong>Koordinator Vendor</strong>). Lolos QC
        lanjut packing; reject diputuskan <strong>Koordinator Vendor</strong> per kejadian. Tombol
        QC membuka pop-up: hasil lolos/reject, jumlah, catatan, dan petugas QC (jabatan). Selesai
        packing PO lanjut ke sub-menu Pengiriman.
      </>
    ),
  },
  pengiriman: {
    head: "Pengiriman • PIC Pengiriman",
    pageDesc: "PIC Pengiriman; surat jalan dibuat dari OperationKu, bukti terima menutup PO jadi Selesai.",
    cardDesc: (
      <>
        Surat jalan bertahap dari OperationKu: <strong>Buat Surat Jalan</strong> →{" "}
        <strong>Terkirim</strong> → <strong>Bukti Terima Diterima</strong>. PIC pengiriman{" "}
        <strong>PIC Pengiriman</strong>. Sesudah bukti terima tercatat PO <strong>Selesai</strong> —
        produksi + pengiriman tuntas.
      </>
    ),
  },
};

type Pill = { text: string; cls: string };
const PILL = {
  tunggu: "bg-[#ffedd5] text-[#c2410c]",
  kerja: "bg-[#dbeafe] text-[#1e40af]",
  ok: "bg-[#dcfce7] text-[#15803d]",
  bad: "bg-[#fee2e2] text-[#b91c1c]",
} as const;

const thCls =
  "border border-slate-200 bg-slate-50 px-2.5 py-[7px] text-left text-[15px] font-bold text-black";
const tdCls = "border border-slate-200 px-2.5 py-[7px] align-top";

/** Tahap vendor bentuk kontrak distribusi; field baru diberi bawaan aman. */
function stagesLite(d: PoDetail): StageLite[] {
  return (d.stages as unknown as Partial<StageLite>[]).map((s) => ({
    id: s.id ?? 0,
    seq: s.seq ?? 0,
    process: s.process ?? "",
    kelompok: s.kelompok ?? "",
    vendor: s.vendor ?? "",
    vendorId: s.vendorId ?? null,
    status: s.status ?? "dikirim",
    qtyDone: s.qtyDone ?? 0,
    qtyReject: s.qtyReject ?? 0,
    dateOut: s.dateOut ?? "",
    note: s.note ?? "",
    vendorNote: s.vendorNote ?? "",
    kendala: s.kendala ?? "",
    kendalaEta: s.kendalaEta ?? "",
    equipment: s.equipment ?? [],
  }));
}

function gambarOf(d: PoDetail): GambarKerja | null {
  return (d as PoDetail & { gambar?: GambarKerja | null }).gambar ?? null;
}

/** Pill Status sub-menu selain vendor (menunggu/desain/qc/pengiriman). */
function statusPill(d: PoDetail, tabKey: string, bom?: BomCheck): Pill {
  const pl = d.pipeline;
  if (tabKey === "menunggu-bahan") {
    if (d.bomItems.length === 0) return { text: "BOM belum diisi", cls: PILL.tunggu };
    if (bom?.alreadyAcc) return { text: "Sudah ACC — bahan menyusul", cls: PILL.kerja };
    if (d.purchasingStatus === "dipesan") return { text: "Dipesan — menunggu bahan datang", cls: PILL.kerja };
    return { text: "Belum dipesan", cls: PILL.bad };
  }
  if (tabKey === "desain") {
    if (!pl.designAccCustomerAt && !pl.designAccPrintAt) return { text: "Menunggu ACC desain", cls: PILL.tunggu };
    if (!pl.designAccPrintAt) return { text: "Menunggu ACC percetakan", cls: PILL.kerja };
    if (!pl.designAccCustomerAt) return { text: "Menunggu ACC pelanggan", cls: PILL.kerja };
    if (!pl.spkNo) return { text: "Menunggu SPK", cls: PILL.kerja };
    return { text: "SPK terbit", cls: PILL.ok };
  }
  if (tabKey === "qc-packing") {
    if (pl.qcStatus === "reject") return { text: "Reject — menunggu keputusan Koordinator Vendor", cls: PILL.bad };
    if (pl.qcStatus === "perbaikan") return { text: "Perbaikan sesudah reject QC", cls: PILL.bad };
    if (pl.packingStatus === "terjadwal" || pl.packingStatus === "surat_jalan") return { text: "Packing selesai — siap kirim", cls: PILL.ok };
    if (pl.packingStatus === "packing") return { text: "Sedang packing", cls: PILL.kerja };
    if (pl.qcStatus === "lolos") return { text: "QC lolos — siap packing", cls: PILL.ok };
    return { text: "Menunggu QC", cls: PILL.tunggu };
  }
  if (tabKey === "pengiriman") {
    if (pl.packingStatus === "terkirim") return { text: "Terkirim — menunggu bukti terima", cls: PILL.kerja };
    if (pl.deliveryNoteNo) return { text: "Surat jalan terbit — siap kirim", cls: PILL.tunggu };
    return { text: "Siap kirim", cls: PILL.tunggu };
  }
  return { text: stageLabel(d.pipelineStage), cls: PILL.tunggu };
}

export default async function AntreanTahapPage({
  params: routeParams,
  searchParams,
}: {
  params: Promise<{ tahap: string }>;
  searchParams: Promise<{ q?: string; status?: string; vendor?: string; pesan?: string; galat?: string }>;
}) {
  const { tahap } = await routeParams;
  const params = await searchParams;
  const tab = antreanTabByKey(tahap);
  if (!tab) notFound();
  if (tab.key !== tahap) redirect(tab.href);
  const tabKey = tab.key;
  const vendorTab = isVendorTab(tabKey) ? tabKey : null;

  const [user, pos] = await Promise.all([getSessionUser(), loadPos()]);
  let details = (await Promise.all(pos.map((p) => loadPoDetail(p.id)))).filter(
    (d): d is PoDetail => d !== null,
  );
  const users = db
    ? (await db.select().from(schema.users).orderBy(asc(schema.users.name))).map((u) => ({
        name: u.name,
        username: u.username,
        role: u.role,
      }))
    : [];

  const aktif = details.filter((d) => d.pipelineStage < 10 && d.status !== "batal");
  const isQcOfficer =
    !!user && aktif.some((d) => d.pipelineStage === 8 && d.pipeline.qcOfficerUsername === user.username);
  const tabs = visibleAntreanTabs(user?.roles ?? [], isQcOfficer);
  const bolehLihat = tabs.some((t) => t.key === tab.key);
  const koordinator =
    !!user && (hasFullAccess(user) || hasRole(user, "Koordinator Vendor"));

  const q = (params.q ?? "").trim().toLowerCase();
  const statusFilter = (params.status ?? "").trim();
  const vendorFilter = (params.vendor ?? "").trim();
  const today = todayIso();

  // Menunggu Bahan hanya PO bahannya belum ada (BOM kosong / stok
  // kurang / sudah ACC menyusul / dipesan menunggu datang) dari
  // hitungan BOM yang sama dengan Bill Of Material. PO stok cukup
  // belum ACC tidak tampil di sini.
  const bomChecks = new Map<string, BomCheck>();
  if (tab.key === "menunggu-bahan") {
    const { positions } = await loadMaterials();
    for (const c of checkBomQueue(confirmationQueue(pos), positions)) {
      bomChecks.set(c.po.id, c);
    }
  }
  let kartu =
    tab.key === "menunggu-bahan"
      ? aktif.filter((d) => {
          const c = bomChecks.get(d.id);
          return !!c && isMenungguBahan(c);
        })
      : aktif.filter((d) => tab.stages.includes(d.pipelineStage));

  // Tahap terencana (belum_vendor) dipastikan ada untuk baris sub-menu
  // vendor, lalu detail baris itu dibaca ulang supaya tahap berjalan,
  // chip kepingan, dan perlengkapannya tampil apa adanya.
  if (vendorTab && kartu.length > 0) {
    try {
      await Promise.all(kartu.map((d) => ensurePlannedStages(d.id)));
      const segar = await Promise.all(kartu.map((d) => loadPoDetail(d.id)));
      const perId = new Map(segar.filter((d): d is PoDetail => d !== null).map((d) => [d.id, d]));
      details = details.map((d) => perId.get(d.id) ?? d);
      kartu = kartu.map((d) => perId.get(d.id) ?? d);
    } catch (err) {
      console.error("ensurePlannedStages antrean gagal", err);
    }
  }

  // Pilihan vendor per proses (hanya yang bisa proses itu, ★ paling
  // atas) untuk proses tahap baris ini + master finishing (tambah proses).
  const vendorOptionsByProcess: Record<string, VendorOption[]> = {};
  let finishingProcesses: { name: string; vendors: VendorOption[] }[] = [];
  let perakitanProcesses: { name: string; vendors: VendorOption[] }[] = [];
  if (vendorTab) {
    const prosesPerlu = new Set<string>();
    for (const d of kartu) {
      for (const s of relevantStages(stagesLite(d), vendorTab)) prosesPerlu.add(s.process);
    }
    if (vendorTab === "finishing" || vendorTab === "perakitan") {
      const master = (await loadProcesses()).filter(
        (p) =>
          p.active &&
          (vendorTab === "perakitan"
            ? isPerakitanProcess(p.name, p.kelompok)
            : isFinishingProcess(p.name, p.kelompok)),
      );
      for (const p of master) prosesPerlu.add(p.name);
      const daftar = master.map((p) => ({ name: p.name, vendors: [] as VendorOption[] }));
      if (vendorTab === "perakitan") perakitanProcesses = daftar;
      else finishingProcesses = daftar;
    }
    await Promise.all(
      [...prosesPerlu].map(async (proses) => {
        try {
          vendorOptionsByProcess[proses] = await loadVendorOptions(proses);
        } catch (err) {
          console.error(`loadVendorOptions ${proses} gagal`, err);
          vendorOptionsByProcess[proses] = [];
        }
      }),
    );
    finishingProcesses = finishingProcesses.map((p) => ({
      name: p.name,
      vendors: vendorOptionsByProcess[p.name] ?? [],
    }));
    perakitanProcesses = perakitanProcesses.map((p) => ({
      name: p.name,
      vendors: vendorOptionsByProcess[p.name] ?? [],
    }));
  }

  // Perlengkapan sesuai tab: Cetak klise/film/plat, Pond Pisau Pond.
  let equipmentOptions: EquipmentOption[] = [];
  if (vendorTab === "cetak" || vendorTab === "pond") {
    equipmentOptions = (await loadPisauPond())
      .map((x) => ({
        id: x.id,
        sku: x.sku,
        jenis: (x as { jenis?: string }).jenis?.trim() || "Pisau Pond",
        name: x.name,
        customer: x.customer,
        vendorId: x.vendorId,
        positionLabel: x.positionLabel,
        condition: x.condition,
      }))
      .filter((x) =>
        vendorTab === "pond"
          ? /pisau/i.test(x.jenis)
          : /klise|film|plat/i.test(x.jenis),
      );
  }

  const berjalanOf = (d: PoDetail) =>
    vendorTab ? runningStage(stagesLite(d), vendorTab) : null;
  const vendorOptions = [
    ...new Set(kartu.map((d) => berjalanOf(d)?.vendor ?? "").filter(Boolean)),
  ].sort();
  const adaBelumVendor = kartu.some((d) => berjalanOf(d)?.status === "belum_vendor");

  if (vendorTab && statusFilter) {
    kartu = kartu.filter((d) => {
      const s = berjalanOf(d);
      if (statusFilter === "kendala") return !!s?.kendala;
      return s?.status === statusFilter;
    });
  }
  if (vendorTab && vendorFilter) {
    kartu = kartu.filter((d) => {
      const s = berjalanOf(d);
      return vendorFilter === "__belum__" ? !s?.vendor : s?.vendor === vendorFilter;
    });
  }
  if (q) {
    kartu = kartu.filter((d) =>
      [
        d.id,
        d.kledoNo,
        d.customer,
        d.product,
        d.spkNo,
        ...stagesLite(d).flatMap((s) => [s.process, s.vendor, s.kendala]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }
  kartu = [...kartu].sort((a, b) => {
    const telatA = a.dueDate && a.dueDate < today ? 0 : 1;
    const telatB = b.dueDate && b.dueDate < today ? 0 : 1;
    if (telatA !== telatB) return telatA - telatB;
    if (telatA === 0 && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    const aging = (b.agingDays ?? 0) - (a.agingDays ?? 0);
    if (aging !== 0) return aging;
    return (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31");
  });

  const info = TAHAP_INFO[tab.key] ?? {
    head: tab.label,
    pageDesc: `Di tangan ${tab.owner}.`,
    cardDesc: null,
  };
  // Kepala ringkas satu baris (kalimat pertama penjelasan); penjelasan
  // panjang kepala + kartu persis dipindah ke pop-up tombol "?".
  const ringkas = info.pageDesc.split(". ")[0].replace(/\.$/, "") + ".";
  const kolomTengah =
    tab.key === "menunggu-bahan"
      ? "Bahan BOM yang kurang"
      : tab.key === "desain"
        ? "Desain / SPK"
        : tab.key === "cetak"
          ? "Vendor Cetak"
          : tab.key === "finishing"
            ? "Kepingan Proses Finishing"
            : tab.key === "pond"
              ? "Vendor Pond"
              : tab.key === "perakitan"
                ? "Kepingan Proses Perakitan"
                : tab.key === "qc-packing"
                  ? "Petugas QC"
                  : "Surat Jalan";

  /** Sel tengah tabel persis pratinjau per sub-menu. */
  function selTengah(d: PoDetail): ReactNode {
    const pl = d.pipeline;
    if (tabKey === "menunggu-bahan") {
      const bom = bomChecks.get(d.id);
      if (d.bomItems.length === 0)
        return (
          <>
            <strong>BOM belum diisi</strong> — menunggu Purchasing input BOM di menu BOM dan Stock
          </>
        );
      if (bom && bom.lines.length > 0)
        return (
          <ul className="space-y-0.5">
            {bom.lines.map((l) => (
              <li key={l.item.id}>
                <strong>{l.item.material}</strong> — kebutuhan {l.item.qty.toLocaleString("id-ID")}{" "}
                {l.item.unit}, stok {l.totalStock.toLocaleString("id-ID")} {l.item.unit}
                {l.reservedBefore > 0
                  ? `, bebas ${Math.max(l.free, 0).toLocaleString("id-ID")} ${l.item.unit}`
                  : ""}
                {l.item.deductedQty > 0
                  ? `, sudah terpotong ${l.item.deductedQty.toLocaleString("id-ID")} ${l.item.unit}`
                  : ""}
                ,{" "}
                {l.short > 0 ? (
                  <strong className="text-[#dc2626]">
                    kurang {l.short.toLocaleString("id-ID")} {l.item.unit}
                  </strong>
                ) : (
                  <strong className="text-[#15803d]">cukup</strong>
                )}
              </li>
            ))}
          </ul>
        );
      return d.bomItems
        .map((b) => `${b.material} — kebutuhan ${b.qty.toLocaleString("id-ID")} ${b.unit}`)
        .join(" • ");
    }
    if (tabKey === "desain") {
      const gambar = gambarOf(d);
      const labelGambar = gambar ? (
        <>
          {" "}
          • <strong>Gambar kerja v{gambar.version} terlampir</strong> ({gambar.filename})
        </>
      ) : null;
      if (!pl.designAccCustomerAt && !pl.designAccPrintAt)
        return (
          <>
            Desain dibuat Desain — menunggu ACC pelanggan &amp; percetakan{labelGambar}
          </>
        );
      if (!pl.designAccPrintAt)
        return (
          <>
            ACC pelanggan ✓ — menunggu ACC percetakan{labelGambar}
          </>
        );
      if (!pl.designAccCustomerAt)
        return (
          <>
            ACC percetakan ✓ — menunggu ACC pelanggan{labelGambar}
          </>
        );
      return (
        <>
          Desain sudah ACC
          {gambar ? labelGambar : " • gambar kerja belum diunggah"} —{" "}
          {pl.spkNo ? `SPK ${pl.spkNo} terbit` : "SPK belum diterbitkan Admin SPK"}
        </>
      );
    }
    if (vendorTab === "finishing" || vendorTab === "perakitan") {
      const kepingan = relevantStages(stagesLite(d), vendorTab);
      const berjalan = runningStage(stagesLite(d), vendorTab);
      if (kepingan.length === 0)
        return vendorTab === "perakitan"
          ? "Kepingan perakitan belum ditentukan — tambah proses perakitan lewat tombol + Tambah proses perakitan."
          : "Kepingan finishing belum ditentukan sejak Input PO.";
      return (
        <span className="flex flex-wrap items-center gap-1.5">
          {kepingan.map((s, i) => {
            const selesai = s.status === "selesai" || s.status === "lanjut";
            const sekarang = berjalan?.id === s.id;
            return (
              <span key={s.id} className="inline-flex items-center gap-1.5">
                {i > 0 && <span className="text-slate-300">→</span>}
                <span
                  className={`rounded-full border-[1.5px] px-2.5 py-[3px] text-[11.5px] leading-snug font-bold break-words ${
                    selesai
                      ? "border-[#16a34a] bg-[#f0fdf4] text-[#15803d]"
                      : sekarang
                        ? "border-[#ea580c] bg-[#fff7ed] text-[#c2410c] shadow-[0_0_0_3px_rgba(249,115,22,0.18)]"
                        : "border-slate-300 bg-slate-50 text-slate-400"
                  }`}
                >
                  {selesai ? "✓ " : ""}
                  {s.process} • Vendor <strong>{s.vendor || "belum ditentukan"}</strong>
                </span>
              </span>
            );
          })}
        </span>
      );
    }
    if (vendorTab) {
      const s = berjalanOf(d);
      const namaTahap = vendorTab === "cetak" ? "cetak" : "pond";
      if (!s || s.status === "belum_vendor" || !s.vendor)
        return (
          <>
            Vendor {namaTahap} <strong>belum ditentukan</strong>{" "}
            {vendorTab === "cetak" ? "Koordinator Vendor" : "• perlengkapan pond belum dipilih"}
            {d.spkNo ? ` • ${d.spkNo}` : ""}
          </>
        );
      const starred = (vendorOptionsByProcess[s.process] ?? []).some(
        (v) => v.id === s.vendorId && v.starred,
      );
      return (
        <>
          Vendor <strong>{s.vendor}</strong>
          {starred ? " ★" : ""}
          {s.equipment.length > 0 ? (
            <>
              {" "}
              • {vendorTab === "pond" ? "Perlengkapan pond" : "Perlengkapan"}:{" "}
              {s.equipment.map((e, i) => (
                <span key={e.id}>
                  {i > 0 && " + "}
                  {e.jenis} <strong>{e.sku}</strong> ({e.status === "sudah" ? e.toLabel : `${e.fromLabel} — perlu dikirim`})
                </span>
              ))}
            </>
          ) : vendorTab === "pond" ? (
            <> • perlengkapan pond (pisau pond) belum dipilih (tidak wajib)</>
          ) : null}
          {d.spkNo ? ` • ${d.spkNo}` : ""}
          {s.equipment.length > 0 && (
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {s.equipment.map((e) =>
                e.status === "menunggu" ? (
                  <span key={e.id} className="inline-flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#ffedd5] px-2 py-0.5 text-[11px] font-bold text-[#c2410c]">
                      Menunggu perlengkapan {e.jenis} {e.sku} dari {e.fromLabel} → {e.toLabel}
                    </span>
                    {koordinator && (
                      <SudahSampaiButton stageEquipmentId={e.id} label={`${e.jenis} ${e.sku}`} />
                    )}
                  </span>
                ) : (
                  <span
                    key={e.id}
                    className="rounded-full bg-[#dcfce7] px-2 py-0.5 text-[11px] font-bold text-[#15803d]"
                  >
                    {e.jenis} {e.sku} — Sudah di {e.toLabel}
                  </span>
                ),
              )}
            </span>
          )}
        </>
      );
    }
    if (tabKey === "qc-packing") {
      return (
        <>
          Petugas QC <strong>{d.qcOfficerName || pl.qcOfficerName || "Koordinator Vendor"}</strong>{" "}
          (ditunjuk per PO)
          {pl.qcStatus === "reject" && pl.qcReason ? ` • reject: ${pl.qcReason}` : ""}
          {pl.qcStatus === "lolos"
            ? ` • lolos ${pl.qcPassQty.toLocaleString("id-ID")} ${d.unit}${pl.qcRejectQty ? `, reject ${pl.qcRejectQty.toLocaleString("id-ID")}` : ""}`
            : ""}
        </>
      );
    }
    // pengiriman
    return (
      <>
        {pl.deliveryNoteNo ? (
          <>
            Surat jalan <strong>{pl.deliveryNoteNo}</strong>
            {pl.deliveryNoteAt ? ` • terbit ${formatDate(pl.deliveryNoteAt)}` : ""}
          </>
        ) : (
          "Surat jalan belum dibuat — dibuat dari OperationKu saat siap kirim"
        )}
        {d.shipDate ? ` • kirim ${formatDate(d.shipDate)}` : ""}
        {pl.packingStatus === "terkirim" ? " • terkirim, menunggu bukti terima" : ""}
      </>
    );
  }

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Antrean Produksi — {tab.label}</h1>
            <HelpButton title={`Antrean Produksi — ${tab.label}`}>
              <p>{info.pageDesc}</p>
              {info.cardDesc && <p>{info.cardDesc}</p>}
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">{ringkas}</p>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SO, PO, pelanggan, produk…" className={inputCls} />
          </Field>
          {vendorTab && (
            <>
              <Field label="Status">
                <AutoSelect name="status" defaultValue={statusFilter} className={inputCls}>
                  <option value="">Semua status</option>
                  <option value="belum_vendor">Menunggu penentuan vendor</option>
                  <option value="dikirim">Menunggu diterima vendor</option>
                  <option value="diterima">Diterima vendor</option>
                  <option value="dikerjakan">Sedang dikerjakan</option>
                  <option value="kendala">Ada kendala</option>
                </AutoSelect>
              </Field>
              <Field label="Vendor">
                <AutoSelect name="vendor" defaultValue={vendorFilter} className={inputCls}>
                  <option value="">Semua vendor</option>
                  {adaBelumVendor && <option value="__belum__">Belum ditentukan</option>}
                  {vendorOptions.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </AutoSelect>
              </Field>
            </>
          )}
          <Link href={tab.href} className={resetBtnCls}>Reset</Link>
          <span className="self-center text-xs font-semibold text-blue-800">{kartu.length} PO</span>
        </form>
      </div>

      {params.pesan && (
        <p className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">{params.pesan}</p>
      )}
      {params.galat && (
        <p className="mb-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900">{params.galat}</p>
      )}

      {!bolehLihat ? (
        <Card>
          <CardHeader title="Sub-menu ini bukan kewenangan role kamu" color="orange" />
          <CardBody>
            <p className="text-sm text-slate-700">
              Antrean {tab.label} di tangan {tab.owner}. Pantauan keseluruhan ada di{" "}
              <Link href="/" className="font-semibold text-blue-800 underline">Dashboard</Link> dan daftar PO di{" "}
              <Link href="/po" className="font-semibold text-blue-800 underline">Pesanan (PO)</Link>.
              {tabs.length > 0 && (
                <>
                  {" "}Antreanmu:{" "}
                  {tabs.map((t, i) => (
                    <span key={t.key}>
                      {i > 0 && " • "}
                      <Link href={t.href} className="font-semibold text-blue-800 underline">{t.label}</Link>
                    </span>
                  ))}
                  .
                </>
              )}
            </p>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader title={info.head} color="orange" />
          <CardBody>
            {kartu.length === 0 ? (
              <Empty
                text={
                  tab.key === "menunggu-bahan"
                    ? `Tidak ada PO menunggu bahan${q ? " sesuai saringan" : ""}.`
                    : `Tidak ada PO di tahapan ${tab.label}${q || statusFilter || vendorFilter ? " sesuai saringan" : ""}.`
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[12.5px] text-slate-800">
                  <thead>
                    <tr>
                      <th className={thCls}>PO</th>
                      <th className={thCls}>Produk</th>
                      <th className={thCls}>{kolomTengah}</th>
                      <th className={thCls}>
                        {tab.key === "menunggu-bahan" ? "Status Purchasing" : "Status"}
                      </th>
                      <th className={thCls}>
                        {tab.key === "menunggu-bahan" ? "Petugas" : "Aksi"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {kartu.map((d) => {
                      const terlambat = !!d.dueDate && d.dueDate < today;
                      const soUtama = d.kledoNo && d.kledoNo !== d.id ? d.kledoNo : d.id;
                      const berjalan = berjalanOf(d);
                      const pill: Pill = vendorTab
                        ? {
                            text:
                              d.pipeline.qcStatus === "perbaikan"
                                ? "Perbaikan sesudah reject QC"
                                : stageStatusText(vendorTab, berjalan),
                            cls:
                              d.pipeline.qcStatus === "perbaikan"
                                ? PILL.bad
                                : stageStatusCls(berjalan),
                          }
                        : statusPill(d, tab.key, bomChecks.get(d.id));
                      return (
                        <tr key={d.id} className={terlambat ? "bg-red-50/60" : undefined}>
                          <td className={tdCls}>
                            <Link
                              href={`/po/${encodeURIComponent(d.id)}`}
                              className="font-bold text-[#1d4ed8] hover:underline"
                            >
                              {soUtama}
                            </Link>
                            {d.kledoNo && d.kledoNo !== d.id && (
                              <>
                                <br />
                                <small className="text-slate-500">PO: {d.id}</small>
                              </>
                            )}
                            {terlambat && (
                              <>
                                <br />
                                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                  Terlambat
                                </span>
                              </>
                            )}
                            <br />
                            <small className="text-slate-500">
                              {d.agingDays !== null && d.agingDays > 0
                                ? `sudah ${d.agingDays} hari di tahapan ini`
                                : "masuk tahapan ini hari ini"}
                              {d.dueDate ? ` • harus selesai ${formatDate(d.dueDate)}` : ""}
                            </small>
                          </td>
                          <td className={tdCls}>
                            <strong>{d.product}</strong>
                            <br />
                            <small className="text-slate-500">
                              {d.qty.toLocaleString("id-ID")} {d.unit} • {d.customer}
                            </small>
                          </td>
                          <td className={tdCls}>{selTengah(d)}</td>
                          <td className={tdCls}>
                            <span
                              className={`inline-block rounded-full px-2.5 py-[3px] text-xs font-bold ${pill.cls}`}
                            >
                              {pill.text}
                            </span>
                            {berjalan?.kendala && (
                              <span className="mt-1.5 block">
                                <span className="inline-block rounded-full bg-[#fee2e2] px-2.5 py-[3px] text-xs font-bold text-[#b91c1c]">
                                  Kendala: {berjalan.kendala}
                                  {berjalan.kendalaEta
                                    ? ` • perkiraan selesai ${formatDate(berjalan.kendalaEta)}`
                                    : ""}
                                </span>
                              </span>
                            )}
                          </td>
                          <td className={tdCls}>
                            {tab.key === "menunggu-bahan" ? (
                              <>
                                Purchasing
                                <span className="mt-1 block">
                                  <AntreanActions detail={d} tabKey={tab.key} user={user} users={users} />
                                </span>
                              </>
                            ) : (
                              <AntreanActions
                                detail={d}
                                tabKey={tab.key}
                                user={user}
                                users={users}
                                stages={stagesLite(d)}
                                gambar={gambarOf(d)}
                                vendorOptionsByProcess={vendorOptionsByProcess}
                                equipmentOptions={equipmentOptions}
                                finishingProcesses={finishingProcesses}
                                perakitanProcesses={perakitanProcesses}
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {tab.key === "menunggu-bahan" && kartu.length > 0 && (
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Pesan bahan dan ACC bisa jalan bersamaan asal BOM terisi — PO bisa naik ke Desain
                dengan badge <strong>Sudah ACC, bahan menyusul</strong>, dan{" "}
                <strong>Bahan Masuk</strong> di BOM dan Stock menutup kekurangan sampai stok cukup.
              </p>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
