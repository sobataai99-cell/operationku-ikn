import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPoDetail } from "@/lib/data";
import { formatDate, todayIso } from "@/lib/format";
import { PrintButton } from "@/app/antrean/DistribusiPopups";
import type { GambarKerja, StageLite } from "@/app/antrean/distribusi";
import { processLabelWithGroup, processStageKey, stageLabel } from "@/lib/pipeline";
import DokumenSkala from "@/components/DokumenSkala";

/**
 * Lembar SPK A4 untuk vendor (pratinjau papan pantau 2026-12-26):
 * /po/[id]/spk?stage=<id tahap vendor>. Nomor SPK, SO/PO, pelanggan,
 * produk, qty, proses, vendor tujuan, deadline, perlengkapan, gambar
 * kerja versi aktif tampil, catatan, tanda tangan Koordinator Vendor +
 * vendor penerima. Cetak/Simpan PDF hanya mencetak lembar ini.
 */
export default async function SpkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ stage?: string }>;
}) {
  const { id } = await params;
  const { stage: stageParam } = await searchParams;
  const detail = await loadPoDetail(decodeURIComponent(id));
  if (!detail) notFound();

  const stages = (detail.stages as unknown as Partial<StageLite>[]).map((s) => ({
    id: s.id ?? 0,
    seq: s.seq ?? 0,
    process: s.process ?? "",
    kelompok: s.kelompok ?? "",
    vendor: s.vendor ?? "",
    vendorId: s.vendorId ?? null,
    status: s.status ?? "dikirim",
    vendorNote: s.vendorNote ?? "",
    equipment: s.equipment ?? [],
  }));
  const stage =
    stages.find((s) => String(s.id) === stageParam) ??
    stages.find((s) => s.status !== "selesai" && s.status !== "lanjut") ??
    stages[stages.length - 1] ??
    null;
  const gambar =
    (detail as typeof detail & { gambar?: GambarKerja | null }).gambar ?? null;
  const spkNo = detail.spkNo || detail.pipeline.spkNo;
  const soPo =
    detail.kledoNo && detail.kledoNo !== detail.id
      ? `${detail.kledoNo} / ${detail.id}`
      : detail.id;
  const perlengkapan =
    stage && stage.equipment.length > 0
      ? stage.equipment
          .map((e) => `${e.jenis} ${e.sku}${e.name ? ` (${e.name})` : ""} • ${e.status === "sudah" ? e.toLabel : `${e.fromLabel} — perlu dikirim ke ${e.toLabel}`}`)
          .join(" • ")
      : "—";
  const catatan =
    stage?.vendorNote ||
    detail.notes ||
    "Kerjakan sesuai contoh ACC. Laporkan jumlah tercetak riil dan waste saat selesai.";

  const rows: [string, string][] = [
    ["SO Kledo / PO Pelanggan", soPo],
    ["Pelanggan", detail.customer],
    ["Produk", detail.product],
    ["Qty", `${detail.qty.toLocaleString("id-ID")} ${detail.unit}`],
    ["Tahap", stage ? stageLabel({ cetak: 4, finishing: 5, pond: 6, perakitan: 7 }[processStageKey(stage.process, stage.kelompok)] ?? 4) : "—"],
    ["Proses", stage ? processLabelWithGroup(stage.process, stage.kelompok) : "—"],
    ["Vendor tujuan", stage?.vendor || "belum ditentukan"],
    ["Deadline", detail.dueDate ? formatDate(detail.dueDate) : "—"],
    ["Perlengkapan", perlengkapan],
    ["Catatan", catatan],
  ];

  return (
    <div className="mx-auto max-w-[820px]">
      {/* Cetak hanya lembar SPK: sembunyikan sidebar/kepala/kaki aplikasi. */}
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          body * { visibility: hidden; }
          .spk-lembar, .spk-lembar * { visibility: visible; }
          .spk-lembar {
            position: absolute; inset: 0 auto auto 0; width: 100%;
            max-width: none !important; border: 0 !important;
            box-shadow: none !important; margin: 0 !important;
          }
        }
      `}</style>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/po/${encodeURIComponent(detail.id)}`}
          className="text-sm font-semibold text-slate-600 hover:underline"
        >
          ← Kembali ke detail PO
        </Link>
        <PrintButton />
      </div>

      {/* Lembar mempertahankan format awal 760px, di HP hanya mengecil
          secara keseluruhan (skala utuh), cetak/PDF skala dilepas. */}
      <DokumenSkala lebar={760}>
      <div className="spk-lembar border border-slate-300 bg-white p-7 text-slate-900 shadow-[0_2px_8px_rgba(15,23,42,0.12)]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-[3px] border-[#1d4ed8] pb-2.5">
          <div>
            <p className="text-xl font-bold">SURAT PERINTAH KERJA (SPK)</p>
            <small className="text-slate-600">IKN — Percetakan Box • OperationKu by Rancang Alur</small>
          </div>
          <div className="text-right">
            <p className="font-bold">{spkNo || "SPK belum diterbitkan"}</p>
            <small className="text-slate-600">{formatDate(todayIso())}</small>
          </div>
        </div>

        <table className="mt-3.5 w-full border-collapse text-[12.5px]">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th className="w-[200px] border border-slate-200 bg-slate-50 px-2.5 py-[7px] text-left align-top font-bold text-black">
                  {label}
                </th>
                <td className="border border-slate-200 px-2.5 py-[7px] align-top">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4">
          <h3 className="mb-2 text-sm font-bold">Gambar kerja</h3>
          {gambar ? (
            <>
              {/\.pdf$/i.test(gambar.filename) ? (
                <object
                  data={gambar.url}
                  type="application/pdf"
                  className="h-[420px] w-full rounded-lg border border-slate-200"
                  aria-label={`Gambar kerja ${gambar.filename}`}
                >
                  <p className="p-4 text-sm">
                    PDF gambar kerja:{" "}
                    <a href={gambar.url} className="font-semibold text-blue-800 underline">
                      {gambar.filename}
                    </a>
                  </p>
                </object>
              ) : (
                /* Gambar kerja dari route /po/[id]/gambar (sesi login). */
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={gambar.url}
                  alt={`Gambar kerja ${detail.product} v${gambar.version}`}
                  className="mx-auto max-h-[520px] w-full rounded-lg border border-slate-200 object-contain"
                />
              )}
              <small className="mt-1.5 block text-slate-600">
                Gambar kerja v{gambar.version} — {gambar.filename} • versi aktif gambar kerja PO
                ini, sama untuk SPK Cetak, Finishing, Pond, dan Perakitan.
              </small>
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              Gambar kerja belum diunggah — unggah di antrean Desain &amp; SPK supaya tampil di
              lembar ini.
            </div>
          )}
        </div>

        <div className="mt-9 flex justify-between text-center text-sm">
          <div>
            Koordinator Vendor
            <div className="mt-14">( ........................ )</div>
          </div>
          <div>
            Vendor penerima
            <div className="mt-14">( {stage?.vendor || "........................"} )</div>
          </div>
        </div>
      </div>
      </DokumenSkala>
    </div>
  );
}
