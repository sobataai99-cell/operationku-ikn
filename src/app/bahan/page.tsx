import { loadMaterials, loadVendors } from "@/lib/data";
import { addConsignment, addMaterial, receiveMaterial } from "@/app/actions";
import { can, moduleLevel } from "@/lib/rbac";
import { Card, CardBody, CardHeader, Field, Money, PageTitle, inputCls } from "@/components/ui";
import { InputPopup } from "@/components/InputPopup";
import { MasterSearch } from "@/components/MasterSearch";
import { formatDate } from "@/lib/format";
import { hasDb } from "@/db";

export default async function BahanPage() {
  const [{ materials, movements, consignments }, vendors] = await Promise.all([loadMaterials(), loadVendors()]);
  const bolehKelola = can(await moduleLevel("Bahan"), "kelola");
  const duplek = movements.filter((m) => m.materialSku === "DUPLEK-350");

  return (
    <div>
      <PageTitle
        title="Bahan & Titipan"
        sub="Bahan baku dititipkan langsung di vendor awal / vendor cetak. Satu kali pengadaan tidak pasti habis untuk satu PO — sisanya tercatat di sini."
        action={
          bolehKelola && hasDb ? (
            <div className="flex shrink-0 flex-wrap gap-2">
              <InputPopup
                buttonLabel="+ Bahan Baru"
                title="Tambah bahan baru (SKU baru)"
                submitLabel="Simpan bahan"
                action={addMaterial}
                variant="ghost"
              >
                <Field label="SKU *">
                  <input name="sku" required className={inputCls} placeholder="mis. DUPLEK-250" />
                </Field>
                <Field label="Nama bahan *">
                  <input name="name" required className={inputCls} placeholder="mis. Duplek 250gr" />
                </Field>
                <Field label="Satuan">
                  <input name="unit" defaultValue="lembar" className={inputCls} />
                </Field>
              </InputPopup>
              <InputPopup
                buttonLabel="+ Titip ke Vendor"
                title="Titip bahan ke vendor"
                sub="Titipan bukan pembelian baru — stok tidak berubah, hanya pindah tempat ke vendor."
                submitLabel="Simpan titipan"
                action={addConsignment}
                variant="ghost"
              >
                <Field label="Bahan">
                  <select name="sku" className={inputCls}>
                    {materials.map((m) => (
                      <option key={m.sku} value={m.sku}>
                        {m.name} — stok {m.qtyOnHand.toLocaleString("id-ID")} {m.unit}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Vendor penerima">
                  <MasterSearch
                    name="vendorId"
                    options={vendors.map((v) => ({ id: String(v.id), label: v.name }))}
                    placeholder="Ketik nama vendor…"
                    required
                  />
                </Field>
                <Field label="Jumlah titip">
                  <input name="qty" type="number" min="1" required className={inputCls} />
                </Field>
                <Field label="Tanggal">
                  <input name="date" type="date" className={inputCls} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Catatan">
                    <input name="note" className={inputCls} />
                  </Field>
                </div>
              </InputPopup>
              <InputPopup
                buttonLabel="+ Bahan Masuk"
                title="Bahan masuk (pembelian)"
                submitLabel="Simpan bahan masuk"
                action={receiveMaterial}
              >
                <div className="sm:col-span-2">
                  <Field label="Bahan">
                    <select name="sku" className={inputCls}>
                      {materials.map((m) => (
                        <option key={m.sku} value={m.sku}>
                          {m.name} ({m.sku})
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Jumlah masuk">
                  <input name="qty" type="number" min="1" required className={inputCls} />
                </Field>
                <Field label="Harga beli / satuan (Rp)">
                  <input name="unitCost" type="number" min="0" required className={inputCls} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Catatan">
                    <input name="note" className={inputCls} placeholder="mis. Pembelian dari Kledo" />
                  </Field>
                </div>
              </InputPopup>
            </div>
          ) : undefined
        }
      />

      <Card className="mb-4">
        <CardHeader title="Stok bahan — harga rata-rata tertimbang (average) per SKU" />
        <CardBody>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                <th className="py-2 pr-2">Bahan (SKU)</th>
                <th className="py-2 pr-2">Stok</th>
                <th className="py-2 pr-2">Rata-rata / satuan</th>
                <th className="py-2">Nilai stok</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((m) => (
                <tr key={m.sku} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-2 font-semibold">
                    {m.name} <span className="font-normal text-slate-500">({m.sku})</span>
                  </td>
                  <td className="py-2 pr-2">
                    {m.qtyOnHand.toLocaleString("id-ID")} {m.unit}
                  </td>
                  <td className="py-2 pr-2">
                    <Money value={m.avgCost} />
                  </td>
                  <td className="py-2">
                    <Money value={m.totalValue} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
          <p className="font-bold">Contoh perhitungan — Duplek 350gr (dari data contoh):</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-slate-600">
            <li>
              Masuk 1.000 lembar @ Rp100 → stok 1.000 lembar, rata-rata <strong>Rp100</strong>/lembar.
            </li>
            <li>
              Masuk lagi 1.000 lembar @ Rp200 → stok 2.000 lembar, rata-rata{" "}
              <strong>Rp150</strong>/lembar = (1.000×100 + 1.000×200) / 2.000.
            </li>
            <li>
              Dipakai 1.000 lembar (PO-001) + 500 lembar (PO-002) → stok tinggal 500 lembar, rata-rata <strong>tetap Rp150</strong>, nilai stok
              Rp75.000.
            </li>
          </ol>
          <p className="mt-2 text-slate-600">
            Pemakaian mengurangi stok, tapi rata-rata per satuan tidak berubah sampai ada pembelian baru. Biaya bahan di Register HPP memakai
            rata-rata saat bahan itu dipakai.
          </p>
        </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Riwayat masuk / pakai" />
          <CardBody>
          <ul className="space-y-2 text-sm">
            {movements.map((m, i) => (
              <li key={i} className="border-b border-slate-100 pb-2 last:border-0">
                <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-bold ${m.type === "masuk" ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
                  {m.type === "masuk" ? "Masuk" : "Pakai"}
                </span>
                <strong>{m.material}</strong> — {m.qty.toLocaleString("id-ID")} @ <Money value={m.unitCost} />
                <br />
                <span className="text-slate-500">
                  {formatDate(m.date)} • rata-rata {m.avgBefore.toLocaleString("id-ID")} → {m.avgAfter.toLocaleString("id-ID")} • stok{" "}
                  {m.qtyBefore.toLocaleString("id-ID")} → {m.qtyAfter.toLocaleString("id-ID")}
                  {m.poId ? ` • ${m.poId}` : ""} {m.note ? ` • ${m.note}` : ""}
                </span>
              </li>
            ))}
          </ul>
          {duplek.length > 0 && <p className="mt-2 text-xs text-slate-500">Riwayat Duplek 350gr di atas adalah bukti contoh average: 100 → 150.</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Titipan bahan di vendor" />
          <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                  <th className="py-2 pr-2">Bahan</th>
                  <th className="py-2 pr-2">Vendor</th>
                  <th className="py-2 pr-2">Titip</th>
                  <th className="py-2 pr-2">Terpakai</th>
                  <th className="py-2">Sisa</th>
                </tr>
              </thead>
              <tbody>
                {consignments.map((c, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-2 font-semibold">{c.material}</td>
                    <td className="py-2 pr-2">{c.vendor}</td>
                    <td className="py-2 pr-2">{c.qtyTitip.toLocaleString("id-ID")}</td>
                    <td className="py-2 pr-2">{c.qtyTerpakai.toLocaleString("id-ID")}</td>
                    <td className="py-2 font-bold">{c.sisa.toLocaleString("id-ID")} {c.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm text-slate-500">Titipan bukan pembelian baru — stok tidak berubah, hanya pindah tempat ke vendor. Catat titipan baru lewat tombol + Titip ke Vendor di atas.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
