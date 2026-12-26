import { getSessionUser } from "@/lib/auth";
import { BackupError } from "@/lib/backup";
import { disconnectDrive } from "@/lib/backup-drive";

/** Putuskan sambungan Google Drive — hanya Admin / Konsultan Sistem. */
export async function POST() {
  try {
    const user = await getSessionUser();
    await disconnectDrive(user);
    return Response.json({ ok: true });
  } catch (err) {
    const status = err instanceof BackupError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Sambungan Google Drive gagal diputuskan.";
    return Response.json({ ok: false, error: message }, { status });
  }
}
