import { getSessionUser } from "@/lib/auth";
import { BACKUP_MAX_BYTES, BackupError, previewBackup } from "@/lib/backup";

/**
 * Pratinjau isi file backup di server (validasi format/perusahaan/
 * jumlah baris/integritas) — belum ada data yang ditimpa.
 * Hanya Admin / Konsultan Sistem.
 */
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new BackupError("Pilih file backup (.json) dulu.");
    if (file.size > BACKUP_MAX_BYTES) {
      throw new BackupError("File backup terlalu besar (maksimal 100 MB) — ditolak, tidak ada data yang ditimpa.");
    }
    const preview = await previewBackup(user, await file.text());
    return Response.json({ ok: true, preview });
  } catch (err) {
    const status = err instanceof BackupError ? err.status : 500;
    const message = err instanceof Error ? err.message : "File backup tidak bisa dibaca.";
    return Response.json({ ok: false, error: message }, { status });
  }
}
