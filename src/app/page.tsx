import Link from "next/link";
import { loadPos, loadVendors, loadMaterials, loadInvoices, type PoView } from "@/lib/data";
import { Card, CardBody, CardHeader, PoStatusBadge, StatCard, stickyStatsCls, stickyTopCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { formatDate, rupiah, todayIso } from "@/lib/format";
import { PHASES, pipelinePoint, pointOfStage, stageLabel, type QueueInfo } from "@/lib/pipeline";
import { getSessionUser } from "@/lib/auth";
import { menungguBahanChecks } from "@/lib/bom-stock";

/**
 * Dashboard pantau "sampai mana" (fase pratinjau Amir 2026-12-26):
 * papan fase PO & Cek Bahan → Desain → Cetak → Finishing & Pond →
 * Perakitan → QC, Packing & Kirim (9 titik rangkaian), ditambah kartu Register
 * HPP ungu — menunggu validasi Finance, bukan tahapan PO. Perhatian
 * hari ini per penanggung jawab dari pipeline nyata (antrean pengguna
 * login ditonjolkan paling atas), statistik nyambung pipeline. Isi
 * lama (PO berjalan, bahan hampir habis, invoice belum lunas, antrean
 * vendor, stok bahan) dipertahankan.
 */

type QueueGroup = QueueInfo & { pos: PoView[]; mine: boolean };

export default async function DashboardPage() {
  const [pos, vendors, bahan, invoices, user] = await Promise.all([
    loadPos(),
    loadVendors(),
    loadMaterials(),
    loadInvoices(),
    getSessionUser(),
  ]);
  const today = todayIso();

  const aktif = pos.filter((p) => p.pipelineStage < 10);
  const berjalan = pos.filter((p) => p.status === "berjalan");
  const terlambat = aktif.filter((p) => p.dueDate && p.dueDate < today);
  // Sama dengan sub-menu Menunggu Bahan: hanya BOM kosong / stok
  // kurang / sudah ACC menyusul; stok cukup belum ACC tidak dihitung.
  const menungguBahan = menungguBahanChecks(pos, bahan.positions).map((c) => c.po);
  const menungguValidasi = pos.filter((p) => p.pipelineStage >= 10 && !p.hppValidatedAt);
  const tersibuk = [...vendors].sort((a, b) => b.queue.length - a.queue.length)[0];
  const hampirHabis = bahan.consignments.filter((c) => c.sisa > 0 && c.sisa <= 500);
  const belumLunas = invoices.filter((i) => i.status === "belum");

  /* Papan 6 fase pratinjau: jumlah PO aktif, terlambat, terlama diam. */
  const papan = PHASES.map((fase) => {
    const isi = aktif.filter((p) => (fase.stages as readonly number[]).includes(p.pipelineStage));
    const telat = isi.filter((p) => p.dueDate && p.dueDate < today);
    const terlama = [...isi].sort((a, b) => (b.agingDays ?? -1) - (a.agingDays ?? -1))[0];
    return { fase, isi, telat, terlama };
  });

  /* Perhatian hari ini: antrean dikelompokkan per penanggung + pekerjaan. */
  const menungguIds = new Set(menungguBahan.map((p) => p.id));
  const groups = new Map<string, QueueGroup>();
  for (const p of aktif) {
    if (!p.queue) continue;
    // Satu definisi menunggu bahan: PO stok cukup belum ACC antreannya
    // "menunggu ACC BOM", bukan "menunggu bahan".
    const action =
      p.pipelineStage <= 2 && p.selectedStages.includes(2)
        ? menungguIds.has(p.id)
          ? "menunggu bahan"
          : "menunggu ACC BOM (stok cukup)"
        : p.queue.action;
    const key = `${p.queue.holderKey}|${p.queue.holderLabel}|${action}`;
    const g = groups.get(key);
    if (g) g.pos.push(p);
    else {
      groups.set(key, {
        ...p.queue,
        action,
        pos: [p],
        mine: !!user && p.queue.usernames.includes(user.username),
      });
    }
  }
  const antrean = [...groups.values()].sort((a, b) => {
    if (a.mine !== b.mine) return a.mine ? -1 : 1;
    return b.pos.length - a.pos.length;
  });

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Dashboard</h1>
              <HelpButton title="Dashboard">
                <p>Pantau semua PO sampai mana: papan fase rangkaian produksi, antrean tiap penanggung jawab, dan yang perlu perhatian hari ini.</p>
              </HelpButton>
            </div>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">Pantau semua PO sampai mana.</p>
          </div>
        </div>

        <div className={`${stickyStatsCls} lg:grid-cols-4`}>
          <StatCard
            tone="blue"
            label="PO aktif di pipeline"
            value={aktif.length}
            sub={`${berjalan.length} berstatus berjalan`}
          />
          <StatCard
            tone="red"
            label="Terlambat"
            value={terlambat.length}
            sub="lewat tanggal harus selesai, belum tuntas"
          />
          <StatCard
            tone="orange"
            label="Menunggu bahan / BOM"
            value={menungguBahan.length}
            sub={menungguBahan.map((p) => p.kledoNo || p.id).join(", ") || "tidak ada PO menunggu bahan"}
          />
          <StatCard
            tone="green"
            label="Register menunggu validasi"
            value={menungguValidasi.length}
            sub="PO Selesai, Register belum divalidasi Finance"
          />
        </div>
      </div>

      {/* Papan fase pratinjau — klik fase untuk daftar PO fase itu. */}
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
        {papan.map(({ fase, isi, telat, terlama }) => (
          <Link
            key={fase.key}
            href={`/po?fase=${fase.key}`}
            className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-[0_2px_8px_rgba(15,23,42,0.12)] transition hover:ring-2 hover:ring-blue-300"
            title={`Lihat PO fase ${fase.label}`}
          >
            <div className={`bg-gradient-to-r px-3 py-2 text-white ${fase.gradient}`}>
              <p className="text-xs font-bold tracking-wide uppercase">{fase.label}</p>
              <p className="text-[11px] text-white/85">
                Titik {[...new Set(fase.stages.map(pointOfStage))].join("–")} dari 9
              </p>
            </div>
            <div className="px-3 py-2.5">
              <p className="text-[clamp(1rem,5vw,1.875rem)] leading-tight font-bold break-words text-slate-900">
                {isi.length} <span className="text-sm font-semibold text-slate-500">PO</span>
              </p>
              {telat.length > 0 ? (
                <p className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
                  {telat.length} terlambat
                </p>
              ) : (
                <p className="mt-1 text-[11px] font-semibold text-emerald-700">Tidak ada yang terlambat</p>
              )}
              {terlama ? (
                <p className="mt-1.5 text-xs text-slate-600">
                  Terlama diam: <strong className="text-slate-900">{terlama.id}</strong> ({terlama.product})
                  {terlama.agingDays !== null && terlama.agingDays > 0
                    ? ` — sudah ${terlama.agingDays} hari di tahap ${stageLabel(terlama.pipelineStage)}`
                    : ` — di tahap ${stageLabel(terlama.pipelineStage)}`}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400">Kosong</p>
              )}
            </div>
          </Link>
        ))}
        {/* Register HPP: ungu, menunggu validasi Finance — bukan tahapan PO. */}
        <Link
          href="/hpp"
          className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-[0_2px_8px_rgba(15,23,42,0.12)] transition hover:ring-2 hover:ring-purple-300"
          title="Lihat Register HPP"
        >
          <div className="bg-gradient-to-r from-[#7c3aed] to-[#581c87] px-3 py-2 text-white">
            <p className="text-xs font-bold tracking-wide uppercase">Register HPP</p>
            <p className="text-[11px] text-white/85">Bukan tahapan PO</p>
          </div>
          <div className="px-3 py-2.5">
            <p className="text-[clamp(1rem,5vw,1.875rem)] leading-tight font-bold break-words text-[#7c3aed]">
              {menungguValidasi.length} <span className="text-sm font-semibold text-slate-500">PO</span>
            </p>
            <p className="mt-1 text-[11px] font-semibold text-purple-800">
              menunggu validasi Finance — bukan tahapan PO
            </p>
            {menungguValidasi.length > 0 ? (
              <p className="mt-1.5 text-xs text-slate-600">
                PO Selesai belum divalidasi:{" "}
                <strong className="text-slate-900">
                  {menungguValidasi.map((p) => p.kledoNo || p.id).join(", ")}
                </strong>
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-400">Tidak ada yang menunggu validasi</p>
            )}
          </div>
        </Link>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="PO sedang berjalan"
            action={
              <HelpButton title="PO sedang berjalan">
                <p>Klik PO untuk riwayat lengkap 9 titik tahapannya.</p>
              </HelpButton>
            }
          />
          <CardBody>
            {berjalan.length === 0 && <p className="text-sm text-slate-500">Tidak ada PO berjalan.</p>}
            <ul className="divide-y divide-slate-100">
              {berjalan.map((p) => (
                <li key={p.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link href={`/po/${encodeURIComponent(p.id)}`} className="font-bold text-blue-800 hover:underline">
                        {p.id} — {p.product}
                      </Link>
                      <p className="text-sm text-slate-500">
                        {p.customer} • {p.qty.toLocaleString("id-ID")} {p.unit} • harus selesai {formatDate(p.dueDate)}
                      </p>
                      <p className="text-sm text-slate-600">
                        Tahapan {pipelinePoint(p.pipelineStage, p.selectedStages).index}/
                        {pipelinePoint(p.pipelineStage, p.selectedStages).total}{" "}
                        <strong>
                          {p.pipelineStage <= 2 && p.selectedStages.includes(2)
                            ? "PO & Cek Bahan"
                            : stageLabel(p.pipelineStage)}
                        </strong>{" "}
                        • di tangan{" "}
                        <strong>{p.pipelineHolder}</strong>
                        {p.agingDays !== null && p.agingDays > 0 ? ` • sudah ${p.agingDays} hari di tahapan ini` : ""}
                      </p>
                    </div>
                    <PoStatusBadge status={p.status} />
                  </div>
                  {p.dueDate && p.dueDate < today && (
                    <p className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800">Terlambat</p>
                  )}
                </li>
              ))}
            </ul>
            <Link href="/po" className="mt-4 inline-block text-sm font-semibold text-blue-800 underline">
              Lihat semua pesanan →
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Perhatian hari ini"
            action={
              <HelpButton title="Perhatian hari ini">
                <p>Antrean tiap penanggung jawab dari pipeline. Klik untuk daftar PO-nya.</p>
              </HelpButton>
            }
          />
          <CardBody>
            {antrean.length === 0 && <p className="text-sm text-slate-500">Tidak ada antrean — semua PO tuntas.</p>}
            <ul className="space-y-2 text-sm">
              {antrean.map((g) => (
                <li key={`${g.holderKey}|${g.holderLabel}|${g.action}`}>
                  <Link
                    href={`/po?penanggung=${g.holderKey}`}
                    className={`block rounded-xl px-3 py-2 transition hover:ring-2 hover:ring-blue-300 ${
                      g.mine ? "bg-orange-50 ring-2 ring-orange-300" : "bg-slate-50"
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <strong className="text-slate-900">
                        {g.pos.length} PO {g.action}
                      </strong>
                      <span className="text-slate-600">— {g.holderLabel}</span>
                      {g.mine && (
                        <span className="rounded-full bg-gradient-to-r from-[#f97316] to-[#ea580c] px-2 py-0.5 text-[11px] font-bold text-white">
                          Antrean kamu
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {g.pos.map((p) => p.id).join(", ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            {(terlambat.length > 0 || hampirHabis.length > 0 || belumLunas.length > 0) && (
              <>
                <h3 className="mt-5 mb-2 text-sm font-bold">Lainnya yang perlu perhatian</h3>
                <ul className="space-y-2 text-sm">
                  {terlambat.map((p) => (
                    <li key={p.id} className="rounded-xl bg-red-50 px-3 py-2 text-red-900">
                      <Link href={`/po/${encodeURIComponent(p.id)}`} className="font-bold hover:underline">{p.id}</Link>{" "}
                      ({p.product}) melewati tanggal harus selesai {formatDate(p.dueDate)} — sekarang di tahap {stageLabel(p.pipelineStage)}, di tangan {p.pipelineHolder}.
                    </li>
                  ))}
                  {hampirHabis.map((c, i) => (
                    <li key={i} className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
                      Bahan <strong>{c.material}</strong> Di Vendor <strong>{c.vendor}</strong> tinggal <strong>{c.sisa.toLocaleString("id-ID")} {c.unit}</strong>.
                    </li>
                  ))}
                  {belumLunas.map((i) => (
                    <li key={i.invoiceNo} className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
                      Invoice vendor <strong>{i.invoiceNo}</strong> ({i.vendor}, {rupiah(i.amount)}) belum lunas.
                    </li>
                  ))}
                </ul>
              </>
            )}

            <h3 className="mt-5 mb-2 text-sm font-bold">Antrean vendor tersibuk</h3>
            {tersibuk && tersibuk.queue.length > 0 ? (
              <ul className="space-y-2 text-sm">
                {tersibuk.queue.map((q, i) => (
                  <li key={i} className="flex justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                    <span>
                      <Link href={`/po/${encodeURIComponent(q.poId)}`} className="font-semibold text-blue-800 hover:underline">
                        {q.poId}
                      </Link>{" "}
                      — {q.product} ({q.process}) di {tersibuk.name}
                    </span>
                    <span className="shrink-0 text-slate-500">{q.daysRunning ?? 0} hari</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">Tidak ada antrean di vendor tersibuk.</p>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Stok bahan (rata-rata tertimbang)" />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[15px] font-bold text-black uppercase">
                  <th className="py-2 pr-2">Bahan</th>
                  <th className="py-2 pr-2">Stok</th>
                  <th className="py-2 pr-2">Rata-rata / satuan</th>
                  <th className="py-2">Nilai stok</th>
                </tr>
              </thead>
              <tbody>
                {bahan.materials.map((m) => (
                  <tr key={m.sku} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-2 font-semibold">
                      {m.name} <span className="font-normal text-slate-500">({m.sku})</span>
                    </td>
                    <td className="py-2 pr-2">
                      {m.qtyOnHand.toLocaleString("id-ID")} {m.unit}
                    </td>
                    <td className="py-2 pr-2">{rupiah(m.avgCost)}</td>
                    <td className="py-2">{rupiah(m.totalValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Link href="/bahan" className="mt-3 inline-block text-sm font-semibold text-blue-800 underline">
            Buka BOM dan Stock →
          </Link>
        </CardBody>
      </Card>
    </div>
  );
}
