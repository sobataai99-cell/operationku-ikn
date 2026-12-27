import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";

/**
 * Login & sesi (tahap 1 swimlane, pola ERP 4 Pilar).
 * Sesi = token acak di tabel sessions + cookie httpOnly "operationku-session".
 * Kata sandi disimpan sebagai hash bcrypt, tidak pernah mentah.
 */

export const SESSION_COOKIE = "operationku-session";
const SESSION_DAYS = 7;

export type SessionUser = { id: number; name: string; username: string; role: string; roles: string[] };

/** Punya salah satu jabatan ini? (satu orang bisa beberapa role) */
export function hasRole(u: SessionUser | null | undefined, ...roles: string[]): boolean {
  return !!u && roles.some((r) => u.roles.includes(r));
}
/** Jabatan yang dicatat di log untuk aksi ini: jabatan terkait bila dipunyai. */
export function actorRoleFor(u: SessionUser, ...preferred: string[]): string {
  return preferred.find((r) => u.roles.includes(r)) ?? u.role;
}
export function actorLabel(u: SessionUser): string {
  return `${u.name} (${u.roles.join(" + ")})`;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}

export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  if (db) {
    await db.insert(schema.sessions).values({ id: token, userId, expiresAt });
  }
  const c = await cookies();
  c.set(SESSION_COOKIE, token, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return token;
}

export async function destroySession(): Promise<void> {
  const c = await cookies();
  const token = c.get(SESSION_COOKIE)?.value;
  if (token && db) {
    try {
      await db.delete(schema.sessions).where(eq(schema.sessions.id, token));
    } catch {
      /* abaikan */
    }
  }
  c.delete(SESSION_COOKIE);
}

/** Pengguna dari sesi aktif; null bila belum login / sesi kedaluwarsa / nonaktif. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (!db) return null;
  let token: string | undefined;
  try {
    const c = await cookies();
    token = c.get(SESSION_COOKIE)?.value;
  } catch {
    return null; // di luar konteks request (skrip uji) = tidak ada sesi
  }
  if (!token) return null;
  try {
    const rows = await db.select().from(schema.sessions).where(eq(schema.sessions.id, token));
    if (rows.length === 0) return null;
    const s = rows[0];
    if (s.expiresAt.getTime() < Date.now()) {
      await db.delete(schema.sessions).where(eq(schema.sessions.id, token));
      return null;
    }
    const users = await db.select().from(schema.users).where(eq(schema.users.id, s.userId));
    if (users.length === 0 || !users[0].active) return null;
    const u = users[0];
    let roles = [u.role];
    try {
      const rows = await db.select().from(schema.userRoles).where(eq(schema.userRoles.userId, u.id));
      if (rows.length) roles = [...new Set([u.role, ...rows.map((r) => r.role)])];
    } catch { /* tabel belum termigrasi */ }
    return { id: u.id, name: u.name, username: u.username, role: u.role, roles };
  } catch {
    return null;
  }
}

/** Nama pengguna aktif untuk jejak audit; "Sistem" bila tidak ada sesi. */
export async function currentActor(): Promise<string> {
  const u = await getSessionUser();
  return u ? actorLabel(u) : "Sistem";
}
