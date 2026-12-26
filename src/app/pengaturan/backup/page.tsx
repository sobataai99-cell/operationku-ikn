import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole } from "@/lib/rbac";
import { loadBackupCounts, loadBackupMarkers } from "@/lib/backup";
import { Card, CardBody, CardHeader, PageTitle } from "@/components/ui";
import { DownloadBackupButton, RestoreBackup } from "./BackupClient";

/**
 * Pengaturan → Backup & Pulihkan (Amir 2026-12-26, pratinjau
 * pengaturan-backup): unduh cadangan seluruh data dalam satu file
 * .json, atau pulihkan dari file backup. Hanya Admin / Konsultan
 * Sistem — halaman, unduh, pratinjau, dan pulihkan semua ditolak
 * server untuk role lain.
 */
export default async function BackupPage() {
  await connection();
  const user = await getSessionUser();
  if (!user || !isFullAccessRole(user.role)) redirect("/");
  const [counts, markers] = await Promise.all([loadBackupCounts(user), loadBackupMarkers(user)]);
  const total = counts.reduce((a, c) => a + c.jumlah, 0);
  const backupTerakhir = markers.backupTerakhir;
  const restoreTerakhir = markers.restoreTerakhir;

  return (
    <div>
      <PageTitle
        title="Backup & Pulihkan"
        sub={
          <>
            Unduh cadangan seluruh data OperationKu dalam <strong>satu file</strong>, atau pulihkan data dari file
            backup. Hanya untuk <strong>Admin / Konsultan Sistem</strong>.
          </>
        }
        action={<DownloadBackupButton label="⬇ Backup Sekarang" />}
      />

      <Card className="mb-4">
        <CardHeader color="amber" title="Keamanan — baca dulu" />
        <CardBody>
          <p className="mb-2 text-xs leading-relaxed text-slate-600">
            File backup berisi data usaha lengkap (PO, BOM, stok, invoice, Register) — perlakukan seperti buku kas:
            simpan di tempat aman milik perusahaan, jangan kirim ke grup terbuka.{" "}
            <strong>Kata sandi pengguna tidak ikut</strong> di dalam file; sesudah pulihkan, pengguna yang sudah ada
            mempertahankan kata sandinya, pengguna baru dari backup diatur ulang kata sandinya oleh Admin.{" "}
            <strong>Pulihkan menimpa data yang sekarang</strong> — buat backup dulu sebelum memulihkan, dan cocokkan
            nama perusahaan + tanggal/jam file sebelum menekan tombol pulihkan. File yang rusak atau diubah isinya
            ditolak sistem (cek jumlah baris + tanda integritas).
          </p>
          <p className="text-xs text-slate-600">
            {backupTerakhir
              ? `Backup terakhir: ${backupTerakhir.dibuatPadaWib ?? "—"} • ${backupTerakhir.namaFile ?? "—"} • ${(backupTerakhir.jumlahBaris ?? 0).toLocaleString("id-ID")} baris.`
              : "Backup terakhir: belum ada."}
          </p>
        </CardBody>
      </Card>

      <Card className="mb-4">
        <CardHeader color="blue" title="Isi file backup" />
        <CardBody>
          <p className="mb-2 text-xs leading-relaxed text-slate-600">
            Satu file <strong>.json</strong> berisi data master + data bergerak di bawah ini, lengkap dengan
            keterangan <strong>tanggal/jam WIB</strong> dan <strong>jumlah baris</strong> tiap bagian. Angka di
            bawah dihitung dari data riil saat halaman dibuka.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-3 py-2">Bagian</th>
                  <th className="px-3 py-2">Isi</th>
                  <th className="px-3 py-2 text-right">Jumlah baris</th>
                </tr>
              </thead>
              <tbody>
                {counts.map(({ section, jumlah }) => (
                  <tr key={section.table} className="border-b border-slate-100">
                    <td className="px-3 py-1.5 font-semibold">{section.label}</td>
                    <td className="px-3 py-1.5 text-slate-600">{section.isi}</td>
                    <td className="px-3 py-1.5 text-right font-bold tabular-nums">
                      {jumlah.toLocaleString("id-ID")}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50">
                  <td className="px-3 py-1.5 font-bold" colSpan={2}>
                    Total
                  </td>
                  <td className="px-3 py-1.5 text-right font-bold tabular-nums">{total.toLocaleString("id-ID")}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 flex flex-wrap items-center gap-2">
            <DownloadBackupButton label="⬇ Unduh Backup (.json)" />
            <small className="text-slate-600">Total {total.toLocaleString("id-ID")} baris</small>
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          gradient="bg-gradient-to-r from-[#b91c1c] to-[#dc2626]"
          title="Pulihkan dari file backup"
        />
        <CardBody>
          <RestoreBackup />
          {restoreTerakhir && (
            <p className="mt-2.5 text-xs text-slate-600">
              Terakhir dipulihkan: {restoreTerakhir.dipulihkanPadaWib ?? "—"} dari backup{" "}
              {restoreTerakhir.backupDibuatPadaWib ?? "—"}
              {restoreTerakhir.namaFile ? ` (${restoreTerakhir.namaFile})` : ""} •{" "}
              {(restoreTerakhir.jumlahBaris ?? 0).toLocaleString("id-ID")} baris
              {restoreTerakhir.oleh ? ` • oleh ${restoreTerakhir.oleh}` : ""}. Kata sandi pengguna baru dari backup
              diatur ulang oleh Admin.
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
