import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPoDetail, loadProcesses, loadVendors, loadMaterials, STAGE_LABEL } from "@/lib/data";
import { addInvoice, addStage, saveHpp, updateStage, useMaterial } from "@/app/actions";
import { Card, CardBody, CardHeader, Money, PageTitle, PoStatusBadge, StageBadge, btnGhost, inputCls, labelCls } from "@/components/ui";
import { MasterSearch } from "@/components/MasterSearch";
import { AddStageFields } from "@/components/StageForms";
import { InputPopup } from "@/components/InputPopup";
import { formatDate, formatDateTimeWib, formatStamp } from "@/lib/format";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
import { PipelinePanel } from "./PipelinePanel";
import { isCetakProcess, isPondProcess, stageLabel } from "@/lib/pipeline";

const STAGE_OPTIONS = ["dikirim", "diterima", "dikerjakan", "selesai", "lanjut"] as const;

export default async function PoDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pesan?: string; galat?: string }>;
}) {
  const { id } = await params;
  const { pesan, galat } = await searchParams;
  const [detail, processes, vendors, bahan, user] = await Promise.all([
    loadPoDetail(id),
    loadProcesses(),
    loadVendors(),
    loadMaterials(),
    getSessionUser(),
  ]);
  if (!detail) notFound();
  const role = user?.role ?? "";
  const canRole = (...roles: string[]) => isFullAccessRole(role) || roles.includes(role);
  const canVendorStage = canRole("Koordinator Vendor", "Admin Produksi");
  const canAddStage = canRole("Koordinator Vendor");
  const canMaterial = canRole("Purchasing", "Koordinator Vendor");
  const canInvoice = canRole("Finance", "Koordinator Vendor");
  const canHpp = canRole("Finance");
  let users: { name: string; username: string; role: string }[] = [
    { name: "Humam", username: "humam", role: "Koordinator Vendor" },
  ];
  if (db) {
    try {
      const rows = await db.select().from(schema.users);
      users = rows.filter((u) => u.active).map((u) => ({ name: u.name, username: u.username, role: u.role }));
    } catch { /* pakai bawaan */ }
  }
  // Pilihan tahap vendor hanya tahapan yang dicentang sejak PO;
  // finishing hanya kepingan rencana (vendor ditentukan belakangan).
  const processesDilalui = processes.filter((x) => {
    const n = isCetakProcess(x.name) ? 4 : isPondProcess(x.name) ? 6 : 5;
    if (!detail.selectedStages.includes(n)) return false;
    if (n === 5 && detail.finishingPlan.length > 0) {
      return detail.finishingPlan.some((f) => f.toLowerCase() === x.name.toLowerCase());
    }
    return true;
  });
  const links = vendors.flatMap((v) =>
    v.processes.map((p) => ({
      processId: processes.find((x) => x.name === p.name)?.id ?? 0,
      vendorId: v.id,
      vendorName: v.name,
      starred: p.starred,
    })),
  );

  return (
    <div>
      <Link href="/po" className="text-sm font-semibold text-slate-600 hover:underline">
        ← Kembali ke Pesanan
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title={`${detail.kledoNo && detail.kledoNo !== detail.id ? detail.kledoNo : detail.id} — ${detail.product}`}
          sub={`${detail.customer} • PO: ${detail.id}${detail.kledoNo ? "" : " • SO Kledo belum ada"} • ${detail.qty.toLocaleString("id-ID")} ${detail.unit} • PO ${formatDate(detail.poDate)}${detail.dueDate ? ` • harus selesai ${formatDate(detail.dueDate)}` : ""}`}
        />
        <PoStatusBadge status={detail.status} />
      </div>
      {detail.notes && <p className="mb-4 text-sm text-slate-600">{detail.notes}</p>}
      {pesan && <p className="mb-4 rounded-xl bg-emerald-100 px-4 py-2.5 text-sm font-semibold text-emerald-900">{pesan}</p>}
      {galat && <p className="mb-4 rounded-xl bg-rose-100 px-4 py-2.5 text-sm font-semibold text-rose-900">{galat}</p>}

      <p className="mb-4 rounded-xl bg-blue-50 px-4 py-2.5 text-sm text-slate-700">
        Pengerjaan tahapan sehari-hari lewat menu{" "}
        <Link href="/antrean" className="font-bold text-blue-800 hover:underline">
          Antrean Produksi
        </Link>
        . Panel tahapan di bawah ini untuk Admin/Konsultan Sistem dan pemegang tahapan bila perlu mengubah langsung dari detail PO;
        halaman PO sendiri adalah papan pantau — tahapan terakhir, PIC, dan log perpindahannya.
      </p>

      <PipelinePanel detail={detail} user={user} users={users} />

      {/* Log perpindahan tahap bentuk live (Amir 2026-12-25: halaman
          Pesanan (PO) jangan diotak-atik, sudah oke). */}
      <Card className="mb-4">
        <CardHeader title="Log Perpindahan Tahap" />
        <CardBody className="px-0 py-0">
          {detail.events.length === 0 && (
            <p className="px-4 py-3 text-sm text-slate-500">Belum ada perpindahan tahapan tercatat.</p>
          )}
          <ol>
            {[...detail.events].reverse().map((e, idx, arr) => {
              const prev = arr[idx + 1];
              const selisih = (() => {
                if (!prev) return "";
                const ms = new Date(e.createdAt).getTime() - new Date(prev.createdAt).getTime();
                if (!Number.isFinite(ms) || ms < 0) return "";
                const menit = Math.round(ms / 60000);
                const hari = Math.floor(menit / 1440);
                const jam = Math.floor((menit % 1440) / 60);
                if (hari > 0) return jam > 0 ? `${hari} hari ${jam} jam` : `${hari} hari`;
                if (jam > 0) return `${jam} jam`;
                return menit > 0 ? `${menit} menit` : "kurang dari 1 menit";
              })();
              return (
                <li key={e.id} className="border-b border-slate-100 px-4 py-3 text-sm last:border-b-0">
                  <p className="font-bold text-slate-900">
                    {e.event}
                    <span className="font-semibold text-slate-500"> • {stageLabel(e.stage)}</span>
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-slate-500">
                    {e.actorName || "Sistem"}
                    {e.actorRole ? ` (${e.actorRole})` : ""} • {formatDateTimeWib(e.createdAt)}
                    {e.fromValue || e.toValue ? ` • ${e.fromValue || "—"} → ${e.toValue || "—"}` : ""}
                    {selisih ? ` • selisih dari perubahan sebelumnya ${selisih}` : ""}
                  </p>
                  {e.note && <p className="mt-0.5 text-[12.5px] text-slate-500">{e.note}</p>}
                </li>
              );
            })}
          </ol>
        </CardBody>
      </Card>

      {/* Garis riwayat tahap */}
      <Card className="mb-4">
        <CardHeader
          title="Garis riwayat — vendor yang dilalui"
          action={
            canAddStage ? (
              <InputPopup
                buttonLabel="+ Tambah tahap vendor"
                title="Tambah / sisipkan tahap vendor"
                sub="Tahapan mengikuti centangan sejak PO; kepingan finishing sesuai pilihan sejak PO, vendornya ditentukan Koordinator Vendor di sini. Pilihan vendor hanya menampilkan vendor yang bisa mengerjakan proses itu."
                submitLabel="Tambah tahap"
                action={addStage}
              >
                <AddStageFields poId={detail.id} processes={processesDilalui} links={links} />
              </InputPopup>
            ) : undefined
          }
        />
        <CardBody>
        <ol className="space-y-4">
          {detail.stages.map((s) => (
            <li key={s.id} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-800 text-sm font-bold text-white">{s.seq}</span>
                <span className="w-px flex-1 bg-slate-200" />
              </div>
              <div className="min-w-0 flex-1 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{s.process}</span>
                  <Link href={`/vendor/${vendors.find((v) => v.name === s.vendor)?.id ?? ""}`} className="text-sm font-semibold text-slate-700 hover:underline">
                    {s.vendor}
                  </Link>
                  <StageBadge status={s.status} />
                  {canVendorStage && (
                    <InputPopup
                      buttonLabel="Ubah"
                      variant="small"
                      title={`Update tahap ${s.seq} — ${s.process}`}
                      sub={s.vendor}
                      submitLabel="Simpan update"
                      action={updateStage}
                    >
                      <input type="hidden" name="stageId" value={s.id} />
                      <input type="hidden" name="poId" value={detail.id} />
                      <div>
                        <label className={labelCls}>Status</label>
                        <select name="status" defaultValue={s.status} className={inputCls}>
                          {STAGE_OPTIONS.map((o) => (
                            <option key={o} value={o}>
                              {STAGE_LABEL[o]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelCls}>Tanggal selesai</label>
                        <input name="dateOut" type="date" defaultValue={s.dateOut.slice(0, 10)} className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>Jumlah jadi</label>
                        <input name="qtyDone" type="number" min="0" defaultValue={s.qtyDone} className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>Jumlah reject / sampah</label>
                        <input name="qtyReject" type="number" min="0" defaultValue={s.qtyReject} className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>Catatan internal</label>
                        <input name="note" defaultValue={s.note} className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>Catatan vendor</label>
                        <input name="vendorNote" defaultValue={s.vendorNote} className={inputCls} />
                      </div>
                    </InputPopup>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-slate-600">
                  Masuk:{" "}
                  {formatStamp(
                    s.dateIn,
                    [...detail.events].reverse().find((e) => e.event === `Tahap ${s.process} ditambahkan — vendor ${s.vendor} (SPK didistribusikan)`)?.createdAt,
                  )}
                  {s.dateOut
                    ? ` • Selesai: ${formatStamp(
                        s.dateOut,
                        [...detail.events]
                          .reverse()
                          .find((e) => e.event === `Tahap ${s.process} → selesai` || e.event === `Tahap ${s.process} → lanjut`)?.createdAt,
                      )}`
                    : ""}
                  {s.days !== null ? ` • Lama: ${s.days} hari` : s.daysRunning !== null ? ` • Sudah ${s.daysRunning} hari` : ""}
                </p>
                <p className="text-sm text-slate-600">
                  Masuk {s.qtyIn.toLocaleString("id-ID")} • Jadi {s.qtyDone.toLocaleString("id-ID")} • Reject {s.qtyReject.toLocaleString("id-ID")}
                </p>
                {s.note && <p className="text-sm text-slate-600">Catatan: {s.note}</p>}
                {s.vendorNote && <p className="text-sm text-slate-600">Catatan vendor: {s.vendorNote}</p>}

              </div>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-sm text-slate-500">
          Total waktu: {detail.totalDays !== null ? `${detail.totalDays} hari` : "belum selesai"} • Total reject: {detail.totalReject}
        </p>


        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Bahan yang dipakai */}
        <Card>
          <CardHeader
            title="Bahan yang dipakai (sistem average)"
            action={
              canMaterial ? (
                <InputPopup
                  buttonLabel="+ Catat pemakaian bahan"
                  title="Catat pemakaian bahan"
                  submitLabel="Simpan pemakaian"
                  action={useMaterial}
                >
                  <input type="hidden" name="poId" value={detail.id} />
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Bahan</label>
                    <select name="sku" className={inputCls}>
                      {bahan.materials.map((m) => (
                        <option key={m.sku} value={m.sku}>
                          {m.name} — stok {m.qtyOnHand.toLocaleString("id-ID")} {m.unit}, rata-rata {m.avgCost.toLocaleString("id-ID")}/satuan
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Vendor tempat bahan dititipkan</label>
                    <MasterSearch
                      name="vendorId"
                      options={vendors.map((v) => ({ id: String(v.id), label: v.name }))}
                      placeholder="Ketik nama vendor… (kosongkan bila tidak dari titipan)"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Jumlah dipakai</label>
                    <input name="qty" type="number" min="1" required className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Catatan</label>
                    <input name="note" className={inputCls} />
                  </div>
                </InputPopup>
              ) : undefined
            }
          />
          <CardBody>
          {detail.usages.length === 0 && <p className="text-sm text-slate-500">Belum ada bahan yang dicatat untuk PO ini.</p>}
          <ul className="space-y-2 text-sm">
            {detail.usages.map((u, i) => (
              <li key={i} className="flex justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                <span>
                  <strong>{u.material}</strong> — {u.qty.toLocaleString("id-ID")} {u.unit} x <Money value={u.unitCost} /> (rata-rata saat dipakai)
                  <br />
                  <span className="text-slate-500">di {u.vendor || "—"}</span>
                </span>
                <Money value={u.amount} className="font-bold" />
              </li>
            ))}
          </ul>
          </CardBody>
        </Card>

        {/* Invoice tahap ini */}
        <Card>
          <CardHeader
            title="Invoice vendor PO ini"
            action={
              canInvoice ? (
                <InputPopup
                  buttonLabel="+ Catat invoice vendor"
                  title="Catat invoice vendor"
                  submitLabel="Simpan invoice"
                  action={addInvoice}
                >
                  <input type="hidden" name="poId" value={detail.id} />
                  <div>
                    <label className={labelCls}>Nomor invoice *</label>
                    <input name="invoiceNo" required className={inputCls} placeholder="INV-..." />
                  </div>
                  <div>
                    <label className={labelCls}>Vendor *</label>
                    <MasterSearch
                      name="vendorId"
                      options={vendors.map((v) => ({ id: String(v.id), label: v.name }))}
                      placeholder="Ketik nama vendor…"
                      required
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Tahap terkait</label>
                    <select name="stageId" className={inputCls}>
                      <option value="">— tanpa tahap —</option>
                      {detail.stages.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.seq}. {s.process} — {s.vendor}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Tanggal</label>
                    <input name="date" type="date" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Jumlah (Rp) *</label>
                    <input name="amount" type="number" min="1" required className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Catatan</label>
                    <input name="note" className={inputCls} />
                  </div>
                </InputPopup>
              ) : undefined
            }
          />
          <CardBody>
          {detail.invoices.length === 0 && <p className="text-sm text-slate-500">Belum ada invoice untuk PO ini.</p>}
          <ul className="space-y-2 text-sm">
            {detail.invoices.map((i) => (
              <li key={i.invoiceNo} className="flex justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                <span>
                  <strong>{i.invoiceNo}</strong> — {i.vendor} ({i.process || "tanpa tahap"})
                  <br />
                  <span className="text-slate-500">
                    {formatDate(i.date)} • {i.status === "lunas" ? "Lunas" : "Belum lunas"}
                  </span>
                </span>
                <Money value={i.amount} className="font-bold" />
              </li>
            ))}
          </ul>
          </CardBody>
        </Card>
      </div>

      {/* Register HPP */}
      <Card className="mt-4">
        <CardHeader
          title={`Register HPP — ${detail.id}`}
          action={
            canHpp ? (
              <InputPopup
                buttonLabel="Input ongkir & biaya lain"
                title="Ongkir & biaya lain"
                sub="Dipisah dari bahan dan proses, opsional. Isian terisi nilai sekarang."
                submitLabel="Simpan ongkir & biaya lain"
                action={saveHpp}
              >
                <input type="hidden" name="poId" value={detail.id} />
                <div>
                  <label className={labelCls}>Ongkir (Rp)</label>
                  <input name="shippingCost" type="number" min="0" defaultValue={detail.shippingCost} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Biaya lain (Rp)</label>
                  <input name="otherCost" type="number" min="0" defaultValue={detail.otherCost} className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Catatan</label>
                  <input name="note" defaultValue={detail.hppNote} className={inputCls} />
                </div>
              </InputPopup>
            ) : undefined
          }
        />
        <CardBody>
        <p className="mb-3 text-sm text-slate-500">
          Bahan dihitung dari qty terpakai x rata-rata saat dipakai. Proses dari invoice vendor tahap itu. Ongkir dan biaya lain dipisah dan
          opsional.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[15px] font-bold text-black uppercase">
                <th className="py-2 pr-2">Baris</th>
                <th className="py-2 pr-2">Perhitungan</th>
                <th className="py-2 text-right">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {detail.hpp.materialRows.map((r, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-2 pr-2 font-semibold">Bahan — {r.label}</td>
                  <td className="py-2 pr-2">
                    {r.qty.toLocaleString("id-ID")} {r.unit} x {r.unitCost.toLocaleString("id-ID")}
                  </td>
                  <td className="py-2 text-right">
                    <Money value={r.amount} />
                  </td>
                </tr>
              ))}
              {detail.hpp.materialRows.length === 0 && (
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-2 font-semibold">Bahan</td>
                  <td className="py-2 pr-2 text-slate-500">Belum ada pemakaian bahan</td>
                  <td className="py-2 text-right">Rp 0</td>
                </tr>
              )}
              {detail.hpp.processRows.map((r, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-2 pr-2 font-semibold">Proses — {r.label}</td>
                  <td className="py-2 pr-2 text-slate-500">
                    Invoice {r.invoiceNo} ({r.status === "lunas" ? "lunas" : "belum lunas"})
                  </td>
                  <td className="py-2 text-right">
                    <Money value={r.amount} />
                  </td>
                </tr>
              ))}
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Ongkir</td>
                <td className="py-2 pr-2 text-slate-500">Kolom sendiri, opsional</td>
                <td className="py-2 text-right">
                  <Money value={detail.shippingCost} />
                </td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Biaya lain</td>
                <td className="py-2 pr-2 text-slate-500">Kolom sendiri, opsional</td>
                <td className="py-2 text-right">
                  <Money value={detail.otherCost} />
                </td>
              </tr>
              <tr className="border-t-2 border-slate-900 font-bold">
                <td className="py-2 pr-2">Total HPP</td>
                <td className="py-2 pr-2">{detail.qty.toLocaleString("id-ID")} box</td>
                <td className="py-2 text-right">
                  <Money value={detail.hpp.total} />
                </td>
              </tr>
              <tr className="font-bold">
                <td className="py-2 pr-2">HPP per box</td>
                <td className="py-2 pr-2">Total / jumlah box</td>
                <td className="py-2 text-right">
                  <Money value={detail.hpp.perBox} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Link href="/hpp" className={btnGhost + " mt-4 inline-block"}>
          Lihat semua Register HPP →
        </Link>
        </CardBody>
      </Card>
    </div>
  );
}
