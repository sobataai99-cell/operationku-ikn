import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { assertBackupAdmin, BackupError } from "@/lib/backup";
import {
  DRIVE_DEFAULT_FOLDER,
  DRIVE_OAUTH_COOKIE,
  driveRedirectUri,
  ensureFolderPath,
  exchangeCode,
  rapikanFolder,
  saveDriveConnection,
} from "@/lib/backup-drive";

/**
 * Callback OAuth Google: cocokkan state cookie, tukar code jadi
 * refresh token, baca email akun, cari/buat folder tujuan, simpan
 * sambungan (token terenkripsi). Sukses/gagal kembali ke halaman
 * Backup dengan ?drive=terhubung / ?drive_error=<pesan awam>.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const kembali = (params: Record<string, string>) => {
    const tujuan = new URL("/pengaturan/backup", url.origin);
    for (const [k, v] of Object.entries(params)) tujuan.searchParams.set(k, v);
    return Response.redirect(tujuan, 302);
  };
  const c = await cookies();
  try {
    const user = assertBackupAdmin(await getSessionUser());

    if (url.searchParams.get("error")) {
      throw new BackupError("Izin Google Drive dibatalkan — sambungan tidak berubah.");
    }
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state") ?? "";
    if (!code) throw new BackupError("Kode izin Google tidak ada — coba hubungkan lagi.");

    let cookieState = "";
    let emailHarapan = "";
    let folder = rapikanFolder(url.searchParams.get("folder") ?? DRIVE_DEFAULT_FOLDER);
    const mentah = c.get(DRIVE_OAUTH_COOKIE)?.value;
    if (mentah) {
      try {
        const parsed = JSON.parse(Buffer.from(mentah, "base64url").toString("utf8")) as {
          state?: string;
          folder?: string;
          email?: string;
        };
        cookieState = parsed.state ?? "";
        emailHarapan = (parsed.email ?? "").trim().toLowerCase();
        if (parsed.folder) folder = rapikanFolder(parsed.folder);
      } catch {
        /* cookie rusak = state tidak cocok di bawah */
      }
    }
    const a = Buffer.from(state);
    const b = Buffer.from(cookieState);
    if (!cookieState || a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new BackupError(
        "Sesi menghubungkan Drive kedaluwarsa atau tidak cocok — mulai lagi dari halaman Backup.",
      );
    }

    const { refreshToken, accessToken, email } = await exchangeCode(
      code,
      driveRedirectUri(url.origin),
    );
    if (emailHarapan && email.trim().toLowerCase() !== emailHarapan) {
      throw new BackupError(
        `Akun Google yang masuk (${email}) bukan email tujuan yang diisi (${emailHarapan}) — sambungan tidak disimpan. Keluar dari akun itu / pilih akun yang benar, lalu hubungkan lagi.`,
      );
    }
    const folderId = await ensureFolderPath(accessToken, folder);
    await saveDriveConnection({
      email,
      folder,
      folderId,
      refreshToken,
      oleh: `${user.name} (${user.role})`,
    });
    return kembali({ drive: "terhubung" });
  } catch (err) {
    const message =
      err instanceof BackupError ? err.message : "Sambungan Google Drive gagal — coba lagi.";
    return kembali({ drive_error: message });
  } finally {
    c.delete({ name: DRIVE_OAUTH_COOKIE, path: "/pengaturan/backup/drive" });
  }
}
