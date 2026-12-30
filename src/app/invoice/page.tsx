import Link from "next/link";
import { loadInvoices, loadPos, loadVendors } from "@/lib/data";
import { setInvoiceStatus } from "@/app/actions";
import { batalInvoice, koreksiInvoice } from "@/app/actions-pembalikan";
import { sisaInvoice } from "@/lib/pembalikan";
import { InputPopup } from "@/components/InputPopup";
import { Card, CardBody, CardHeader, Field, Money, StatCard, btnGhost, filterBarCls, inputCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { HelpButton } from "@/components/HelpButton";
import { SortHeader, sortRows } from "@/components/SortHeader";
import { formatDate, rupiah } from "@/lib/format";
import { hasDb } from "@/db";
import { can, moduleLevel } from "@/lib/rbac";
import { loadLatestSync, formatSyncTimeWib } from "@/lib/sync-log";
import { InvoiceInputButtons } from "./InvoicePopups";
import { PROCESS_GROUPS, processGroupOf, processLabelWithGroup } from "@/lib/pipeline";

/**
 * Invoice Vendor (Amir 2026-12-24): tombol Upload Data oranye +
 * Input biru pojok kanan atas seperti PO, card biru sinkron manual
 * Kledo di tengah dari log. Invoice resmi di Kledo; catatan satu
 * data dipakai Register HPP dan Vendor History.
 */

export default async function InvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vendor?: string; status?: string; sort?: string; dir?: string; pesan?: string; galat?: string }>;
}) {
  const params = await searchParams;
  const [invoices, vendors, pos, sync] = await Promise.all([
    loadInvoices(),
    loadVendors(),
    loadPos(),
    loadLatestSync("invoice-vendor"),
  ]);
  const bolehKelola = can(await moduleLevel("Invoice"), "kelola");
  const belum = invoices.filter((i) => i.status === "belum");
  const totalBelum = belum.reduce((s, i) => s + i.amount, 0);
  const totalLunas = invoices.filter((i) => i.status === "lunas").reduce((s, i) => s + i.amount, 0);

  const q = (params.q ?? "").trim().toLowerCase();
  const vendorOptions = [...new Set(invoices.map((i) => i.vendor))].sort();
  const vendor = vendorOptions.includes(params.vendor ?? "") ? params.vendor! : "";
  const status = params.status === "belum" || params.status === "lunas" || params.status === "batal" ? params.status : "";
  const sort = params.sort ?? "tanggal";
  const dir = params.dir === "desc" ? "desc" : "asc";
  const rows = sortRows(
    invoices.filter((i) => {
      if (vendor && i.vendor !== vendor) return false;
      if (status && i.status !== status) return false;
      if (q && !(i.invoiceNo + " " + i.vendor + " " + i.poId + " " + i.kledoNo + " " + i.product + " " + i.process).toLowerCase().includes(q)) return false;
      return true;
    }),
    sort,
    dir,
    (i, k) =>
      k === "invoice" ? i.invoiceNo.toLowerCase()
      : k === "vendor" ? i.vendor.toLowerCase()
      : k === "po" ? (i.kledoNo || i.poId).toLowerCase()
      : k === "proses" ? processLabelWithGroup(i.process, i.kelompok).toLowerCase()
      : k === "nilai" ? i.amount
      : k === "status" ? i.status
      : i.date,
  );
  const head = (label: string, key: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} dir={dir} basePath="/invoice" params={params} className={className} />
  );
  const processes = [...new Map(vendors.flatMap((v) => v.processes.map((p) => [p.name, p.kelompok] as const))).entries()]
    .map(([name, kelompok]) => ({ name, kelompok }))
    .sort((a, b) => PROCESS_GROUPS.findIndex((g) => g.key === processGroupOf(a.name, a.kelompok)) - PROCESS_GROUPS.findIndex((g) => g.key === processGroupOf(b.name, b.kelompok)) || a.name.localeCompare(b.name, "id"));

  // Baris menunggu invoice (pratinjau): pekerjaan vendor selesai/berjalan
  // yang belum ada invoice tercatatnya untuk vendor + PO + proses itu.
  const invoiceCovered = (vendorId: number, poId: string, process: string) =>
    invoices.some(
      (i) => i.vendorId === vendorId && i.poId === poId && (!i.process || i.process === process),
    );
  const waitingAll = vendors.flatMap((v) =>
    [...v.queue, ...v.history]
      .filter((j) => !invoiceCovered(v.id, j.poId, j.process))
      .map((j) => ({
        vendorId: v.id,
        vendor: v.name,
        poId: j.poId,
        kledoNo: j.kledoNo,
        product: j.product,
        process: j.process,
        kelompok: j.kelompok,
      })),
  );
  const waiting = [...new Map(waitingAll.map((w) => [`${w.vendorId}|${w.poId}|${w.process}`, w])).values()]
    .filter((w) => {
      if (status === "lunas" || status === "batal") return false;
      if (vendor && w.vendor !== vendor) return false;
      if (q && !(w.vendor + " " + w.poId + " " + w.kledoNo + " " + w.product + " " + w.process).toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => (a.kledoNo || a.poId).localeCompare(b.kledoNo || b.poId) || a.vendor.localeCompare(b.vendor, "id"));

  return (
    <div>
      <div className={stickyTopCls}>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Invoice Vendor</h1>
              <HelpButton title="Invoice Vendor">
                <p>
                  Invoice resmi ada di Kledo — di sini nomor dan nilainya dicatat/disamakan untuk menyusun Register HPP dan
                  Vendor History. Satu invoice satu catatan, tidak dobel.
                </p>
              </HelpButton>
            </div>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
              Invoice resmi ada di Kledo — di sini nomor dan nilainya dicatat/disamakan untuk menyusun Register HPP dan
              Vendor History.
            </p>
          </div>
          {bolehKelola && hasDb && (
            <div className="ml-auto shrink-0">
              <InvoiceInputButtons
                vendors={vendors.filter((v) => v.active).map((v) => ({ id: v.id, name: v.name }))}
                pos={pos.map((p) => ({ id: p.id, kledoNo: p.kledoNo, product: p.product }))}
                processes={processes}
              />
            </div>
          )}
        </div>

        {params.pesan && (
          <p className="mb-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">{params.pesan}</p>
        )}
        {params.galat && (
          <p className="mb-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900">{params.galat}</p>
        )}

        <div className="mx-auto mb-2 w-fit max-w-full rounded-xl bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-2 text-center text-[14px] leading-snug font-bold text-white shadow-[0_2px_8px_rgba(29,78,216,0.35)]">
          {sync.kledo && (!sync.imporFile || sync.kledo.syncedAt >= sync.imporFile.syncedAt) ? (
            <>
              Sinkron Kledo: otomatis — terakhir {formatSyncTimeWib(sync.kledo.syncedAt)}
              {sync.kledo.lastPoNo && <> • invoice terakhir {sync.kledo.lastPoNo}</>}
            </>
          ) : sync.imporFile ? (
            <>
              Sinkron Kledo: sinkron manual — terakhir {formatSyncTimeWib(sync.imporFile.syncedAt)} •{" "}
              {sync.imporFile.poCount} invoice vendor masuk
              {sync.imporFile.lastPoNo && <> • invoice terakhir {sync.imporFile.lastPoNo}</>}
            </>
          ) : (
            <>Sinkron Kledo: belum pernah sinkron (otomatis belum terhubung).</>
          )}
        </div>

        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari invoice, vendor, SO/PO…" className={inputCls} />
          </Field>
          <Field label="Vendor">
            <AutoSelect name="vendor" defaultValue={vendor} className={inputCls}>
              <option value="">Semua vendor</option>
              {vendorOptions.map((x) => <option key={x} value={x}>{x}</option>)}
            </AutoSelect>
          </Field>
          <Field label="Status">
            <AutoSelect name="status" defaultValue={status} className={inputCls}>
              <option value="">Semua status</option>
              <option value="belum">Belum lunas</option>
              <option value="lunas">Lunas</option>
              <option value="batal">BATAL / koreksi</option>
            </AutoSelect>
          </Field>
          <Link href="/invoice" className={resetBtnCls}>Reset</Link>
          <span className="self-center text-xs font-semibold text-blue-800">{rows.length} invoice • {waiting.length} menunggu invoice</span>
        </form>
      </div>

      <div className="mt-3 mb-4 grid grid-cols-2 gap-3">
        <StatCard tone="red" label="Belum lunas" value={`${belum.length} invoice`} sub={rupiah(totalBelum)} />
        <StatCard tone="green" label="Sudah lunas" value={rupiah(totalLunas)} />
      </div>

      <Card>
        <CardHeader color="teal" title="Invoice Vendor per PO" />
        <CardBody>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                {head("Vendor / proses", "vendor")}
                {head("Untuk PO", "po")}
                {head("No. invoice vendor (Kledo)", "invoice")}
                {head("Nilai", "nilai")}
                {head("Tanggal", "tanggal")}
                <th className="px-3 py-2 text-[15px] font-bold text-black whitespace-nowrap">Status cocok</th>
                {head("Status lunas", "status")}
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.invoiceNo} className="border-b border-slate-100 hover:bg-blue-50/60">
                  <td className="px-3 py-2">
                    Vendor{" "}
                    <Link href={`/vendor/${i.vendorId}`} className="font-bold text-slate-900 hover:underline">{i.vendor}</Link>
                    {i.process ? ` — ${processLabelWithGroup(i.process, i.kelompok)}` : ""}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={`/po/${encodeURIComponent(i.poId)}`} className="font-bold text-slate-900 hover:underline">
                      {i.kledoNo && i.kledoNo !== i.poId ? i.kledoNo : i.poId}
                    </Link>
                    {i.kledoNo && i.kledoNo !== i.poId && <span className="block text-xs text-slate-500">PO: {i.poId}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{i.invoiceNo}</td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums"><Money value={i.amount} /></td>
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(i.date)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {i.amount < 0 ? (
                      <>
                        <strong className="text-rose-700">{i.source === "koreksi" ? "KOREKSI" : "PEMBALIK"} — dokumen pembalik</strong>
                        <span className="block max-w-[260px] text-[11px] whitespace-normal text-slate-500">{i.note}</span>
                      </>
                    ) : (
                      <>
                        <strong className="text-[#16a34a]">✓ Sama dengan Kledo</strong>
                        <span className="block text-[11px] text-slate-500">{i.source === "impor-file" ? "Upload Data" : "Input manual"}</span>
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${i.status === "batal" ? "bg-rose-700 text-white" : i.status === "lunas" ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
                      {i.status === "batal" ? "BATAL" : i.status === "lunas" ? "Lunas" : "Belum lunas"}
                    </span>
                    {i.amount > 0 && i.status !== "batal" && sisaInvoice(invoices, i) < i.amount && (
                      <span className="mt-0.5 block text-[11px] font-semibold text-rose-700">
                        sisa sesudah koreksi {rupiah(sisaInvoice(invoices, i))}
                      </span>
                    )}
                    {bolehKelola && hasDb && i.amount > 0 && i.status !== "batal" && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <form
                          action={async (fd) => {
                            "use server";
                            const { redirect } = await import("next/navigation");
                            const r = await setInvoiceStatus(fd);
                            redirect(`/invoice?${r.ok ? "pesan" : "galat"}=${encodeURIComponent(r.ok ? (r.message ?? "Status invoice tersimpan.") : (r.error ?? "Gagal mengubah status invoice."))}`);
                          }}
                        >
                          <input type="hidden" name="id" value={i.id} />
                          <input type="hidden" name="invoiceNo" value={i.invoiceNo} />
                          <input type="hidden" name="status" value={i.status === "lunas" ? "belum" : "lunas"} />
                          <button type="submit" className={`${btnGhost} px-2 py-0.5 text-xs`}>
                            {i.status === "lunas" ? "Batalkan lunas" : "Tandai lunas"}
                          </button>
                        </form>
                        <InputPopup
                          buttonLabel="Koreksi"
                          title={`Koreksi invoice ${i.invoiceNo}`}
                          sub={`Sisa nilai sekarang ${rupiah(sisaInvoice(invoices, i))}. Nilai benar tidak boleh melebihi sisa nilai asal.`}
                          submitLabel="Proses Koreksi"
                          action={koreksiInvoice}
                          variant="small"
                          gridClassName="sm:grid-cols-1"
                        >
                          <input type="hidden" name="invoiceId" value={i.id} />
                          <Field label="Nilai benar (Rp) *">
                            <input name="nilaiBaru" type="number" min="0" max={sisaInvoice(invoices, i)} required className={inputCls} />
                          </Field>
                          <Field label="Alasan koreksi *">
                            <input name="alasan" required className={inputCls} placeholder="mis. salah ketik nilai dari Kledo" />
                          </Field>
                          <p className="text-xs text-slate-600">
                            Selisihnya tercatat dokumen koreksi bernilai negatif — Register HPP berkurang persis
                            selisihnya, invoice asal tetap terbaca. Invoice resmi di Kledo disesuaikan keuangan di Kledo.
                          </p>
                        </InputPopup>
                        <InputPopup
                          buttonLabel="Batalkan"
                          title={`Batalkan invoice ${i.invoiceNo}?`}
                          sub={`Yang berbalik: Register HPP berkurang ${rupiah(sisaInvoice(invoices, i))} lewat dokumen pembalik ${i.invoiceNo}-BATAL.`}
                          submitLabel="Proses Batal"
                          action={batalInvoice}
                          variant="small"
                          gridClassName="sm:grid-cols-1"
                        >
                          <input type="hidden" name="invoiceId" value={i.id} />
                          <Field label="Alasan pembatalan *">
                            <input name="alasan" required className={inputCls} placeholder="mis. invoice dobel / salah PO" />
                          </Field>
                          <p className="text-xs text-slate-600">
                            Invoice asal tidak dihapus — berlabel BATAL dan history pembaliknya terbaca.
                            Invoice resmi di Kledo disesuaikan keuangan di Kledo.
                          </p>
                        </InputPopup>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {waiting.map((w) => (
                <tr key={`menunggu-${w.vendorId}-${w.poId}-${w.process}`} className="border-b border-slate-100 hover:bg-blue-50/60">
                  <td className="px-3 py-2">
                    Vendor{" "}
                    <Link href={`/vendor/${w.vendorId}`} className="font-bold text-slate-900 hover:underline">{w.vendor}</Link>
                    {w.process ? ` — ${processLabelWithGroup(w.process, w.kelompok)}` : ""}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={`/po/${encodeURIComponent(w.poId)}`} className="font-bold text-slate-900 hover:underline">
                      {w.kledoNo && w.kledoNo !== w.poId ? w.kledoNo : w.poId}
                    </Link>
                    {w.kledoNo && w.kledoNo !== w.poId && <span className="block text-xs text-slate-500">PO: {w.poId}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-400">belum ada</td>
                  <td className="px-3 py-2 whitespace-nowrap">Rp …</td>
                  <td className="px-3 py-2 whitespace-nowrap">—</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <strong className="text-[#ea580c]">Menunggu invoice vendor</strong>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-400">—</td>
                </tr>
              ))}
              {rows.length === 0 && waiting.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-sm text-slate-500">Tidak ada invoice vendor yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          Invoice vendor resmi diterbitkan/dicatat di Kledo. Di OperationKu invoice itu hanya dicatat dan dicocokkan
          nomor + nilainya per PO/proses — gunanya membantu menyusun <strong>Register HPP</strong>, bukan menerbitkan
          tagihan sendiri.
        </p>
        </CardBody>
      </Card>
    </div>
  );
}
