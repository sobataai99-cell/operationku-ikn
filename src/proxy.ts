import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { neon } from "@neondatabase/serverless";

/**
 * Gerbang login (tahap 1 swimlane, pola ERP + validasi sesi).
 * Di Next 16 konvensi ini bernama "proxy" (pengganti "middleware") dan
 * berjalan di runtime Node, jadi bisa mengecek sesi ke database Neon
 * sebelum halaman dirender. Ini penting: redirect dari layout saja tidak
 * menghentikan render halaman (shell PPR tetap mengirim isi halaman),
 * dan route handler seperti /laporan/csv tidak melewati layout.
 *
 * Hasil validasi di-cache 30 detik per token supaya tidak menembak
 * database di setiap permintaan; sesi yang direset admin tetap tertangkap
 * layout (getSessionUser) paling lambat sesudah cache lewat.
 *
 * Nama cookie harus sama dengan SESSION_COOKIE di src/lib/auth.ts.
 */
const SESSION_COOKIE = "operationku-session";
const CACHE_MS = 30_000;
const cache = new Map<string, { ok: boolean; until: number }>();

async function sessionValid(token: string): Promise<boolean> {
  const url = process.env.DATABASE_URL;
  // Tanpa database (mode contoh lokal) tidak ada akun untuk dicek.
  if (!url) return true;
  const hit = cache.get(token);
  if (hit && hit.until > Date.now()) return hit.ok;
  let ok = false;
  try {
    const sql = neon(url);
    const rows = await sql`
      SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ${token} AND s.expires_at > now() AND u.active = true
      LIMIT 1`;
    ok = rows.length > 0;
  } catch {
    ok = false; // database tidak terjangkau → tutup gerbang, jangan bocorkan data
  }
  cache.set(token, { ok, until: Date.now() + CACHE_MS });
  return ok;
}

export async function proxy(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token || !(await sessionValid(token))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete(SESSION_COOKIE);
    return res;
  }
  const headers = new Headers(req.headers);
  headers.set("x-pathname", req.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Lindungi semua route kecuali: /login, aset _next, favicon,
  // file statis di public (path yang mengandung titik, mis. /logo-operationku.png),
  // dan /api/cron/* (Vercel Cron tidak punya sesi login; route cron
  // wajib memeriksa CRON_SECRET sendiri — lihat api/cron/backup-drive).
  matcher: ["/((?!login|api/cron|_next|favicon.ico|.*\\..*).*)"],
};
