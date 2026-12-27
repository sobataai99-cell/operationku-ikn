import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";
import { loadBackupCounts, loadBackupMarkers, type BackupHistoryRow, type BackupMarker } from "@/lib/backup";
import {
  DRIVE_DEFAULT_FOLDER,
  driveEnvStatus,
  loadBackupHistory,
  loadBackupTerakhir,
  loadDriveConnection,
} from "@/lib/backup-drive";
import { Card, CardBody, CardHeader } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { ArsipPanel, DownloadBackupButton, DrivePanel, RestoreBackup } from "./BackupClient";

/**
 * Pengaturan → Backup & Pulihkan (Amir 2026-12-26/27): kartu backup
 * terakhir di atas, dua jalur backup (unduh ke PC / Google Drive +
 * jadwal otomatis), riwayat backup, isi file backup, arsip gambar
 * kerja, lalu pulihkan. Hanya Admin / Konsultan Sistem — halaman dan
 * semua route-nya ditolak server untuk role lain.
 *
 * Env Drive belum siap / tabel Drive belum ada tidak boleh membuat
 * halaman crash: pesannya ditampilkan di kartu Jalur 2 (nama env
 * saja), backup ke PC tetap jalan.
 */

const JALUR_LABEL: Record<string, string> = {
  pc: "Unduh ke PC",
  drive: "Google Drive",
  otomatis: "Otomatis (jadwal)",
};

/** Umur backup terakhir (hari) dari string "27/12/2026, 06.22.05 WIB". */
function umurHariDariWib(teks: string | undefined): number | null {
  if (!teks) return null;
  const m = /(\d{2})\/(\d{2})\/(\d{4})[^\d]+(\d{2})[.:](\d{2})/.exec(teks);
  if (!m) return null;
  const waktu = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]) - 7, Number(m[5]));
  return Math.floor((Date.now() - waktu) / 86_400_000);
}

