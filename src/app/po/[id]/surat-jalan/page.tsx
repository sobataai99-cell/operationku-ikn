import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPoDetail } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { btnPrimary } from "@/components/ui";
import PrintButtons from "./PrintButtons";
import DokumenSkala from "@/components/DokumenSkala";

/**
 * Surat jalan dari OperationKu (keputusan Amir 2026-12-22): tampilan
 * bersih siap cetak — nomor otomatis, pelanggan, produk, jumlah,
 * PO/SPK, tanda tangan pengirim/penerima.
 */
export default async function SuratJalanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await loadPoDetail(id);
  if (!detail) notFound();
  const pl = detail.pipeline;

  return (
    <div className="mx-auto max-w-3xl">
      {/* Cetak/PDF hanya lembar surat jalan: sembunyikan sidebar/kepala/kaki
          aplikasi (pola yang sama dengan lembar SPK). */}
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          body * { visibility: hidden; }
          .surat-jalan-lembar, .surat-jalan-lembar * { visibility: visible; }
          .surat-jalan-lembar {
            position: absolute; inset: 0 auto auto 0; width: 100%;
            max-width: none !important; border: 0 !important;
            box-shadow: none !important; margin: 0 !important;
          }
        }
      `}</style>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/po/${encodeURIComponent(detail.id)}`} className="text-sm font-semibold text-slate-600 hover:underline">
          ← Kembali ke detail PO
        </Link>
        <PrintButtons nomor={pl.deliveryNoteNo || detail.id} />
      </div>

      {/* Lembar mempertahankan format awal 768px, di HP hanya mengecil
          secara keseluruhan (skala utuh), cetak/PDF skala dilepas. */}
      <DokumenSkala lebar={768}>
      <div className="surat-jalan-lembar rounded-xl border border-slate-300 bg-white p-6 shadow-[0_2px_8px_rgba(15,23,42,0.12)] print:border-0 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-900 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">SURAT JALAN</h1>
            <p className="text-sm text-slate-600">PT IKN — Percetakan Box</p>
          </div>
          <div className="text-right text-sm">
            <p className="font-bold text-slate-900">{pl.deliveryNoteNo || "(belum terbit)"}</p>
            <p className="text-slate-600">Tanggal: {pl.deliveryNoteAt ? formatDate(pl.deliveryNoteAt) : "—"}</p>
          </div>
        </div>

        {!pl.deliveryNoteNo && (
          <p className="mt-4 rounded-lg bg-amber-100 p-3 text-sm font-semibold text-amber-900 print:hidden">
            Surat jalan belum diterbitkan. Terbitkan dulu dari panel Pipeline tahap Packing &amp; kirim di detail PO
            (sesudah QC lolos).
          </p>
        )}

        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Kepada pelanggan</dt>
            <dd className="text-base font-bold text-slate-900">{detail.customer}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Nomor PO / Kledo</dt>
            <dd className="font-semibold text-slate-900">
              {detail.id}
              {detail.kledoNo && detail.kledoNo !== detail.id ? ` • Kledo ${detail.kledoNo}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Nomor SPK</dt>
            <dd className="font-semibold text-slate-900">{pl.spkNo || "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Tanggal kirim</dt>
            <dd className="font-semibold text-slate-900">{detail.shipDate ? formatDate(detail.shipDate) : "—"}</dd>
          </div>
        </dl>

        <table className="mt-5 w-full text-sm">
          <thead>
            <tr className="border-b-2 border-slate-900 text-left text-[15px] font-bold tracking-wide text-black uppercase">
              <th className="py-2 pr-2">Barang</th>
              <th className="py-2 pr-2 text-right">Jumlah</th>
              <th className="py-2">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-200">
              <td className="py-3 pr-2 font-bold text-slate-900">{detail.product}</td>
              <td className="py-3 pr-2 text-right font-semibold tabular-nums">
                {detail.qty.toLocaleString("id-ID")} {detail.unit}
              </td>
              <td className="py-3 text-slate-600">
                QC lolos{pl.qcPassQty ? ` ${pl.qcPassQty.toLocaleString("id-ID")} ${detail.unit}` : ""}
                {detail.notes ? ` • ${detail.notes}` : ""}
              </td>
            </tr>
          </tbody>
        </table>

        <p className="mt-4 text-xs text-slate-500">
          Barang di atas dikirim dalam keadaan baik sesuai pesanan. Mohon periksa saat menerima dan tanda tangani
          sebagai bukti terima.
        </p>

        <div className="mt-10 grid grid-cols-2 gap-8 text-sm">
          <div>
            <p className="text-slate-600">Pengirim,</p>
            <div className="mt-16 border-b border-slate-900" />
            <p className="mt-1 font-semibold text-slate-900">{pl.shippedBy || "PT IKN"}</p>
          </div>
          <div>
            <p className="text-slate-600">Penerima,</p>
            <div className="mt-16 border-b border-slate-900" />
            <p className="mt-1 font-semibold text-slate-900">{pl.receiverName || detail.customer}</p>
            {pl.receivedAt && <p className="text-xs text-slate-500">Diterima {formatDate(pl.receivedAt)}</p>}
          </div>
        </div>

        <p className="mt-8 text-center text-[11px] text-slate-400">
          Surat jalan dibuat dari OperationKu • {pl.deliveryNoteNo || detail.id}
        </p>
      </div>
      </DokumenSkala>

      <div className="mt-3 print:hidden">
        <Link href={`/po/${encodeURIComponent(detail.id)}`} className={btnPrimary + " inline-block"}>
          Kembali ke detail PO
        </Link>
      </div>
    </div>
  );
}
