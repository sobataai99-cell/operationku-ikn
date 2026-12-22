"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  createSession,
  destroySession,
  getSessionUser,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";

export type LoginResult = { ok: boolean; error?: string };

/** Hash contoh untuk menyamakan waktu jawab bila username tidak ditemukan. */
const DUMMY_HASH = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export async function loginAction(formData: FormData): Promise<LoginResult> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!username || !password) {
    return { ok: false, error: "Isi username dan kata sandi dulu ya." };
  }
  if (!db) {
    return { ok: false, error: "Database belum terhubung. Hubungi admin sistem." };
  }
  const rows = await db.select().from(schema.users).where(eq(schema.users.username, username));
  const user = rows[0];
  // Pesan salah dibuat sama untuk username tidak ada / kata sandi salah /
  // akun nonaktif, supaya tidak membocorkan username mana yang terdaftar.
  const cocok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.active || !cocok) {
    return { ok: false, error: "Username atau kata sandi salah. Coba lagi ya." };
  }
  await createSession(user.id);
  return { ok: true };
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

/** Ganti kata sandi sendiri (halaman Keamanan — semua role boleh). */
export async function changeOwnPassword(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user || !db) redirect("/login");
  const lama = String(formData.get("passwordLama") ?? "");
  const baru = String(formData.get("passwordBaru") ?? "");
  const ulangi = String(formData.get("passwordUlangi") ?? "");
  const gagal = (pesan: string) =>
    redirect(`/pengaturan/keamanan?pesan=${encodeURIComponent(pesan)}`);
  if (baru.length < 6) gagal("Kata sandi baru minimal 6 karakter.");
  if (baru !== ulangi) gagal("Kata sandi baru dan ulangannya tidak sama.");
  const rows = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (rows.length === 0 || !(await verifyPassword(lama, rows[0].passwordHash))) {
    gagal("Kata sandi lama salah.");
  }
  await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(baru) })
    .where(eq(schema.users.id, user.id));
  redirect(`/pengaturan/keamanan?pesan=${encodeURIComponent("Kata sandi berhasil diganti.")}`);
}
