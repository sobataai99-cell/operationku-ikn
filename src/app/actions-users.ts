"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { MODULES, can, isFullAccessRole, isLevel, pengaturanManager, type Level } from "@/lib/rbac";

/**
 * Kelola pengguna, role, dan matriks hak akses (Pengaturan → Pengguna /
 * Hak Akses). Semua aksi di sini mengecek level Pengaturan di server —
 * bukan hanya disembunyikan di tampilan.
 */

function rolesDariForm(formData: FormData): string[] {
  const list = formData.getAll("roles").filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean);
  const single = str(formData.get("role"));
  return [...new Set(list.length ? list : single ? [single] : [])];
}
async function simpanUserRoles(userId: number, roles: string[]) {
  await db!.delete(schema.userRoles).where(eq(schema.userRoles.userId, userId));
  await db!.insert(schema.userRoles).values(roles.map((role) => ({ userId, role })));
}
function str(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

function selesai(halaman: string, pesan: string): never {
  revalidatePath("/pengaturan/pengguna");
  revalidatePath("/pengaturan/hak-akses");
  redirect(`${halaman}?pesan=${encodeURIComponent(pesan)}`);
}

async function wajibAdmin(halaman: string) {
  const admin = await pengaturanManager();
  if (!admin || !db) selesai(halaman, "Hanya admin yang boleh mengubah ini.");
  return admin!;
}

export async function addUser(formData: FormData): Promise<void> {
  const halaman = "/pengaturan/pengguna";
  await wajibAdmin(halaman);
  const name = str(formData.get("name"));
  const username = str(formData.get("username")).toLowerCase();
  const roles = rolesDariForm(formData);
  const role = roles[0] ?? "";
  const password = str(formData.get("password")) || "ikn2026";
  if (!name || !username || !role) selesai(halaman, "Nama, username, dan role wajib diisi.");
  if (!/^[a-z0-9._-]+$/.test(username)) {
    selesai(halaman, "Username hanya boleh huruf kecil, angka, titik, strip, atau garis bawah.");
  }
  if (password.length < 6) selesai(halaman, "Kata sandi awal minimal 6 karakter.");
  for (const r of roles) {
    const rr = await db!.select().from(schema.roles).where(eq(schema.roles.name, r));
    if (rr.length === 0) selesai(halaman, `Role "${r}" tidak ditemukan.`);
  }
  const ada = await db!.select().from(schema.users).where(eq(schema.users.username, username));
  if (ada.length > 0) selesai(halaman, `Username "${username}" sudah dipakai.`);
  const [baru] = await db!.insert(schema.users).values({
    name, username, role, passwordHash: await hashPassword(password), active: true,
  }).returning();
  await simpanUserRoles(baru.id, roles);
  selesai(halaman, `Pengguna ${name} (${username}) ditambahkan dengan role ${roles.join(" + ")}.`);
}

export async function updateUser(formData: FormData): Promise<void> {
  const halaman = "/pengaturan/pengguna";
  const admin = await wajibAdmin(halaman);
  const id = Number(formData.get("id"));
  const name = str(formData.get("name"));
  const roles = rolesDariForm(formData);
  const role = roles[0] ?? "";
  const active = str(formData.get("active")) === "aktif";
  if (!id || !name || !role) selesai(halaman, "Nama dan role wajib diisi.");
  if (id === admin.id && !active) selesai(halaman, "Tidak bisa menonaktifkan akun sendiri.");
  if (id === admin.id && JSON.stringify([...roles].sort()) !== JSON.stringify([...admin.roles].sort())) {
    selesai(halaman, "Tidak bisa mengubah role akun sendiri, supaya tidak terkunci dari akses.");
  }
  for (const r of roles) {
    const rr = await db!.select().from(schema.roles).where(eq(schema.roles.name, r));
    if (rr.length === 0) selesai(halaman, `Role "${r}" tidak ditemukan.`);
  }
  await db!.update(schema.users).set({ name, role, active }).where(eq(schema.users.id, id));
  await simpanUserRoles(id, roles);
  selesai(halaman, `Pengguna ${name} diperbarui.`);
}

export async function resetUserPassword(formData: FormData): Promise<void> {
  const halaman = "/pengaturan/pengguna";
  await wajibAdmin(halaman);
  const id = Number(formData.get("id"));
  const password = str(formData.get("password"));
  if (!id || password.length < 6) selesai(halaman, "Kata sandi baru minimal 6 karakter.");
  const rows = await db!.select().from(schema.users).where(eq(schema.users.id, id));
  if (rows.length === 0) selesai(halaman, "Pengguna tidak ditemukan.");
  await db!
    .update(schema.users)
    .set({ passwordHash: await hashPassword(password) })
    .where(eq(schema.users.id, id));
  // Sesi lama pengguna itu dimatikan, supaya ia masuk lagi dengan kata sandi baru.
  await db!.delete(schema.sessions).where(eq(schema.sessions.userId, id));
  selesai(halaman, `Kata sandi ${rows[0].name} sudah direset. Sampaikan kata sandi barunya ke yang bersangkutan.`);
}

export async function addRole(formData: FormData): Promise<void> {
  const halaman = "/pengaturan/hak-akses";
  await wajibAdmin(halaman);
  const name = str(formData.get("name"));
  if (!name) selesai(halaman, "Nama role wajib diisi.");
  const ada = await db!.select().from(schema.roles).where(eq(schema.roles.name, name));
  if (ada.length > 0) selesai(halaman, `Role "${name}" sudah ada.`);
  const [role] = await db!.insert(schema.roles).values({ name }).returning();
  await db!
    .insert(schema.permissions)
    .values(MODULES.map((module) => ({ roleId: role.id, module, level: "none" as Level })));
  selesai(halaman, `Role "${name}" ditambahkan. Atur levelnya di matriks di bawah, lalu tekan Simpan.`);
}

/** Simpan seluruh matriks hak akses (satu form, satu tombol Simpan). */
export async function savePermissionMatrix(formData: FormData): Promise<void> {
  const halaman = "/pengaturan/hak-akses";
  await wajibAdmin(halaman);
  const roles = await db!.select().from(schema.roles);
  const updates: { roleId: number; module: string; level: Level }[] = [];
  for (const role of roles) {
    for (const module of MODULES) {
      const raw = str(formData.get(`perm__${role.id}__${module}`));
      if (!isLevel(raw)) continue;
      // Pengaman anti-terkunci: role akses penuh (Admin/Konsultan Sistem)
      // tidak boleh kehilangan Pengaturan.
      if (isFullAccessRole(role.name) && module === "Pengaturan" && !can(raw, "kelola")) {
        selesai(halaman, `Role ${role.name} harus tetap bisa mengelola Pengaturan, supaya tidak ada yang terkunci di luar.`);
      }
      updates.push({ roleId: role.id, module, level: raw });
    }
  }
  for (const u of updates) {
    await db!
      .insert(schema.permissions)
      .values(u)
      .onConflictDoUpdate({
        target: [schema.permissions.roleId, schema.permissions.module],
        set: { level: u.level },
      });
  }
  selesai(halaman, "Matriks hak akses tersimpan. Menu tiap orang langsung mengikuti.");
}
