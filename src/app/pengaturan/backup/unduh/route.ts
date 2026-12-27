import { getSessionUser } from "@/lib/auth";
import { BackupError, catatBackupHistory, createBackup } from "@/lib/backup";
import { isFullAccessRole, hasFullAccess } from "@/lib/rbac";

/**
 * Unduh backup satu file .json — hanya Admin / Konsultan Sistem.
 * Percobaan berhasil/gagal dicatat ke riwayat backup (jalur pc).
 */
export async function GET() {
  const user = await getSessionUser();
  const oleh = user ? `${user.name} (${user.role})` : "";
  try {
    const backup = await createBackup(user, { jalur: "pc", tujuan: "PC (unduhan)" });
    await catatBackupHistory({
      oleh,
      jalur: "pc",
      hasil: "berhasil",
      namaFile: backup.fileName,
      jumlahBaris: backup.jumlahBaris,
      tujuan: "PC (unduhan)",
      pesan: "File backup diunduh ke PC.",
    });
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
    if (user && hasFullAccess(user)) {
      await catatBackupHistory({
        oleh,
        jalur: "pc",
        hasil: "gagal",
        tujuan: "PC (unduhan)",
        pesan: message,
      });
    }
    return Response.json({ ok: false, error: message }, { status });
  }
}
