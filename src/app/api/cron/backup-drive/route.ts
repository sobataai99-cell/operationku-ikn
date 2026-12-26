import { BackupError } from "@/lib/backup";
import { cronSecretCocok, runScheduledBackupIfDue } from "@/lib/backup-drive";

/**
 * Cron backup otomatis Google Drive (Vercel Cron tiap jam, lihat
 * vercel.json). Route ini dikecualikan dari gerbang login di
 * src/proxy.ts karena cron tidak punya sesi — sebagai gantinya wajib
 * header Authorization: Bearer <CRON_SECRET> (dikirim Vercel bila
 * env CRON_SECRET terisi) atau x-cron-secret.
 * Backup hanya jalan bila jadwal aktif dan jam/hari WIB cocok.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET?.trim()) {
    return Response.json(
      {
        ok: false,
        error:
          "Backup otomatis belum diaktifkan di server: pengaturan CRON_SECRET belum diisi di Vercel Environment Variables.",
      },
      { status: 503 },
    );
  }
  if (!cronSecretCocok(request)) {
    return Response.json({ ok: false, error: "Tidak berwenang." }, { status: 401 });
  }
  try {
    const hasil = await runScheduledBackupIfDue();
    return Response.json({ ok: true, ...hasil });
  } catch (err) {
    const status = err instanceof BackupError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Backup otomatis gagal.";
    return Response.json({ ok: false, error: message }, { status });
  }
}
