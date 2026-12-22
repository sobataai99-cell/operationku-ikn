import Link from "next/link";
import { loadSettings } from "@/lib/data";
import { saveKledoSettings } from "@/app/actions";
import { Card, CardBody, CardHeader, PageTitle, btnPrimary, inputCls, labelCls } from "@/components/ui";
import { hasDb } from "@/db";

export default async function PengaturanPage() {
  const settings = await loadSettings();
  const subdomain = settings.kledo_subdomain ?? "";
  const apiStatus = settings.kledo_api_status ?? "belum-disambung";

  return (
    <div>
      <PageTitle
        title="Pengaturan"
        sub="Sambungan ke Kledo, cara PO masuk ke OperationKu, dan siapa boleh apa. OperationKu tidak menggantikan Kledo."
      />

      <Card className="mb-4">
        <CardHeader title="Sambungan ke Kledo — tiga lapis" />
        <CardBody>
        <p className="mb-3 text-sm text-slate-600">
          Tujuannya satu: tim produksi tidak mengetik ulang data yang sudah ada di Kledo. Urutannya dari yang paling otomatis ke yang paling
          sederhana.
        </p>
        <ol className="space-y-3 text-sm">
          <li className="rounded-xl border border-slate-200 p-3">
            <p className="font-bold">
              1. API Kledo (jalan utama) —{" "}
              <span className={apiStatus === "tersambung" ? "text-emerald-700" : "text-amber-700"}>
                {apiStatus === "tersambung" ? "tersambung" : "MENUNGGU subdomain + token"}
              </span>
            </p>
            <p className="mt-1 text-slate-600">
              Kledo punya Open API / REST API. Sambungannya memakai Personal Access Token yang dibuat di Kledo lewat Pengaturan → Integrasi →
              API Key. Alamat API tiap perusahaan berbentuk{" "}
              <code className="rounded bg-slate-100 px-1">https://&lt;nama-perusahaan&gt;.api.kledo.com/api/v1</code>. PO baru di Kledo
              masuk ke OperationKu tanpa input ulang. Token API tidak dikirim lewat chat dan tidak disimpan di aplikasi ini — saat waktunya,
              token dimasukkan lewat form aman di server.
            </p>
            <form action={async (fd) => { "use server"; await saveKledoSettings(fd); }} className="mt-3 flex flex-wrap items-end gap-2">
              <div>
                <label className={labelCls} htmlFor="subdomain">Subdomain Kledo IKN</label>
                <input
                  id="subdomain"
                  name="subdomain"
                  defaultValue={subdomain}
                  placeholder="mis. ikn"
                  className={inputCls}
                />
              </div>
              <button type="submit" className={btnPrimary} disabled={!hasDb}>
                Simpan subdomain
              </button>
            </form>
            <p className="mt-2 text-xs text-slate-500">
              Subdomain adalah bagian depan alamat Kledo mereka (mis. <code>ikn</code> dari <code>ikn.app.kledo.com</code>). Masih menunggu
              dari IKN.
            </p>
          </li>
          <li className="rounded-xl border border-slate-200 p-3">
            <p className="font-bold">2. Upload file export Excel / CSV (jalan tengah)</p>
            <p className="mt-1 text-slate-600">
              Kledo bisa export data tiap menu ke Excel atau CSV. Admin mengunduh file itu (mis. export PO / Sales Order atau Tagihan
              Pembelian), lalu meng-upload-nya di sini. Aplikasi membaca isinya dan mencocokkan nomor PO, supaya tidak ada PO ganda.{" "}
              <em>Fitur upload file ini disiapkan pada tahap sinkron — saat ini pakai input manual di bawah sambil menunggu contoh file export
              dari IKN untuk memetakan kolomnya.</em>
            </p>
          </li>
          <li className="rounded-xl border border-slate-200 p-3">
            <p className="font-bold">3. Input manual minimal (jalan terakhir)</p>
            <p className="mt-1 text-slate-600">
              Hanya bila dua cara di atas belum bisa. Formulirnya minimal: nomor PO, pelanggan, produk, dan jumlah. Sisanya dilengkapi dari
              riwayat dan Data Master.
            </p>
            <Link href="/po" className="mt-2 inline-block text-sm font-semibold underline">
              Buka formulir tambah PO →
            </Link>
          </li>
        </ol>
        <p className="mt-3 text-sm text-slate-600">
          <strong>Catatan jujur:</strong> sinkron API Kledo <strong>belum jalan</strong> — masih menunggu subdomain Kledo IKN, contoh file
          export, dan contoh satu PO nyata. Nama kolom persis di Kledo dan apakah paket Kledo mereka sudah termasuk API baru bisa dipastikan
          setelah ketiganya tersedia.
        </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Siapa boleh apa" />
        <CardBody>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                <th className="py-2 pr-2">Peran</th>
                <th className="py-2">Hak akses</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Owner</td>
                <td className="py-2">Melihat semua menu dan laporan, mengatur pengguna dan sambungan Kledo.</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Koordinator produksi / Admin</td>
                <td className="py-2">Meng-update tahap produksi, bahan titipan, invoice vendor, dan Register HPP.</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Penonton internal</td>
                <td className="py-2">Melihat dashboard, PO, dan laporan tanpa bisa mengubah data.</td>
              </tr>
              <tr>
                <td className="py-2 pr-2 font-semibold">Vendor</td>
                <td className="py-2 font-bold text-red-700">Tidak punya hak akses. Vendor tidak login dan tidak melihat data apa pun.</td>
              </tr>
            </tbody>
          </table>
        </div>
        </CardBody>
      </Card>
    </div>
  );
}
