import Link from "next/link";
import { loadHppList } from "@/lib/data";
import { Card, CardBody, Money, PageTitle } from "@/components/ui";

export default async function HppPage() {
  const list = await loadHppList();
  return (
    <div>
      <PageTitle
        title="Register HPP"
        sub="Perhitungan biaya per PO: Bahan + Proses 1, 2, 3, dst + Ongkir + Biaya Lain. Ongkir dan biaya lain dipisah dan opsional."
      />
      <div className="space-y-3">
        {list.map(({ po, hpp }) => (
          <Card key={po.id}>
            <CardBody>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link href={`/po/${po.id}`} className="text-base font-bold text-blue-800 hover:underline">
                  {po.id} — {po.product}
                </Link>
                <p className="text-sm text-slate-500">
                  {po.customer} • {po.qty.toLocaleString("id-ID")} {po.unit}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Bahan <Money value={hpp.materialCost} /> + Proses <Money value={hpp.processCost} /> + Ongkir{" "}
                  <Money value={hpp.shippingCost} /> + Biaya lain <Money value={hpp.otherCost} />
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-slate-500 uppercase">Total HPP</p>
                <p className="text-[clamp(1rem,5vw,1.25rem)] leading-tight font-bold">
                  <Money value={hpp.total} />
                </p>
                <p className="text-sm text-slate-500">
                  <Money value={hpp.perBox} /> / box
                </p>
              </div>
            </div>
            </CardBody>
          </Card>
        ))}
        {list.length === 0 && <p className="text-sm text-slate-500">Belum ada PO.</p>}
      </div>
      <p className="mt-4 text-sm text-slate-500">
        Contoh susunan di blueprint (angka ilustrasi, bukan data IKN): Bahan Rp2.500.000 + Cetak Rp800.000 + Laminating Glossy Rp450.000 +
        Pond Rp350.000 + Lem Box Rp300.000 + Ongkir Rp150.000 + Biaya lain Rp50.000 = Rp4.600.000 untuk 1.000 box, HPP per box Rp4.600.
      </p>
    </div>
  );
}
