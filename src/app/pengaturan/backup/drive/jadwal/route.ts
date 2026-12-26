import { getSessionUser } from "@/lib/auth";
import { BackupError } from "@/lib/backup";
import { saveJadwalBackup, type JadwalMode } from "@/lib/backup-drive";

/**
 * Simpan jadwal backup otomatis — hanya Admin / Konsultan Sistem.
 * Body JSON: { mode: "mati"|"harian"|"mingguan", hari: 0-6
 * (0=Minggu..6=Sabtu), jam: 0-23 (WIB) }.
 */
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    const body = (await request.json().catch(() => null)) as {
      mode?: string;
      hari?: number;
      jam?: number;
    } | null;
    if (!body) throw new BackupError("Isian jadwal tidak terbaca — coba lagi.");
    const info = await saveJadwalBackup(user, {
      mode: body.mode as JadwalMode,
      hari: Number(body.hari ?? 1),
      jam: Number(body.jam ?? 2),
    });
    return Response.json({ ok: true, drive: info });
  } catch (err) {
    const status = err instanceof BackupError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Jadwal backup otomatis gagal disimpan.";
    return Response.json({ ok: false, error: message }, { status });
  }
}
