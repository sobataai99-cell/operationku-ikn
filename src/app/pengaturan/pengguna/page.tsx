import { connection } from "next/server";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db, hasDb } from "@/db";
import * as schema from "@/db/schema";
import { pengaturanManager } from "@/lib/rbac";
import { addUser, resetUserPassword, updateUser } from "@/app/actions-users";
import { Card, CardBody, CardHeader, PageTitle, btnGhost, btnPrimary, inputCls, labelCls } from "@/components/ui";

/**
 * Pengaturan → Pengguna. Hanya role dengan level Pengaturan kelola/penuh
 * (praktiknya Admin). Tiap orang satu akun; role menentukan menu yang
 * tampil lewat matriks di halaman Hak Akses.
 */
export default async function PenggunaPage({
  searchParams,
}: {
  searchParams: Promise<{ pesan?: string }>;
}) {
  await connection();
  const admin = await pengaturanManager();
  if (!admin) redirect("/");
  const { pesan } = await searchParams;
  const [users, roles] =
    db && hasDb
      ? await Promise.all([
          db.select().from(schema.users).orderBy(asc(schema.users.name)),
          db.select().from(schema.roles).orderBy(asc(schema.roles.id)),
        ])
      : [[], []];

  return (
    <div>
      <PageTitle
        title="Pengguna"
        sub="Satu orang satu akun. Role menentukan menu apa saja yang tampil untuk orang itu — atur di halaman Hak Akses."
      />
      {pesan && (
        <p className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">
          {pesan}
        </p>
      )}

      <Card className="mb-4">
        <CardHeader title="Tambah pengguna" sub="Kata sandi awal sampaikan ke orangnya; ia bisa menggantinya sendiri di menu Kata sandi." />
        <CardBody>
          <form action={addUser} className="flex flex-wrap items-end gap-2">
            <div className="min-w-40 flex-1">
              <label className={labelCls} htmlFor="name">Nama</label>
              <input id="name" name="name" required placeholder="mis. Okta" className={inputCls} />
            </div>
            <div className="min-w-32 flex-1">
              <label className={labelCls} htmlFor="username">Username</label>
              <input id="username" name="username" required autoCapitalize="none" placeholder="mis. okta" className={inputCls} />
            </div>
            <div className="min-w-40 flex-1">
              <label className={labelCls} htmlFor="role">Role</label>
              <select id="role" name="role" required className={inputCls} defaultValue="">
                <option value="" disabled>Pilih role…</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>{r.name}</option>
                ))}
              </select>
            </div>
            <div className="min-w-32 flex-1">
              <label className={labelCls} htmlFor="password">Kata sandi awal</label>
              <input id="password" name="password" defaultValue="ikn2026" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Tambah</button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Daftar pengguna (${users.length})`} sub="Ubah nama, role, atau status aktif lalu tekan Simpan. Reset kata sandi membuat orang itu harus masuk lagi." />
        <CardBody>
          <div className="grid gap-3">
            {users.map((u) => (
              <div key={u.id} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="font-bold text-slate-900">{u.name}</p>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">@{u.username}</span>
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">{u.role}</span>
                  {!u.active && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Nonaktif</span>
                  )}
                  {u.id === admin.id && <span className="text-xs font-semibold text-slate-500">(akun kamu)</span>}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <form action={updateUser} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={u.id} />
                    <div>
                      <label className={labelCls}>Nama</label>
                      <input name="name" required defaultValue={u.name} className={`${inputCls} w-36`} />
                    </div>
                    <div>
                      <label className={labelCls}>Role</label>
                      <select name="role" required defaultValue={u.role} className={`${inputCls} w-44`}>
                        {roles.map((r) => (
                          <option key={r.id} value={r.name}>{r.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Status</label>
                      <select name="active" defaultValue={u.active ? "aktif" : "nonaktif"} className={`${inputCls} w-28`}>
                        <option value="aktif">Aktif</option>
                        <option value="nonaktif">Nonaktif</option>
                      </select>
                    </div>
                    <button type="submit" className={btnGhost}>Simpan</button>
                  </form>
                  <form action={resetUserPassword} className="flex items-end gap-2">
                    <input type="hidden" name="id" value={u.id} />
                    <div>
                      <label className={labelCls}>Reset kata sandi</label>
                      <input name="password" required minLength={6} placeholder="Kata sandi baru" className={`${inputCls} w-36`} />
                    </div>
                    <button type="submit" className={btnGhost}>Reset</button>
                  </form>
                </div>
              </div>
            ))}
            {users.length === 0 && <p className="text-sm text-slate-500">Belum ada pengguna.</p>}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
