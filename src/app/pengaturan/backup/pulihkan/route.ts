import { getSessionUser } from "@/lib/auth";
import { BACKUP_MAX_BYTES, BackupError, restoreBackup } from "@/lib/backup";

/**
 * Pulihkan data dari file backup — menimpa data sekarang dalam satu
 * transaksi sesudah validasi ulang di server + centang konfirmasi.
 * Hanya Admin / Konsultan Sistem.
 */
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    const form = await request.formData();
    if (form.get("konfirmasi") !== "1") {
      throw new BackupError("Centang konfirmasi dulu sebelum memulihkan.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new BackupError("Pilih file backup (.json) dulu.");
    if (file.size > BACKUP_MAX_BYTES) {
      throw new BackupError("File backup terlalu besar (maksimal 100 MB) — ditolak, tidak ada data yang ditimpa.");
    }
    const result = await restoreBackup(user, await file.text(), { fileName: file.name });
    return Response.json({ ok: true, ...result });
  } catch (err) {
    const status = err instanceof BackupError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Pulihkan gagal — data sekarang tidak berubah.";
    return Response.json({ ok: false, error: message }, { status });
  }
}
