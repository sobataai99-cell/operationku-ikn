import Link from "next/link";
import { loadInvoices } from "@/lib/data";
import { setInvoiceStatus } from "@/app/actions";
import { Card, Money, PageTitle, btnGhost } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { hasDb } from "@/db";

export default async function InvoicePage() {
  const invoices = await loadInvoices();
  const belum = invoices.filter((i) => i.status === "belum");
  const totalBelum = belum.reduce((s, i) => s + i.amount, 0);
  const totalLunas = invoices.filter((i) => i.status === "lunas").reduce((s, i) => s + i.amount, 0);

  return (
    <div>
      <PageTitle title="Invoice Vendor" sub="Tagihan dari tiap vendor, terhubung ke PO dan tahap yang dikerjakannya. Satu tahap boleh punya lebih dari satu invoice." />

      <div className="mb-4 grid grid-cols-2 gap-3">
        <Card>
          <p className="text-xs font-semibold text-slate-500 uppercase">Belum lunas</p>
          <p className="mt-1 text-2xl font-bold">
            {belum.length} invoice • <Money value={totalBelum} />
          </p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500 uppercase">Sudah lunas</p>
          <p className="mt-1 text-2xl font-bold">
            <Money value={totalLunas} />
          </p>
        </Card>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                <th className="py-2 pr-2">Invoice</th>
                <th className="py-2 pr-2">Vendor</th>
                <th className="py-2 pr-2">PO / Produk</th>
                <th className="py-2 pr-2">Proses</th>
                <th className="py-2 pr-2">Tanggal</th>
                <th className="py-2 pr-2">Jumlah</th>
                <th className="py-2 pr-2">Status</th>
                <th className="py-2">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.invoiceNo} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-2 font-semibold">{i.invoiceNo}</td>
                  <td className="py-2 pr-2">{i.vendor}</td>
                  <td className="py-2 pr-2">
                    <Link href={`/po/${i.poId}`} className="font-semibold text-blue-700 hover:underline">
                      {i.poId}
                    </Link>{" "}
                    <span className="text-slate-500">{i.product}</span>
                  </td>
                  <td className="py-2 pr-2">{i.process || "—"}</td>
                  <td className="py-2 pr-2">{formatDate(i.date)}</td>
                  <td className="py-2 pr-2">
                    <Money value={i.amount} />
                  </td>
                  <td className="py-2 pr-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${i.status === "lunas" ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
                      {i.status === "lunas" ? "Lunas" : "Belum lunas"}
                    </span>
                  </td>
                  <td className="py-2">
                    {i.status !== "lunas" && (
                      <form action={async (fd) => { "use server"; await setInvoiceStatus(fd); }}>
                        <input type="hidden" name="id" value={i.id} />
                        <input type="hidden" name="status" value="lunas" />
                        <input type="hidden" name="poId" value={i.poId} />
                        <button type="submit" className={btnGhost + " !px-3 !py-1 text-xs"} disabled={!hasDb}>
                          Tandai lunas
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-slate-500">
          Invoice baru dicatat dari halaman Detail PO (supaya langsung terhubung ke tahapnya), atau dari menu Invoice setelah PO dipilih.
        </p>
      </Card>
    </div>
  );
}
