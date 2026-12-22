import Link from "next/link";
import { loadPos } from "@/lib/data";
import { addPo } from "@/app/actions";
import { Card, CardBody, Field, PageTitle, PoStatusBadge, btnPrimary, filterBarCls, inputCls, labelCls, resetBtnCls, stickyTopCls } from "@/components/ui";
import { AutoSearchInput, AutoSelect } from "@/components/AutoFilter";
import { formatDate } from "@/lib/format";
import { hasDb } from "@/db";

export default async function PoListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const params = await searchParams;
  const pos = await loadPos();
  const q = (params.q ?? "").toLowerCase();
  const filtered = pos.filter((p) => {
    if (params.status && p.status !== params.status) return false;
    if (q && !(p.id + p.kledoNo + p.customer + p.product).toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div>
      <div className={stickyTopCls}>
        <PageTitle title="Pesanan (PO)" sub="Semua PO dari Kledo: nomor PO, pelanggan, produk, jumlah, posisi terakhir, dan status." />

        <form method="get" className={filterBarCls}>
          <Field label="Cari">
            <AutoSearchInput name="q" defaultValue={params.q ?? ""} placeholder="Cari nomor PO, pelanggan, produk…" className={inputCls} />
          </Field>
          <Field label="Status">
            <AutoSelect name="status" defaultValue={params.status ?? ""} className={inputCls}>
              <option value="">Semua status</option>
              <option value="berjalan">Berjalan</option>
              <option value="selesai">Selesai</option>
              <option value="terkirim">Terkirim</option>
            </AutoSelect>
          </Field>
          <a href="/po" className={resetBtnCls}>Reset</a>
        </form>
      </div>

      <div className="mt-2 space-y-3">
        {filtered.map((p) => (
          <Card key={p.id}>
            <CardBody>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link href={`/po/${p.id}`} className="text-base font-bold text-blue-800 hover:underline">
                  {p.id} — {p.product}
                </Link>
                <p className="text-sm text-slate-500">
                  No. Kledo: {p.kledoNo} • {p.customer} • {p.qty.toLocaleString("id-ID")} {p.unit} • PO {formatDate(p.poDate)}
                  {p.dueDate ? ` • harus selesai ${formatDate(p.dueDate)}` : ""}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Tahap: {p.doneCount}/{p.stageCount} selesai • Sedang di <strong>{p.currentStage}</strong>
                  {p.currentVendor ? ` (${p.currentVendor})` : ""}
                  {p.totalDays !== null ? ` • total ${p.totalDays} hari` : ""}
                  {p.totalReject > 0 ? ` • reject ${p.totalReject}` : ""}
                </p>
              </div>
              <PoStatusBadge status={p.status} />
            </div>
            </CardBody>
          </Card>
        ))}
        {filtered.length === 0 && <p className="text-sm text-slate-500">Tidak ada PO yang cocok.</p>}
      </div>

      <details className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <summary className="cursor-pointer text-base font-bold">+ Tambah PO manual (input minimal)</summary>
        <p className="mt-2 text-sm text-slate-500">
          Ini jalan terakhir. Kalau sinkron Kledo sudah tersambung (lihat Pengaturan), PO masuk otomatis dan formulir ini tidak perlu dipakai.
          {!hasDb && " Database belum terhubung, jadi penambahan belum bisa tersimpan."}
        </p>
        <form action={async (fd) => { "use server"; await addPo(fd); }} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="kledoNo">Nomor PO Kledo</label>
            <input id="kledoNo" name="kledoNo" className={inputCls} placeholder="mis. SO-2026-130" />
          </div>
          <div>
            <label className={labelCls} htmlFor="customer">Pelanggan *</label>
            <input id="customer" name="customer" required className={inputCls} placeholder="Nama pelanggan" />
          </div>
          <div>
            <label className={labelCls} htmlFor="product">Produk *</label>
            <input id="product" name="product" required className={inputCls} placeholder="mis. Box Kopi 250gr" />
          </div>
          <div>
            <label className={labelCls} htmlFor="qty">Jumlah *</label>
            <input id="qty" name="qty" type="number" min="1" required className={inputCls} placeholder="1000" />
          </div>
          <div>
            <label className={labelCls} htmlFor="unit">Satuan</label>
            <input id="unit" name="unit" defaultValue="box" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="poDate">Tanggal PO</label>
            <input id="poDate" name="poDate" type="date" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="dueDate">Tanggal harus selesai</label>
            <input id="dueDate" name="dueDate" type="date" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="notes">Catatan</label>
            <input id="notes" name="notes" className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className={btnPrimary} disabled={!hasDb}>
              Simpan PO
            </button>
          </div>
        </form>
      </details>
    </div>
  );
}
