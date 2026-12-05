import Link from "next/link";
import { loadHppList } from "@/lib/data";
import { Card, Money, PageTitle } from "@/components/ui";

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
          <Card key={po.id} className="!p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link href={`/po/${po.id}`} className="text-base font-bold text-stone-900 hover:underline">
                  {po.id} — {po.product}
                </Link>
                <p className="text-sm text-stone-500">
                  {po.customer} • {po.qty.toLocaleString("id-ID")} {po.unit}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  Bahan <Money value={hpp.materialCost} /> + Proses <Money value={hpp.processCost} /> + Ongkir{" "}
                  <Money value={hpp.shippingCost} /> + Biaya lain <Money value={hpp.otherCost} />
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-stone-500 uppercase">Total HPP</p>
                <p className="text-xl font-bold">
                  <Money value={hpp.total} />
                </p>
                <p className="text-sm text-stone-500">
                  <Money value={hpp.perBox} /> / box
                </p>
              </div>
            </div>
          </Card>
        ))}
        {list.length === 0 && <p className="text-sm text-stone-500">Belum ada PO.</p>}
      </div>
      <p className="mt-4 text-sm text-stone-500">
        Contoh susunan di blueprint (angka ilustrasi, bukan data IKN): Bahan Rp2.500.000 + Cetak Rp800.000 + Laminating Glossy Rp450.000 +
        Pond Rp350.000 + Lem Box Rp300.000 + Ongkir Rp150.000 + Biaya lain Rp50.000 = Rp4.600.000 untuk 1.000 box, HPP per box Rp4.600.
      </p>
    </div>
  );
}
