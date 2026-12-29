import Link from "next/link";
import { loadMaterials, loadPos } from "@/lib/data";
import { Card, CardHeader, Field, StatCard, inputCls, stickyHeadCls, stickySummaryCls } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { getSessionUser, hasRole } from "@/lib/auth";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";
import { checkBomQueue, confirmationQueue } from "@/lib/bom-stock";
import { AccBomButton, BomButton, PurchasingButton } from "./BomPopups";
import { InputPopup } from "@/components/InputPopup";
import { batalAccBom } from "@/app/actions-pembalikan";
import { HelpButton } from "@/components/HelpButton";

/**
 * BOM dan Stock › Bill Of Material (Amir 2026-12-25): antrean konfirmasi
 * BOM per PO oleh Purchasing — daftar BOM, stok cukup/kurang semua posisi,
 * pesan bahan, ACC naik ke Desain paralel asal BOM terisi. Daftar stoknya
 * di sub-menu Daftar Bahan. Card ringkasan fokus perencanaan bahan per PO
 * (bukan total/nilai stok), angka hidup dari antrean yang sama.
 * Kepala + card menempel saat scroll di PC; HP compact.
 */

const th = "px-3 py-2 text-[15px] font-bold text-black";
const td = "px-3 py-2";

export default async function BillOfMaterialPage() {
  const [{ materials, positions }, pos, user] = await Promise.all([
    loadMaterials(),
    loadPos(),
    getSessionUser(),
  ]);
  const materialOptions = materials.map((m) => ({ id: m.id, sku: m.sku, name: m.name, unit: m.unit }));
  const isPurchasing = !!user && (hasFullAccess(user) || hasRole(user, "Purchasing"));
  const queue = confirmationQueue(pos);
  const checks = checkBomQueue(queue, positions);
  // Menunggu Konfirmasi = belum ACC (termasuk stok cukup menunggu ACC);
  // sudah ACC bahan menyusul dihitung di card-nya sendiri, tidak dobel.
  const menungguKonfirmasi = checks.filter((c) => !c.alreadyAcc).length;
  const belumBom = checks.filter((c) => c.state === "belum-bom").length;
  const stokKurang = checks.filter(
    (c) => !c.alreadyAcc && c.lines.some((l) => l.short > 0),
  ).length;
  const accMenyusul = checks.filter((c) => c.alreadyAcc).length;

  return (
    <div>
      <div className={stickySummaryCls}>
        <div className={stickyHeadCls}>
          <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">Bill Of Material</h1>
                <HelpButton title="Bill Of Material">
                  <p>
                    Antrean konfirmasi BOM per PO oleh Purchasing: daftar BOM, stok cukup/kurang, pesan bahan, dan ACC naik
                    ke Desain. Daftar stoknya ada di sub-menu <strong>Daftar Bahan</strong>.
                  </p>
                </HelpButton>
              </div>
              <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
                Antrean konfirmasi BOM per PO oleh Purchasing.
              </p>
            </div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Ringkasan Bill Of Material">
          <StatCard label="Menunggu Konfirmasi" value={`${menungguKonfirmasi} PO`} sub="antrean Cek Bahan, urut deadline" tone="orange" />
          <StatCard label="BOM Belum Diisi" value={`${belumBom} PO`} sub="diisi Purchasing di Bill Of Material" tone="red" />
          <StatCard label="Stok Kurang" value={`${stokKurang} PO`} sub="BOM terisi, stok tidak cukup — perlu pesan bahan" tone="blue" />
          <StatCard label="Sudah ACC, Bahan Menyusul" value={`${accMenyusul} PO`} sub="sudah naik ke Desain, kekurangan terpantau" tone="green" />
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader
          color="green"
          title="Menunggu konfirmasi bahan (Cek Bahan)"
          action={
            <HelpButton title="Menunggu konfirmasi bahan (Cek Bahan)">
              <p>
                Daftar ini hanya PO yang menunggu konfirmasi bahan. PO bisa masuk <strong>belum punya BOM</strong> — daftar
                BOM-nya kosong bertanda <strong>&quot;BOM belum diisi&quot;</strong>, Purchasing mengisinya lewat tombol{" "}
                <strong>Input BOM</strong> (BOM yang sudah terisi bisa diperbarui lewat <strong>Ubah BOM</strong>). Kolom Stok
                menampilkan <strong>semua posisi stok</strong> bahan BOM itu — gudang dan di vendor mana saja — karena stok
                bersifat universal. Pesan bahan dan ACC bisa jalan bersamaan asal BOM terisi: PO naik ke{" "}
                <strong>Desain</strong> dengan badge <strong>Sudah ACC, bahan menyusul</strong> bila stok belum cukup,
                kekurangan tetap terpantau sampai <strong>Bahan Masuk</strong> menutupnya. PO yang stoknya sudah cukup
                tetapi belum ACC tetap di daftar ini menunggu ACC Purchasing — PO itu bukan menunggu bahan dan tidak
                tampil di sub-menu Menunggu Bahan. Stok berkurang otomatis sejumlah
                BOM yang tersedia (diambil dari vendor cetak dulu, lalu gudang, lalu vendor lain), tanpa minus.
              </p>
            </HelpButton>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[15px] font-bold tracking-wide text-black uppercase">
                <th className={th}>PO</th>
                <th className={th}>Produk</th>
                <th className={th}>Daftar BOM</th>
                <th className={th}>Stok</th>
                <th className={th}>Aksi Purchasing</th>
              </tr>
            </thead>
            <tbody>
              {checks.map(({ po, lines, canAcc, alreadyAcc }) => (
                <tr key={po.id} className="border-b border-slate-100 align-top hover:bg-blue-50/60">
                  <td className={`${td} whitespace-nowrap`}>
                    <Link href={`/po/${encodeURIComponent(po.id)}`} className="font-bold text-blue-800 hover:underline">
                      {po.kledoNo && po.kledoNo !== po.id ? po.kledoNo : po.id}
                    </Link>
                    {po.kledoNo && po.kledoNo !== po.id && <span className="block text-xs text-slate-500">PO: {po.id}</span>}
                    <span className="block text-xs text-slate-500">{po.customer}</span>
                    <span className="block text-xs text-slate-500">Harus selesai {po.dueDate ? formatDate(po.dueDate) : "—"}</span>
                  </td>
                  <td className={td}>
                    <strong className="text-slate-900">{po.product}</strong>
                    <span className="block text-xs text-slate-500">
                      {po.qty.toLocaleString("id-ID")} {po.unit}
                    </span>
                  </td>
                  <td className={td}>
                    {po.bomItems.length === 0 ? (
                      <>
                      <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800">BOM belum diisi</span>
                      <span className="mt-1 block text-xs text-slate-500">daftar BOM masih kosong</span>
                      </>
                    ) : (
                      <div className="text-[13px] leading-relaxed">
                        {po.bomItems.map((b) => (
                          <div key={b.materialId}>
                            {b.material} — <strong>{b.qty.toLocaleString("id-ID")} {b.unit}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    {po.purchasingStatus === "dipesan" && (
                      <span className="mt-1 ml-1 inline-block rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800">
                        Dipesan — menunggu bahan datang
                      </span>
                    )}
                  </td>
                  <td className={`${td} text-xs`}>
                    {lines.length === 0 ? (
                      <span className="text-slate-400">— stok dihitung sesudah BOM diisi —</span>
                    ) : (
                      lines.map((l) => {
                        const need = alreadyAcc ? Math.max(l.item.qty - l.item.deductedQty, 0) : l.item.qty;
                        return (
                          <div key={l.item.materialId} className="mb-1.5 last:mb-0">
                            <strong>{l.item.material}</strong> — kebutuhan {need.toLocaleString("id-ID")} {l.item.unit}
                            <span className="block text-slate-600">
                              {l.positions.every((x) => x.qty <= 0) ? (
                                "Tidak ada stok di posisi mana pun."
                              ) : (
                                <>
                                  {l.positions.filter((x) => x.qty > 0).map((x, i) => (
                                    <span key={x.vendor || "gudang"}>
                                      {i > 0 && " • "}
                                      {x.vendor ? (
                                        <>Di Vendor <strong>{x.vendor}</strong> {x.qty.toLocaleString("id-ID")}</>
                                      ) : (
                                        <>Gudang {x.qty.toLocaleString("id-ID")}</>
                                      )}
                                    </span>
                                  ))}{" "}
                                  {l.item.unit}
                                </>
                              )}
                            </span>
                            <span className="block text-slate-600">
                              Total stok <strong>{l.totalStock.toLocaleString("id-ID")} {l.item.unit}</strong>
                              {l.reservedBefore > 0 &&
                                ` (bebas ${Math.max(l.free, 0).toLocaleString("id-ID")} sesudah PO di atasnya)`}{" "}
                              {l.short > 0 ? (
                                <strong className="text-red-600">kurang {l.short.toLocaleString("id-ID")} {l.item.unit}</strong>
                              ) : (
                                <strong className="text-green-700">✓ cukup</strong>
                              )}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </td>
                  <td className={td}>
                    {isPurchasing ? (
                      <div className="flex flex-col items-start gap-1.5">
                        {po.bomItems.length === 0 ? (
                          <BomButton poId={po.id} soLabel={po.kledoNo || po.id} existing={po.bomItems} materials={materialOptions} label="Input BOM" />
                        ) : alreadyAcc ? (
                          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                            Sudah ACC — bahan menyusul kurang{" "}
                            {po.bomShortages.map((x) => `${x.material} ${x.qty.toLocaleString("id-ID")} ${x.unit}`).join(", ")}
                          </span>
                        ) : (
                          <BomButton poId={po.id} soLabel={po.kledoNo || po.id} existing={po.bomItems} materials={materialOptions} label="Ubah BOM" variant="small" />
                        )}
                        {canAcc && <AccBomButton poId={po.id} />}
                        {alreadyAcc && (
                          <InputPopup
                            buttonLabel="Batal ACC BOM"
                            title={`Batal ACC BOM ${po.kledoNo || po.id}?`}
                            sub="Stok yang sudah terpotong kembali, HPP bahan berkurang, PO menunggu ACC lagi."
                            submitLabel="Proses Batal ACC"
                            action={batalAccBom}
                            variant="small"
                            gridClassName="sm:grid-cols-1"
                          >
                            <input type="hidden" name="poId" value={po.id} />
                            <Field label="Alasan batal ACC *">
                              <input name="alasan" required className={inputCls} placeholder="mis. salah ACC / BOM mau diubah" />
                            </Field>
                          </InputPopup>
                        )}
                        {po.bomItems.length > 0 &&
                          po.purchasingStatus !== "dipesan" &&
                          (alreadyAcc || lines.some((l) => l.short > 0)) && <PurchasingButton poId={po.id} />}
                        {po.purchasingStatus === "dipesan" && (
                          <span className="text-xs text-slate-600">
                            Bahan datang → catat Bahan Masuk, kekurangan tertutup otomatis.
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">Aksi hanya Purchasing.</span>
                    )}
                  </td>
                </tr>
              ))}
              {checks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-500">
                    Tidak ada PO menunggu konfirmasi bahan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
