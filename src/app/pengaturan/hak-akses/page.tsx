import { connection } from "next/server";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db, hasDb } from "@/db";
import * as schema from "@/db/schema";
import { LEVELS, MODULES, pengaturanManager } from "@/lib/rbac";
import { addRole, savePermissionMatrix } from "@/app/actions-users";
import { Card, CardBody, CardHeader, PageTitle, btnGhost, btnPrimary, inputCls, labelCls } from "@/components/ui";

/**
 * Pengaturan → Hak Akses: matriks role × modul (pola ERP).
 * Baris = role, kolom = modul/menu. Level "Tidak bisa" membuat menu itu
 * tidak tampil sama sekali untuk role tersebut.
 */
export default async function HakAksesPage({
  searchParams,
}: {
  searchParams: Promise<{ pesan?: string }>;
}) {
  await connection();
  const admin = await pengaturanManager();
  if (!admin) redirect("/");
  const { pesan } = await searchParams;
  const [roles, perms] =
    db && hasDb
      ? await Promise.all([
          db.select().from(schema.roles).orderBy(asc(schema.roles.id)),
          db.select().from(schema.permissions),
        ])
      : [[], []];
  const levelOf = (roleId: number, module: string) =>
    perms.find((p) => p.roleId === roleId && p.module === module)?.level ?? "none";

  return (
    <div>
      <PageTitle
        title="Hak Akses"
        sub="Siapa boleh apa. Tiap role diatur levelnya per menu: Tidak bisa (menu tidak tampil), Lihat, Kelola, Approve, Penuh."
      />
      {pesan && (
        <p className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">
          {pesan}
        </p>
      )}

      <Card className="mb-4">
        <CardHeader title="Matriks hak akses" sub="Ubah level yang perlu, lalu tekan Simpan matriks. Menu tiap orang langsung mengikuti." />
        <CardBody>
          <form action={savePermissionMatrix}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-left">
                    <th className="px-2 py-2 font-bold text-slate-700">Role</th>
                    {MODULES.map((m) => (
                      <th key={m} className="px-1 py-2 text-xs font-bold text-slate-700">{m}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {roles.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-2 py-2 font-semibold whitespace-nowrap text-slate-900">{r.name}</td>
                      {MODULES.map((m) => (
                        <td key={m} className="px-1 py-1.5">
                          <select
                            name={`perm__${r.id}__${m}`}
                            defaultValue={levelOf(r.id, m)}
                            aria-label={`Level ${r.name} di ${m}`}
                            className="w-full min-w-24 rounded-lg border border-slate-300 bg-white px-1.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-200 focus:outline-none"
                          >
                            {LEVELS.map((lv) => (
                              <option key={lv.id} value={lv.id}>{lv.label}</option>
                            ))}
                          </select>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="submit" className={btnPrimary}>Simpan matriks</button>
              <p className="text-xs text-slate-500">
                Role Admin harus tetap bisa mengelola Pengaturan, supaya tidak ada yang terkunci di luar.
              </p>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Tambah role" sub="Role baru mulai dari semua menu Tidak bisa — atur levelnya di matriks di atas, lalu pasang ke pengguna di halaman Pengguna." />
        <CardBody>
          <form action={addRole} className="flex flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1 sm:max-w-xs">
              <label className={labelCls} htmlFor="roleName">Nama role</label>
              <input id="roleName" name="name" required placeholder="mis. QC" className={inputCls} />
            </div>
            <button type="submit" className={btnGhost}>Tambah role</button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
