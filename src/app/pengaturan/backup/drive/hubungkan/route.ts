import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { assertBackupAdmin, BackupError } from "@/lib/backup";
import {
  buildAuthUrl,
  DRIVE_OAUTH_COOKIE,
  driveRedirectUri,
  rapikanFolder,
} from "@/lib/backup-drive";

/**
 * Mulai hubungkan Google Drive — hanya Admin / Konsultan Sistem.
 * Query opsional ?folder=OperationKu/Backup (folder tujuan bertingkat,
 * dibuat aplikasi di Drive akun yang dihubungkan).
 * State anti-CSRF + folder disimpan di cookie httpOnly 10 menit,
 * dicocokkan di callback.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    const user = await getSessionUser();
    assertBackupAdmin(user);
    const folder = rapikanFolder(url.searchParams.get("folder"));
    const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BackupError("Isi dulu email tujuan Google Drive perusahaan yang benar, lalu hubungkan lagi.");
    }
    const state = randomBytes(24).toString("hex");
    const c = await cookies();
    c.set(
      DRIVE_OAUTH_COOKIE,
      Buffer.from(JSON.stringify({ state, folder, email }), "utf8").toString("base64url"),
      {
        httpOnly: true,
        path: "/pengaturan/backup/drive",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 600,
      },
    );
    return Response.redirect(buildAuthUrl(state, driveRedirectUri(url.origin), email), 302);
  } catch (err) {
    const message =
      err instanceof BackupError ? err.message : "Sambungan Google Drive gagal dimulai — coba lagi.";
    const tujuan = new URL("/pengaturan/backup", url.origin);
    tujuan.searchParams.set("drive_error", message);
    return Response.redirect(tujuan, 302);
  }
}
