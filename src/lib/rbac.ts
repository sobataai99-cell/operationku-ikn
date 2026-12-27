import { eq, inArray } from "drizzle-orm";
import { getSessionUser, type SessionUser } from "./auth";
import { db } from "@/db";
import * as schema from "@/db/schema";

/**
 * Hak akses per SDM (RBAC, pola ERP 4 Pilar — skala OperationKu satu
 * perusahaan). Tiap pengguna punya role; role menentukan level tiap modul
 * lewat matriks di Pengaturan → Hak Akses.
 * Level: none (tidak tampil) < lihat < kelola.
 * ACC tidak diatur level ini, melainkan jabatan (Purchasing, Desain,
 * Admin SPK, Koordinator Vendor, Finance, Owner/Admin/Konsultan Sistem).
 */

export type Level = "none" | "lihat" | "kelola";

export const LEVELS: { id: Level; label: string }[] = [
  { id: "none", label: "Tidak bisa" },
  { id: "lihat", label: "Lihat" },
  { id: "kelola", label: "Kelola" },
];

/** Modul = menu OperationKu. Nama ini yang disimpan di tabel permissions. */
export const MODULES = [
  "Dashboard",
  "Antrean",
  "Pesanan (PO)",
  "Vendor",
  "Bahan",
  "Invoice",
  "HPP",
  "Laporan",
  "Data Master",
  "Pengaturan",
] as const;

export type ModuleName = (typeof MODULES)[number];

const RANK: Record<Level, number> = { none: 0, lihat: 1, kelola: 2 };

/**
 * Role akses penuh: pengaman anti-terkunci untuk Owner/Admin/Konsultan
 * Sistem. "Owner" untuk pemilik usaha (Amir 2026-12-27, pengguna belum
 * ditunjuk); "Admin" untuk admin sistem IKN; "Konsultan Sistem" untuk
 * Amir (Amir 2026-12-24: label role-nya bukan Admin).
 */
export const FULL_ACCESS_ROLES = ["Owner", "Admin", "Konsultan Sistem"] as const;

/** Urutan tampil role: Owner paling atas, lalu Admin, Konsultan Sistem. */
export function sortRoles<T extends { id: number; name: string }>(roles: T[]): T[] {
  const rank = (name: string) => {
    const i = (FULL_ACCESS_ROLES as readonly string[]).indexOf(name);
    return i === -1 ? FULL_ACCESS_ROLES.length : i;
  };
  return [...roles].sort((a, b) => rank(a.name) - rank(b.name) || a.id - b.id);
}

export function isFullAccessRole(role: string): boolean {
  return (FULL_ACCESS_ROLES as readonly string[]).includes(role);
}
export function hasFullAccess(u: SessionUser | null | undefined): boolean {
  return !!u && u.roles.some(isFullAccessRole);
}

export function can(level: Level, required: Level): boolean {
  return RANK[level] >= RANK[required];
}

export function isLevel(v: string): v is Level {
  return v === "none" || v === "lihat" || v === "kelola";
}

/**
 * Nilai lama sebelum matriks disederhanakan jadi 3 level
 * (Amir 2026-12-27). Approve/Penuh dulu tidak dibedakan dari Kelola,
 * jadi dibaca sebagai Kelola — termasuk bila file backup lama
 * dipulihkan sebelum migrasi 0012 sempat jalan lagi.
 */
export function normalizeLevel(v: string): Level | null {
  if (isLevel(v)) return v;
  if (v === "approve" || v === "penuh") return "kelola";
  return null;
}

/** Matriks hak akses role pengguna yang sedang masuk: nama modul → level. */
export async function getPermissionMap(user?: SessionUser | null): Promise<Map<string, Level>> {
  const u = user === undefined ? await getSessionUser() : user;
  const map = new Map<string, Level>();
  for (const m of MODULES) map.set(m, "none");
  if (!u) return map;
  if (db) {
    try {
      const roleRows = await db.select().from(schema.roles).where(inArray(schema.roles.name, u.roles));
      if (roleRows.length > 0) {
        const perms = await db
          .select()
          .from(schema.permissions)
          .where(inArray(schema.permissions.roleId, roleRows.map((r) => r.id)));
        // Gabungan semua role: level tertinggi per menu yang menang.
        for (const p of perms) {
          const level = normalizeLevel(p.level);
          if (level && RANK[level] > RANK[map.get(p.module) ?? "none"]) map.set(p.module, level);
        }
        return map;
      }
    } catch {
      // database tidak terjangkau → jatuh ke pengaman di bawah
    }
  }
  // Pengaman anti-terkunci: role akses penuh selalu Kelola bila matriksnya belum ada.
  if (hasFullAccess(u)) for (const m of MODULES) map.set(m, "kelola");
  return map;
}

export async function moduleLevel(moduleName: ModuleName): Promise<Level> {
  const map = await getPermissionMap();
  return map.get(moduleName) ?? "none";
}

/**
 * Pengguna yang boleh mengelola Pengaturan (halaman Pengguna & Hak Akses).
 * Null bila belum login atau level Pengaturan di bawah "kelola".
 */
export async function pengaturanManager(): Promise<SessionUser | null> {
  const u = await getSessionUser();
  if (!u) return null;
  const map = await getPermissionMap(u);
  return can(map.get("Pengaturan") ?? "none", "kelola") ? u : null;
}
