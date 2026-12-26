import { getSessionUser } from "@/lib/auth";
import { BackupError } from "@/lib/backup";
import { backupKeDrive } from "@/lib/backup-drive";

/**
 * Backup sekarang ke Google Drive — hanya Admin / Konsultan Sistem.
 * Hasil/gagal tercatat di riwayat backup.
 */
export async function POST() {
  try {
    const user = await getSessionUser();
    const hasil = await backupKeDrive(user, "drive");
    return Response.json({ ok: true, ...hasil });
  } catch (err) {
    const status = err instanceof BackupError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Backup ke Google Drive gagal.";
    return Response.json({ ok: false, error: message }, { status });
  }
}