export default async function BackupPage({
  searchParams,
}: {
  searchParams: Promise<{ drive?: string; drive_error?: string }>;
}) {
  await connection();
  const user = await getSessionUser();
  if (!user || !hasFullAccess(user)) redirect("/");
  const { drive, drive_error: driveError } = await searchParams;

  const [counts, markers] = await Promise.all([loadBackupCounts(user), loadBackupMarkers(user)]);
  const total = counts.reduce((a, c) => a + c.jumlah, 0);
  const restoreTerakhir = markers.restoreTerakhir;

  // Bagian Drive/riwayat: gagal baca (env/tabel belum siap) tampil
  // sebagai pesan, bukan crash — jalur PC tetap bisa dipakai.
  const [terakhirHasil, riwayatHasil, driveHasil] = await Promise.allSettled([
    loadBackupTerakhir(user),
    loadBackupHistory(user, 20),
    loadDriveConnection(user),
  ]);
  const backupTerakhir: BackupMarker | null =
    terakhirHasil.status === "fulfilled" ? terakhirHasil.value : markers.backupTerakhir;
  const riwayat: BackupHistoryRow[] = riwayatHasil.status === "fulfilled" ? riwayatHasil.value : [];
  const riwayatError =
    riwayatHasil.status === "rejected"
      ? riwayatHasil.reason instanceof Error
        ? riwayatHasil.reason.message
        : "Riwayat backup belum bisa dibaca."
      : "";
  const driveConnection = driveHasil.status === "fulfilled" ? driveHasil.value : null;
  const driveLoadError =
    driveHasil.status === "rejected"
      ? driveHasil.reason instanceof Error
        ? driveHasil.reason.message
        : "Sambungan Google Drive belum bisa dibaca."
      : "";
  const env = driveEnvStatus();

  const umurHari = umurHariDariWib(backupTerakhir?.dibuatPadaWib);
  const perluPeringatan = !backupTerakhir || (umurHari !== null && umurHari > 7);
  const riwayatArsip = riwayat.filter(
    (r) => r.tujuan.includes("Arsip Gambar Kerja") || r.namaFile.startsWith("Arsip gambar kerja"),
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Backup &amp; Pulihkan</h1>
            <HelpButton title="Backup & Pulihkan">
              <p>
                Cadangan seluruh data OperationKu dalam <strong>satu file</strong> — unduh ke PC atau simpan ke Google
                Drive (bisa otomatis terjadwal), dan pulihkan dari file backup. Hanya untuk{" "}
                <strong>Admin / Konsultan Sistem</strong>.
              </p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">
            Cadangan seluruh data OperationKu dalam satu file.
          </p>
        </div>
      </div>

      {drive === "terhubung" && (
        <p className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">
          Google Drive berhasil terhubung. Backup ke Drive dan jadwal otomatis sekarang bisa dipakai di Jalur 2 di
          bawah.
        </p>
      )}
      {driveError && (
        <p className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900">
          Sambungan Google Drive gagal: {driveError}
        </p>
      )}

      {/* Terakhir backup — selalu di atas, hijau sehat / kuning peringatan */}
      <Card className="mb-4">
        <CardHeader
          color={perluPeringatan ? "amber" : "green"}
          title="Terakhir backup"
          sub={
            perluPeringatan
              ? backupTerakhir
                ? "Sudah lebih dari 7 hari — buat backup baru sekarang"
                : "Belum pernah backup — buat backup pertama sekarang"
              : "Cadangan terakhir masih baru"
          }
        />
        <CardBody className={perluPeringatan ? "bg-amber-50" : "bg-emerald-50"}>
          {backupTerakhir ? (
            <div className="text-sm text-slate-800">
              <p className="text-base font-bold">
                {backupTerakhir.dibuatPadaWib ?? "—"}
                {umurHari !== null && (
                  <span className="ml-2 text-xs font-semibold text-slate-600">
                    ({umurHari <= 0 ? "hari ini" : `${umurHari} hari lalu`})
                  </span>
                )}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                Oleh <strong>{backupTerakhir.oleh ?? "—"}</strong> • Jalur{" "}
                <strong>{JALUR_LABEL[backupTerakhir.jalur ?? "pc"] ?? backupTerakhir.jalur}</strong> • Hasil{" "}
                <strong>{backupTerakhir.hasil === "gagal" ? "Gagal" : "Berhasil"}</strong> •{" "}
                <strong>{(backupTerakhir.jumlahBaris ?? 0).toLocaleString("id-ID")} baris</strong>
                {backupTerakhir.namaFile ? (
                  <>
                    {" "}
                    • File <strong>{backupTerakhir.namaFile}</strong>
                  </>
                ) : null}
                {backupTerakhir.tujuan ? (
                  <>
                    {" "}
                    • Tujuan <strong>{backupTerakhir.tujuan}</strong>
                  </>
                ) : null}
              </p>
              {perluPeringatan && (
                <p className="mt-2 text-sm font-bold text-amber-900">
                  ⚠ Backup terakhir sudah lebih dari 7 hari. Data sesudah tanggal itu belum tercadangkan — pakai
                  Jalur 1 atau Jalur 2 di bawah sekarang.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm font-bold text-amber-900">
              ⚠ Belum pernah ada backup yang berhasil. Buat backup pertama lewat Jalur 1 (unduh ke PC) atau Jalur 2
              (Google Drive) di bawah.
            </p>
          )}
        </CardBody>
      </Card>

      {/* Jalur 1 — unduh ke PC */}
      <Card className="mb-4">
        <CardHeader
          color="blue"
          title="Jalur 1 — Backup ke PC"
          sub="Satu file .json terunduh ke komputer ini"
          action={
            <HelpButton title="Jalur 1 — Backup ke PC">
              <p>
                Cara paling sederhana: file backup terunduh ke PC ini, lalu simpan di tempat aman milik perusahaan
                (mis. folder khusus / flashdisk / Drive perusahaan). <strong>Kata sandi pengguna tidak ikut</strong>{" "}
                di dalam file.
              </p>
            </HelpButton>
          }
        />
        <CardBody>
          <DownloadBackupButton label="⬇ Backup ke PC (.json)" />
        </CardBody>
      </Card>

      {/* Jalur 2 — Google Drive + jadwal otomatis */}
      <Card className="mb-4">
        <CardHeader
          color="teal"
          title="Jalur 2 — Backup ke Google Drive"
          sub="Hubungkan sekali, sesudah itu bisa manual atau otomatis terjadwal"
        />
        <CardBody>
          <DrivePanel
            connection={driveConnection}
            env={env}
            loadError={driveLoadError}
            defaultFolder={DRIVE_DEFAULT_FOLDER}
          />
        </CardBody>
      </Card>

      {/* Riwayat backup */}
      <Card className="mb-4">
        <CardHeader color="indigo" title="Riwayat backup" sub="20 percobaan terakhir, berhasil maupun gagal" />
        <CardBody>
          {riwayatError ? (
            <p className="text-sm font-semibold text-amber-900">
              Riwayat backup belum bisa dibaca: {riwayatError}
            </p>
          ) : riwayat.length === 0 ? (
            <p className="text-sm text-slate-600">
              Belum ada riwayat backup. Backup pertama lewat Jalur 1 atau Jalur 2 akan tercatat di sini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="px-3 py-2">Tanggal / jam</th>
                    <th className="px-3 py-2">Oleh</th>
                    <th className="px-3 py-2">Jalur</th>
                    <th className="px-3 py-2">Hasil</th>
                    <th className="px-3 py-2 text-right">Baris</th>
                    <th className="px-3 py-2">File / tujuan</th>
                  </tr>
                </thead>
                <tbody>
                  {riwayat.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 align-top">
                      <td className="px-3 py-1.5 whitespace-nowrap">{r.dibuatPadaWib}</td>
                      <td className="px-3 py-1.5">{r.oleh || "—"}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">{JALUR_LABEL[r.jalur] ?? r.jalur}</td>
                      <td className="px-3 py-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                            r.hasil === "berhasil"
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-rose-100 text-rose-900"
                          }`}
                        >
                          {r.hasil === "berhasil" ? "Berhasil" : "Gagal"}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-right font-bold tabular-nums">
                        {r.jumlahBaris.toLocaleString("id-ID")}
                      </td>
                      <td className="px-3 py-1.5 text-xs text-slate-600">
                        {r.namaFile && <span className="font-semibold text-slate-800">{r.namaFile}</span>}
                        {r.tujuan && <span className="block">{r.tujuan}</span>}
                        {r.pesan && <span className="block">{r.pesan}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Isi file backup — keterangan saja, tanpa tombol */}
      <Card className="mb-4">
        <CardHeader
          color="purple"
          title="Isi file backup"
          action={
            <HelpButton title="Isi file backup">
              <p>
                Satu file <strong>.json</strong> berisi data master + data bergerak di bawah ini, lengkap dengan
                keterangan <strong>tanggal/jam WIB</strong> dan <strong>jumlah baris</strong> tiap bagian. Angka di
                bawah dihitung dari data riil saat halaman dibuka. Total{" "}
                <strong>{total.toLocaleString("id-ID")} baris</strong>.
              </p>
            </HelpButton>
          }
        />
        <CardBody>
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
        </CardBody>
      </Card>

      {/* Arsip gambar kerja */}
      <Card className="mb-4">
        <CardHeader
          color="cyan"
          title="Arsip Gambar Kerja"
          action={
            <HelpButton title="Arsip Gambar Kerja">
              <p>Gambar PO selesai yang sudah tua dipindah ke Google Drive supaya database tidak membengkak</p>
            </HelpButton>
          }
        />
        <CardBody>
          <ArsipPanel riwayat={riwayatArsip} />
        </CardBody>
      </Card>

      <Card className="mb-4">
        <CardHeader color="amber" title="Keamanan — baca dulu" />
        <CardBody>
          <p className="text-xs leading-relaxed text-slate-600">
            File backup berisi data usaha lengkap (PO, BOM, stok, invoice, Register) — perlakukan seperti buku kas:
            simpan di tempat aman milik perusahaan, jangan kirim ke grup terbuka.{" "}
            <strong>Kata sandi pengguna tidak ikut</strong> di dalam file; sesudah pulihkan, pengguna yang sudah ada
            mempertahankan kata sandinya, pengguna baru dari backup diatur ulang kata sandinya oleh Admin.{" "}
            <strong>Pulihkan menimpa data yang sekarang</strong> — buat backup dulu sebelum memulihkan, dan cocokkan
            nama perusahaan + tanggal/jam file sebelum menekan tombol pulihkan. File yang rusak atau diubah isinya
            ditolak sistem (cek jumlah baris + tanda integritas).
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader gradient="bg-gradient-to-r from-[#b91c1c] to-[#dc2626]" title="Pulihkan dari file backup" />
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
