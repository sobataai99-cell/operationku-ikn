import { getSessionUser } from "@/lib/auth";
import { getPermissionMap, type Level } from "@/lib/rbac";
import Sidebar from "./Sidebar";

export function SidebarSkeleton() {
  return <div className="hidden lg:block lg:w-64" aria-hidden="true" />;
}

/**
 * SidebarLoader (server): mengambil pengguna yang sedang masuk + matriks
 * hak aksesnya, lalu menyerahkannya ke Sidebar (client) supaya menu yang
 * levelnya "none" tidak tampil.
 */
export default async function SidebarLoader() {
  const user = await getSessionUser();
  if (!user) return null;
  const map = await getPermissionMap(user);
  const levels: Record<string, Level> = Object.fromEntries(map);
  return <Sidebar userName={user.name} userRole={user.roles.join(" + ")} levels={levels} />;
}
