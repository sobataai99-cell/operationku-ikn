import { getSessionUser } from "@/lib/auth";
import { BackupError, createBackup } from "@/lib/backup";

/** Unduh backup satu file .json — hanya Admin / Konsultan Sistem. */
export async function GET() {
  try {
    const user = await getSessionUser();
    const backup = await createBackup(user);
    return new Response(backup.text, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${backup.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Backup-Jumlah-Baris": String(backup.jumlahBaris),
      },
    });
  } catch (err) {
    const status = err instanceof BackupError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Backup gagal dibuat.";
    return Response.json({ ok: false, error: message }, { status });
  }
}
