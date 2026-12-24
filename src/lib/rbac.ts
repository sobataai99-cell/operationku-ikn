import { eq } from "drizzle-orm";
import { getSessionUser, type SessionUser } from "./auth";
import { db } from "@/db";
import * as schema from "@/db/schema";

/**
 * Hak akses per SDM (RBAC, pola ERP 4 Pilar — skala OperationKu satu
 * perusahaan). Tiap pengguna punya role; role menentukan level tiap modul
 * lewat matriks di Pengaturan → Hak Akses.
 * Level: none (tidak tampil) < lihat < kelola < approve < penuh.
 */

export type Level = "none" | "lihat" | "kelola" | "approve" | "penuh";

export const LEVELS: { id: Level; label: string }[] = [
  { id: "none", label: "Tidak bisa" },
  { id: "lihat", label: "Lihat" },
  { id: "kelola", label: "Kelola" },
  { id: "approve", label: "Approve" },
  { id: "penuh", label: "Penuh" },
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

const RANK: Record<Level, number> = { none: 0, lihat: 1, kelola: 2, approve: 3, penuh: 4 };

/**
 * Role akses penuh: boleh semua aksi di semua modul (setara Admin).
 * "Admin" untuk admin sistem IKN; "Konsultan Sistem" untuk Amir
 * (Amir 2026-12-24: label role-nya bukan Admin).
 */
export const FULL_ACCESS_ROLES = ["Admin", "Konsultan Sistem"] as const;

export function isFullAccessRole(role: string): boolean {
  return (FULL_ACCESS_ROLES as readonly string[]).includes(role);
}

export function can(level: Level, required: Level): boolean {
  return RANK[level] >= RANK[required];
}

export function isLevel(v: string): v is Level {
  return v === "none" || v === "lihat" || v === "kelola" || v === "approve" || v === "penuh";
}

/** Matriks hak akses role pengguna yang sedang masuk: nama modul → level. */
export async function getPermissionMap(user?: SessionUser | null): Promise<Map<string, Level>> {
  const u = user === undefined ? await getSessionUser() : user;
  const map = new Map<string, Level>();
  for (const m of MODULES) map.set(m, "none");
  if (!u) return map;
  if (db) {
    try {
      const roleRows = await db.select().from(schema.roles).where(eq(schema.roles.name, u.role));
      if (roleRows.length > 0) {
        const perms = await db
          .select()
          .from(schema.permissions)
          .where(eq(schema.permissions.roleId, roleRows[0].id));
        for (const p of perms) {
          if (isLevel(p.level)) map.set(p.module, p.level);
        }
        return map;
      }
    } catch {
      // database tidak terjangkau → jatuh ke pengaman di bawah
    }
  }
  // Pengaman anti-terkunci: role akses penuh selalu penuh bila matriksnya belum ada.
  if (isFullAccessRole(u.role)) for (const m of MODULES) map.set(m, "penuh");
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
