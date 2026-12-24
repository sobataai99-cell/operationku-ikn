import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { loadPoDetail, loadPos, type PoDetail } from "@/lib/data";
import { getSessionUser } from "@/lib/auth";
import { ANTREAN_TABS, antreanTabByKey, visibleAntreanTabs } from "@/lib/antrean";
import { stageLabel } from "@/lib/pipeline";
import { formatDate, todayIso } from "@/lib/format";
import { Card, CardBody, CardHeader, Empty, Field, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { PipelineMarker } from "@/components/PipelineMarker";
import { AntreanActions } from "./AntreanActions";

/**
 * Antrean Produksi (Amir 2026-12-24, usulan 1 kajian PrintPoint):
 * layar kerja per tahap — tiap tahap dipegang orang berbeda-beda
 * meskipun divendorkan, jadi tab yang tampil mengikuti kewenangan
 * tahap role yang login. Dashboard tetap layar pantau; di sini kartu
 * PO urut prioritas (terlambat/paling lama menunggu di atas) dengan
 * tombol aksi langsung. Data sama dengan pipeline, tidak ada dobel
 * input.
 */

export default async function AntreanPage({
  searchParams,
}: {
  searchParams: Promise<{ tahap?: string; q?: string; vendor?: string; pesan?: string; galat?: string }>;
}) {
  const params = await searchParams;
  const [user, pos] = await Promise.all([getSessionUser(), loadPos()]);
  const details = (await Promise.all(pos.map((p) => loadPoDetail(p.id)))).filter(
    (d): d is PoDetail => d !== null,
  );
  const users = db
    ? (await db.select().from(schema.users).orderBy(asc(schema.users.name))).map((u) => ({
        name: u.name,
        username: u.username,
        role: u.role,
      }))
    : [];

  const aktif = details.filter((d) => d.pipelineStage < 10);
  const isQcOfficer =
    !!user && aktif.some((d) => d.pipelineStage === 6 && d.pipeline.qcOfficerUsername === user.username);
  const tabs = visibleAntreanTabs(user?.role ?? "", isQcOfficer);
  const requested = antreanTabByKey(params.tahap ?? "");
  const tab = (requested && tabs.some((t) => t.key === requested.key) ? requested : tabs[0]) ?? null;

  const q = (params.q ?? "").trim().toLowerCase();
  const vendor = (params.vendor ?? "").trim();
  const today = todayIso();

  const isiTab = (t: (typeof ANTREAN_TABS)[number]) =>
    aktif.filter((d) => t.stages.includes(d.pipelineStage));

  let kartu = tab ? isiTab(tab) : [];
  const vendorOptions = [...new Set(kartu.map((d) => d.currentVendor).filter(Boolean))].sort();
  if (vendor) kartu = kartu.filter((d) => d.currentVendor === vendor);
  if (q) {
    kartu = kartu.filter((d) =>
      [d.id, d.kledoNo, d.customer, d.product, d.currentVendor, d.spkNo]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }
  // Urut prioritas: terlambat dulu (paling lewat tenggat di atas),
  // lalu paling lama diam di tahap ini, lalu tenggat terdekat.
  kartu = [...kartu].sort((a, b) => {
    const telatA = a.dueDate && a.dueDate < today ? 0 : 1;
    const telatB = b.dueDate && b.dueDate < today ? 0 : 1;
    if (telatA !== telatB) return telatA - telatB;
    if (telatA === 0 && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    const aging = (b.agingDays ?? 0) - (a.agingDays ?? 0);
    if (aging !== 0) return aging;
    return (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31");
  });

  const tabHref = (key: string) => {
    const qs = new URLSearchParams();
    qs.set("tahap", key);
    if (params.q) qs.set("q", params.q);
    return `/antrean?${qs.toString()}`;
  };

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Antrean Produksi</h1>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Pekerjaan per tahap untuk pemegangnya — yang terlambat dan paling lama menunggu di atas.
              Tab tampil sesuai kewenangan tahapmu.
            </p>
          </div>
        </div>

        {tabs.length > 0 && (
          <nav className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5" aria-label="Tab tahap antrean">
            {tabs.map((t) => {
              const jumlah = isiTab(t).length;
              const telat = isiTab(t).filter((d) => d.dueDate && d.dueDate < today).length;
              const active = tab?.key === t.key;
              return (
                <Link
                  key={t.key}
                  href={tabHref(t.key)}
                  aria-current={active ? "page" : undefined}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-bold whitespace-nowrap shadow-[0_2px_8px_rgba(15,23,42,0.15)] ${
                    active
                      ? "bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {t.label}{" "}
                  <span
                    className={`ml-1 rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                      active ? "bg-white/25 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {jumlah}
                  </span>
                  {telat > 0 && (
                    <span className="ml-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                      {telat} terlambat
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}

        {tab && (
          <form method="get" className={filterBarCls}>
            <input type="hidden" name="tahap" value={tab.key} />
            <Field label="Cari">
              <AutoSearchInput
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Cari nomor PO, pelanggan, produk…"
                className={inputCls}
              />
            </Field>
            {(tab.key === "cetak" || tab.key === "finishing") && (
              <Field label="Vendor">
                <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
                  <option value="">Semua vendor</option>
                  {vendorOptions.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </AutoSelect>
              </Field>
            )}
            <Link href={`/antrean?tahap=${tab.key}`} className={resetBtnCls}>
              Reset
            </Link>
          </form>
        )}
      </div>

      {params.pesan && (
        <p className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">
          {params.pesan}
        </p>
      )}
      {params.galat && (
        <p className="mb-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900">
          {params.galat}
        </p>
      )}

      {!tab ? (
        <Card>
          <CardHeader title="Belum ada antrean untuk role kamu" />
          <CardBody>
            <p className="text-sm text-slate-700">
              Role {user?.role ?? "kamu"} tidak memegang tahap produksi tertentu, jadi tidak ada tab
              antrean yang tampil. Pantauan keseluruhan ada di{" "}
              <Link href="/" className="font-semibold text-blue-800 underline">Dashboard</Link> dan
              daftar PO di{" "}
              <Link href="/po" className="font-semibold text-blue-800 underline">Pesanan (PO)</Link>.
              Bila kamu ditunjuk jadi petugas QC sebuah PO, tab QC akan muncul di sini.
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
              <Empty text={`Tidak ada PO menunggu di tahap ${tab.label}${q || vendor ? " sesuai saringan" : ""}.`} />
            ) : (
              <div className="space-y-3">
                {kartu.map((d) => {
                  const terlambat = !!d.dueDate && d.dueDate < today;
                  return (
                    <article
                      key={d.id}
                      className={`rounded-xl border p-3 ${
                        terlambat ? "border-red-300 bg-red-50/50" : "border-slate-200 bg-slate-50"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/po/${encodeURIComponent(d.id)}`}
                            className="text-base font-bold text-blue-800 hover:underline"
                          >
                            {d.id}
                          </Link>
                          {d.kledoNo && <span className="ml-2 text-xs text-slate-500">Kledo: {d.kledoNo}</span>}
                          {d.spkNo && <span className="ml-2 text-xs text-slate-500">{d.spkNo}</span>}
                          <p className="mt-0.5 text-sm text-slate-800">
                            <strong>{d.product}</strong> • {d.customer} • {d.qty.toLocaleString("id-ID")} {d.unit}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {d.currentVendor
                              ? <>Sekarang di <strong>{d.currentStage}</strong> — vendor <strong>{d.currentVendor}</strong> • </>
                              : null}
                            {d.queue ? <>{d.queue.action} • </> : null}
                            {d.agingDays !== null && d.agingDays > 0
                              ? `sudah ${d.agingDays} hari di tahap ini`
                              : "masuk tahap ini hari ini"}
                            {d.dueDate ? ` • harus selesai ${formatDate(d.dueDate)}` : ""}
                          </p>
                        </div>
                        {terlambat && (
                          <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                            Terlambat
                          </span>
                        )}
                      </div>
                      <div className="mt-2 max-w-md">
                        <PipelineMarker stage={d.pipelineStage} holder={d.pipelineHolder} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Tahap {Math.min(d.pipelineStage, 9)}/9 — {stageLabel(d.pipelineStage)} •{" "}
                        {d.doneCount}/{d.stageCount} tahap vendor selesai
                      </p>
                      <div className="mt-2.5 border-t border-slate-200 pt-2.5">
                        <AntreanActions detail={d} tabKey={tab.key} user={user} users={users} />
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
