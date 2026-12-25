import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { loadMaterials, loadPoDetail, loadPos, type PoDetail } from "@/lib/data";
import { getSessionUser } from "@/lib/auth";
import { antreanTabByKey, visibleAntreanTabs } from "@/lib/antrean";
import { pipelinePoint, stageLabel } from "@/lib/pipeline";
import { checkBomQueue, confirmationQueue, isMenungguBahan, type BomCheck } from "@/lib/bom-stock";
import { formatDate, todayIso } from "@/lib/format";
import { Card, CardBody, CardHeader, Empty, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { PipelineMarker } from "@/components/PipelineMarker";
import { AntreanActions } from "../AntreanActions";
import { loadPisauPond, loadPondVendors } from "@/lib/pisau-pond";

/**
 * Antrean Produksi per sub-menu sidebar (Amir 2026-12-24): Menunggu
 * Bahan, Desain & SPK, Cetak, Finishing, Pond, QC & Packing,
 * Pengiriman. Satu data PO yang sama dengan papan pantau — aksi di
 * sini memindahkan PO ke sub-menu berikutnya. Menunggu Bahan tanpa
 * tombol ACC; status purchasing sama persis dengan BOM dan Stock.
 * Kepala kartu oranye seragam + penjelasan spesifik tiap tahap +
 * pill Status spesifik per PO persis pratinjau (Amir 2026-12-25),
 * keterangan memakai jabatan, bukan nama orang.
 */

/** Kepala kartu + penjelasan spesifik tiap tahap (jabatan, bukan nama). */
const TAHAP_INFO: Record<string, { head: string; desc: string }> = {
  "menunggu-bahan": {
    head: "Menunggu Bahan • Dikawal tim Purchasing",
    desc: "Hanya PO yang bahannya belum ada: BOM belum diisi, stok kurang, sudah ACC bahan menyusul, atau dipesan menunggu datang. PO stok cukup yang belum ACC tetap di Bill Of Material menunggu ACC Purchasing — tidak tampil di sini. Di sini tidak ada tombol ACC.",
  },
  desain: {
    head: "Desain & SPK • Desain (ACC) / Admin SPK (SPK)",
    desc: "PO yang bahannya sudah ACC di menu BOM dan Stock naik ke sini. Desain mengurus ACC desain ke pelanggan dan percetakan, sesudah itu Admin SPK menerbitkan SPK — PO lanjut ke sub-menu Cetak.",
  },
  cetak: {
    head: "Cetak • PIC Koordinator Vendor, vendor terpantau",
    desc: "Mulai Cetak PIC-nya Koordinator Vendor, vendor yang mengerjakan tetap terpantau siapa. Alur per PO: diterima vendor → dikerjakan → selesai, lalu lanjut ke tahapan berikutnya yang dicentang sejak PO — PO tanpa finishing langsung ke Pond.",
  },
  finishing: {
    head: "Finishing • PIC Koordinator Vendor, vendor terpantau",
    desc: "Finishing bisa 1–5 proses atau tidak ada, dipilih sejak Input PO dan tampil sebagai kepingan berurutan; vendor tiap kepingan ditentukan Koordinator Vendor. PO tanpa finishing tidak masuk sub-menu ini. Selesaikan kepingan yang berjalan, sesudah semua tuntas PO lanjut ke tahapan berikutnya yang dicentang.",
  },
  pond: {
    head: "Pond • PIC Koordinator Vendor, vendor terpantau",
    desc: "Pond hanya dilalui PO yang mencentangnya sejak Input PO. PIC Koordinator Vendor menentukan vendor pond sekaligus pisau pond yang dipakai dalam satu pop-up — posisi pisau berubah otomatis ke vendor itu dan riwayatnya tercatat (pisau boleh kosong, alur tetap jalan). Selesai pond PO lanjut ke tahapan berikutnya yang dicentang, pisau tetap di vendor terakhir.",
  },
  "qc-packing": {
    head: "QC & Packing • Petugas QC ditunjuk per PO",
    desc: "QC oleh petugas yang ditunjuk per PO. Lolos QC lanjut packing; reject diputuskan Koordinator Vendor per kejadian. Selesai packing PO lanjut ke sub-menu Pengiriman.",
  },
  pengiriman: {
    head: "Pengiriman • PIC Pengiriman",
    desc: "Surat jalan dibuat dari OperationKu, PIC-nya Pengiriman. Tandai terkirim, sesudah bukti terima tercatat PO Selesai — produksi + pengiriman tuntas.",
  },
};

type Pill = { text: string; cls: string };
const PILL = {
  tunggu: "bg-[#ffedd5] text-[#c2410c]",
  kerja: "bg-[#dbeafe] text-[#1e40af]",
  ok: "bg-[#dcfce7] text-[#15803d]",
  bad: "bg-[#fee2e2] text-[#b91c1c]",
} as const;

/** Pill Status spesifik per PO sesuai keadaan riilnya di tahap ini. */
function statusPill(d: PoDetail, tabKey: string, bom?: BomCheck): Pill {
  const pl = d.pipeline;
  if (tabKey === "menunggu-bahan") {
    if (d.bomItems.length === 0) return { text: "BOM belum diisi", cls: PILL.tunggu };
    if (bom?.alreadyAcc) return { text: "Sudah ACC — bahan menyusul", cls: PILL.kerja };
    if (d.purchasingStatus === "dipesan") return { text: "Dipesan — menunggu bahan datang", cls: PILL.kerja };
    return { text: "Belum dipesan", cls: PILL.bad };
  }
  if (tabKey === "desain") {
    if (!pl.designAccCustomerAt || !pl.designAccPrintAt) return { text: "Menunggu ACC desain", cls: PILL.tunggu };
    if (!pl.spkNo) return { text: "Menunggu SPK Admin SPK", cls: PILL.kerja };
    return { text: "SPK terbit", cls: PILL.ok };
  }
  if (tabKey === "cetak" || tabKey === "finishing" || tabKey === "pond") {
    const open = d.currentVendorStage;
    if (pl.qcStatus === "perbaikan") return { text: "Perbaikan sesudah reject QC", cls: PILL.bad };
    if (!open) {
      return tabKey === "finishing"
        ? { text: "Menunggu vendor ditentukan Koordinator Vendor", cls: PILL.tunggu }
        : { text: "Belum ada tahap vendor berjalan", cls: PILL.tunggu };
    }
    if (open.status === "dikirim") return { text: "Menunggu diterima vendor", cls: PILL.tunggu };
    if (open.status === "diterima") return { text: "Sudah diterima vendor", cls: PILL.kerja };
    if (tabKey === "finishing") return { text: `${open.process} berjalan — Vendor ${open.vendor}`, cls: PILL.kerja };
    return { text: "Sedang dikerjakan vendor", cls: PILL.kerja };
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
  searchParams: Promise<{ q?: string; vendor?: string; pesan?: string; galat?: string }>;
}) {
  const { tahap } = await routeParams;
  const params = await searchParams;
  const tab = antreanTabByKey(tahap);
  if (!tab) notFound();
  if (tab.key !== tahap) redirect(tab.href);

  const [user, pos] = await Promise.all([getSessionUser(), loadPos()]);
  const details = (await Promise.all(pos.map((p) => loadPoDetail(p.id)))).filter(
    (d): d is PoDetail => d !== null,
  );
  const pisauOptions =
    tab.key === "pond"
      ? (await loadPisauPond()).map((x) => ({
          id: x.id,
          sku: x.sku,
          name: x.name,
          customer: x.customer,
          vendorId: x.vendorId,
          positionLabel: x.positionLabel,
          condition: x.condition,
          currentPoLabel: x.currentPo?.label ?? "",
        }))
      : [];
  const pondVendors = tab.key === "pond" ? await loadPondVendors() : [];
  const users = db
    ? (await db.select().from(schema.users).orderBy(asc(schema.users.name))).map((u) => ({
        name: u.name,
        username: u.username,
        role: u.role,
      }))
    : [];

  const aktif = details.filter((d) => d.pipelineStage < 9);
  const isQcOfficer =
    !!user && aktif.some((d) => d.pipelineStage === 7 && d.pipeline.qcOfficerUsername === user.username);
  const tabs = visibleAntreanTabs(user?.role ?? "", isQcOfficer);
  const bolehLihat = tabs.some((t) => t.key === tab.key);

  const q = (params.q ?? "").trim().toLowerCase();
  const vendor = (params.vendor ?? "").trim();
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
  const vendorOptions = [...new Set(kartu.map((d) => d.currentVendor).filter(Boolean))].sort();
  if (vendor) kartu = kartu.filter((d) => d.currentVendor === vendor);
  if (q) {
    kartu = kartu.filter((d) =>
      [d.id, d.kledoNo, d.customer, d.product, d.currentVendor, d.spkNo].join(" ").toLowerCase().includes(q),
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

  const info = TAHAP_INFO[tab.key] ?? { head: tab.label, desc: `Di tangan ${tab.owner}.` };

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Antrean Produksi — {tab.label}</h1>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">{info.desc}</p>
        </div>
        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari SO, PO, pelanggan, produk…" className={inputCls} />
          </Field>
          {(tab.key === "cetak" || tab.key === "finishing" || tab.key === "pond") && (
            <Field label="Vendor">
              <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
                <option value="">Semua vendor</option>
                {vendorOptions.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </AutoSelect>
            </Field>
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
          <CardHeader
            title={info.head}
            sub={`${kartu.length} PO • urut prioritas: terlambat & paling lama menunggu di atas • selesai di sini, PO pindah ke sub-menu berikutnya`}
            color="orange"
          />
          <CardBody>
            {tab.key === "menunggu-bahan" && (
              <p className="mb-3 text-xs leading-relaxed text-slate-600">
                Sub-menu ini hanya untuk <strong>PO yang bahannya belum ada</strong>: BOM belum diisi, stok kurang,
                sudah ACC bahan menyusul, atau dipesan menunggu datang. PO yang stoknya sudah cukup tetapi belum ACC
                tetap di <strong>Bill Of Material</strong> menunggu ACC Purchasing — tidak tampil di sini. Konfirmasi
                bahan dan <strong>ACC naik ke Desain</strong> dilakukan di menu <strong>BOM dan Stock</strong> — di
                sini <strong>tidak ada tombol ACC</strong>. Sesudah bahan datang sampai cukup, PO hilang dari sub-menu
                ini.
              </p>
            )}
            {kartu.length === 0 ? (
              <Empty text={`Tidak ada PO menunggu di tahapan ${tab.label}${q || vendor ? " sesuai saringan" : ""}.`} />
            ) : (
              <div className="space-y-3">
                {kartu.map((d) => {
                  const terlambat = !!d.dueDate && d.dueDate < today;
                  const soUtama = d.kledoNo && d.kledoNo !== d.id ? d.kledoNo : d.id;
                  return (
                    <article
                      key={d.id}
                      className={`rounded-xl border p-3 ${terlambat ? "border-red-300 bg-red-50/50" : "border-slate-200 bg-slate-50"}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/po/${encodeURIComponent(d.id)}`} className="text-base font-bold text-blue-800 hover:underline">
                            {soUtama}
                          </Link>
                          {d.kledoNo && d.kledoNo !== d.id && <span className="ml-2 text-xs text-slate-500">PO: {d.id}</span>}
                          {d.spkNo && <span className="ml-2 text-xs text-slate-500">{d.spkNo}</span>}
                          <p className="mt-0.5 text-sm text-slate-800">
                            <strong>{d.product}</strong> • {d.customer} • {d.qty.toLocaleString("id-ID")} {d.unit}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {d.currentVendor && d.pipelineStage >= 4 && d.pipelineStage <= 6 ? (
                              <>Vendor <strong>{d.currentVendor}</strong> • </>
                            ) : null}
                            {d.queue ? <>{d.queue.action} • </> : null}
                            {d.agingDays !== null && d.agingDays > 0
                              ? `sudah ${d.agingDays} hari di tahapan ini`
                              : "masuk tahapan ini hari ini"}
                            {d.dueDate ? ` • harus selesai ${formatDate(d.dueDate)}` : ""}
                          </p>
                        </div>
                        <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          {(() => {
                            const pill = statusPill(d, tab.key, bomChecks.get(d.id));
                            return (
                              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${pill.cls}`}>
                                {tab.key === "menunggu-bahan" ? `Status Purchasing: ${pill.text}` : pill.text}
                              </span>
                            );
                          })()}
                          {terlambat && (
                            <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Terlambat</span>
                          )}
                        </span>
                      </div>
                      {tab.key === "menunggu-bahan" &&
                        (() => {
                          const bom = bomChecks.get(d.id);
                          return (
                            <div className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700">
                              {d.bomItems.length === 0 ? (
                                <p>
                                  <strong>BOM belum diisi</strong> — menunggu Purchasing input BOM di menu BOM dan Stock.
                                </p>
                              ) : bom && bom.lines.length > 0 ? (
                                <ul className="space-y-0.5">
                                  {bom.lines.map((l) => (
                                    <li key={l.item.id}>
                                      <strong>{l.item.material}</strong> — kebutuhan{" "}
                                      {l.item.qty.toLocaleString("id-ID")} {l.item.unit}, stok{" "}
                                      {l.totalStock.toLocaleString("id-ID")} {l.item.unit}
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
                              ) : (
                                <p>
                                  {d.bomItems
                                    .map((b) => `${b.material} — kebutuhan ${b.qty.toLocaleString("id-ID")} ${b.unit}`)
                                    .join(" • ")}
                                </p>
                              )}
                            </div>
                          );
                        })()}
                      <div className="mt-2 max-w-xl">
                        <PipelineMarker
                          stage={d.pipelineStage}
                          holder={d.pipelineHolder}
                          vendor={d.currentVendor}
                          finishingChips={d.finishingChips}
                          selectedStages={d.selectedStages}
                        />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Tahapan{" "}
                        {d.pipelineStage <= 2 && d.selectedStages.includes(2)
                          ? "PO & Cek Bahan"
                          : stageLabel(d.pipelineStage)}{" "}
                        • titik {pipelinePoint(d.pipelineStage, d.selectedStages).index} dari{" "}
                        {pipelinePoint(d.pipelineStage, d.selectedStages).total} tahapan yang dilalui • {d.doneCount}/
                        {d.stageCount} tahap vendor selesai
                      </p>
                      <div className="mt-2.5 border-t border-slate-200 pt-2.5">
                        <AntreanActions detail={d} tabKey={tab.key} user={user} users={users} pisauOptions={pisauOptions} pondVendors={pondVendors} />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
