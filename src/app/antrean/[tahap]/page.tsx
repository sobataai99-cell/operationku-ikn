import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { loadMaterials, loadPoDetail, loadPos, type PoDetail } from "@/lib/data";
import { getSessionUser } from "@/lib/auth";
import { antreanTabByKey, visibleAntreanTabs } from "@/lib/antrean";
import { stageLabel } from "@/lib/pipeline";
import { checkBomQueue, confirmationQueue } from "@/lib/bom-stock";
import { formatDate, todayIso } from "@/lib/format";
import { Card, CardBody, CardHeader, Empty, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { PipelineMarker } from "@/components/PipelineMarker";
import { AntreanActions } from "../AntreanActions";
import { loadPisauPond } from "@/lib/pisau-pond";

/**
 * Antrean Produksi per sub-menu sidebar (Amir 2026-12-24): Menunggu
 * Bahan, Desain & SPK, Cetak, Finishing, Pond, QC & Packing,
 * Pengiriman. Satu data PO yang sama dengan papan pantau — aksi di
 * sini memindahkan PO ke sub-menu berikutnya. Menunggu Bahan tanpa
 * tombol ACC; status purchasing sama persis dengan BOM dan Stock.
 */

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
          positionLabel: x.positionLabel,
          condition: x.condition,
        }))
      : [];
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

  let kartu = aktif.filter(
    (d) =>
      tab.stages.includes(d.pipelineStage) ||
      // Sudah ACC tetapi bahan menyusul: tetap dikawal di Menunggu Bahan.
      (tab.key === "menunggu-bahan" && d.bomShortages.length > 0),
  );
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

  // Menunggu Bahan: keadaan BOM/stok dari hitungan yang sama dengan
  // BOM dan Stock (satu data, tidak dobel).
  const bomState = new Map<string, string>();
  if (tab.key === "menunggu-bahan") {
    const { positions } = await loadMaterials();
    for (const c of checkBomQueue(confirmationQueue(pos), positions)) {
      bomState.set(
        c.po.id,
        c.state === "belum-bom"
          ? "BOM belum diisi"
          : c.alreadyAcc
            ? `Sudah ACC — bahan menyusul kurang ${c.po.bomShortages
                .map((x) => `${x.material} ${x.qty.toLocaleString("id-ID")} ${x.unit}`)
                .join(", ")}${c.po.purchasingStatus === "dipesan" ? " • dipesan, menunggu bahan datang" : " • belum dipesan"}`
            : c.state === "cukup"
              ? "Stok cukup — menunggu ACC Purchasing"
              : c.po.purchasingStatus === "dipesan"
                ? "Dipesan — menunggu bahan datang"
                : "Stok kurang — Purchasing pesan bahan",
      );
    }
  }

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Antrean Produksi — {tab.label}</h1>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
            Di tangan {tab.owner}. Pekerjaan yang terlambat dan paling lama menunggu di atas. Selesai di sini, PO pindah
            ke sub-menu berikutnya — satu data yang sama dengan papan pantau.
          </p>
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
          <CardHeader title="Sub-menu ini bukan kewenangan role kamu" />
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
            title={`Antrean ${tab.label} (${kartu.length} PO)`}
            sub={`Di tangan ${tab.owner} • urut prioritas: terlambat & paling lama menunggu di atas`}
          />
          <CardBody>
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
                            {bomState.get(d.id) ? <><strong>{bomState.get(d.id)}</strong> • </> : null}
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
                        {terlambat && (
                          <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Terlambat</span>
                        )}
                      </div>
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
                        Tahapan {stageLabel(d.pipelineStage)} dari {d.selectedStages.length + 2} tahapan yang dilalui • {d.doneCount}/{d.stageCount} tahap vendor selesai
                      </p>
                      <div className="mt-2.5 border-t border-slate-200 pt-2.5">
                        <AntreanActions detail={d} tabKey={tab.key} user={user} users={users} pisauOptions={pisauOptions} />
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
