import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { loadSettings } from "@/lib/data";
import { saveKledoSettings } from "@/app/actions";
import { can, isFullAccessRole, moduleLevel, hasFullAccess } from "@/lib/rbac";
import { getSessionUser } from "@/lib/auth";
import { Card, CardBody, CardHeader, Field, inputCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { InputPopup } from "@/components/InputPopup";
import { hasDb } from "@/db";

export default async function PengaturanPage() {
  await connection();
  // Menu Pengaturan hanya untuk role yang levelnya bukan "none".
  const levelPengaturan = await moduleLevel("Pengaturan");
  if (levelPengaturan === "none") redirect("/");
  const bolehKelola = can(levelPengaturan, "kelola");
  const user = await getSessionUser();
  const bolehBackup = !!user && hasFullAccess(user);
  const settings = await loadSettings();
  const subdomain = settings.kledo_subdomain ?? "";
  const apiStatus = settings.kledo_api_status ?? "belum-disambung";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Pengaturan</h1>
            <HelpButton title="Pengaturan">
              <p>Sambungan Kledo, siapa boleh apa, dan cadangan data. OperationKu tidak menggantikan Kledo.</p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
            Sambungan Kledo, siapa boleh apa, dan cadangan data.
          </p>
        </div>
      </div>

      <Card className="mb-4">
        <CardHeader
          title="Sambungan ke Kledo — tiga lapis"
          action={
            <HelpButton title="Sambungan ke Kledo — tiga lapis">
              <p>
                Tujuannya satu: tim produksi tidak mengetik ulang data yang sudah ada di Kledo. Urutannya dari yang
                paling otomatis ke yang paling sederhana.
              </p>
              <p>
                <strong>Catatan jujur:</strong> sinkron API Kledo <strong>belum jalan</strong> — masih menunggu
                subdomain Kledo IKN, contoh file export, dan contoh satu PO nyata. Nama kolom persis di Kledo dan
                apakah paket Kledo mereka sudah termasuk API baru bisa dipastikan setelah ketiganya tersedia.
              </p>
            </HelpButton>
          }
        />
        <CardBody>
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
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-600">
                Subdomain Kledo IKN:{" "}
                <strong className="text-slate-900">{subdomain || "belum diisi"}</strong>
              </span>
              {bolehKelola && hasDb && (
                <InputPopup
                  buttonLabel="Ubah subdomain"
                  title="Subdomain Kledo IKN"
                  sub="Bagian depan alamat Kledo, mis. ikn dari ikn.app.kledo.com."
                  submitLabel="Simpan subdomain"
                  action={saveKledoSettings}
                  variant="ghost"
                  gridClassName="sm:grid-cols-1"
                >
                  <Field label="Subdomain Kledo IKN">
                    <input name="subdomain" defaultValue={subdomain} placeholder="mis. ikn" className={inputCls} />
                  </Field>
                </InputPopup>
              )}
            </div>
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
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Siapa boleh apa"
          action={
            <HelpButton title="Siapa boleh apa">
              <p>Tiap orang masuk dengan akun sendiri; role-nya menentukan menu yang tampil.</p>
            </HelpButton>
          }
        />
        <CardBody>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[15px] font-bold text-black uppercase">
                <th className="py-2 pr-2">Role</th>
                <th className="py-2">Hak akses</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Admin</td>
                <td className="py-2">Semua menu penuh, mengatur pengguna, hak akses, dan sambungan Kledo.</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Purchasing</td>
                <td className="py-2">Buat/catat PO, kesiapan bahan, titipan bahan.</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Koordinator Vendor</td>
                <td className="py-2">Distribusi SPK ke vendor, menentukan tahapan pengerjaan, data master vendor–proses.</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Admin SPK &amp; Tagih · Finance</td>
                <td className="py-2">SPK, invoice vendor, Register HPP, laporan.</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold">Desain · Sales · Produksi Internal</td>
                <td className="py-2">Melihat dashboard dan progres PO sesuai pekerjaannya.</td>
              </tr>
              <tr>
                <td className="py-2 pr-2 font-semibold">Vendor</td>
                <td className="py-2 font-bold text-red-700">Tidak punya hak akses. Vendor tidak login dan tidak melihat data apa pun.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/pengaturan/pengguna" className="rounded-lg bg-blue-800 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-900">
            Kelola pengguna →
          </Link>
          <Link href="/pengaturan/hak-akses" className="rounded-lg bg-blue-800 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-900">
            Matriks hak akses →
          </Link>
          {bolehBackup && (
            <Link href="/pengaturan/backup" className="rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3 py-2 text-sm font-bold text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)]">
              Backup &amp; Pulihkan
            </Link>
          )}
        </div>
        </CardBody>
      </Card>
    </div>
  );
}
