import { connection } from "next/server";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db, hasDb } from "@/db";
import * as schema from "@/db/schema";
import { pengaturanManager, sortRoles } from "@/lib/rbac";
import { addUser, resetUserPassword, updateUser } from "@/app/actions-users";
import { Card, CardBody, CardHeader, Field, inputCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { InputPopup } from "@/components/InputPopup";

/**
 * Pengaturan → Pengguna. Hanya role dengan level Pengaturan Kelola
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
  const sortedRoles = sortRoles(roles);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Pengguna</h1>
            <HelpButton title="Pengguna">
              <p>
                Satu orang satu akun. Role menentukan menu apa saja yang tampil untuk orang itu — atur di halaman Hak
                Akses.
              </p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">Satu orang satu akun.</p>
        </div>
        {
          <InputPopup
            buttonLabel="+ Tambah Pengguna"
            title="Tambah pengguna"
            sub="Kata sandi awal sampaikan ke orangnya; ia bisa menggantinya sendiri di menu Kata sandi."
            submitLabel="Tambah"
            action={async (fd) => { "use server"; await addUser(fd); }}
          >
            <Field label="Nama">
              <input name="name" required placeholder="mis. nama pengguna" className={inputCls} />
            </Field>
            <Field label="Username">
              <input name="username" required autoCapitalize="none" placeholder="mis. okta" className={inputCls} />
            </Field>
            <Field label="Role">
              <select name="role" required className={inputCls} defaultValue="">
                <option value="" disabled>Pilih role…</option>
                {sortedRoles.map((r) => (
                  <option key={r.id} value={r.name}>{r.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Kata sandi awal">
              <input name="password" defaultValue="ikn2026" className={inputCls} />
            </Field>
          </InputPopup>
        }
      </div>
      {pesan && (
        <p className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">
          {pesan}
        </p>
      )}

      <Card>
        <CardHeader
          title={`Daftar pengguna (${users.length})`}
          action={
            <HelpButton title="Daftar pengguna">
              <p>
                Ubah nama, role, atau status aktif lewat tombol Ubah. Reset kata sandi membuat orang itu harus masuk
                lagi.
              </p>
            </HelpButton>
          }
        />
        <CardBody>
          <div className="grid gap-3">
            {users.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-slate-900">{u.name}</p>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">@{u.username}</span>
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">{u.role}</span>
                  {!u.active && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Nonaktif</span>
                  )}
                  {u.id === admin.id && <span className="text-xs font-semibold text-slate-500">(akun kamu)</span>}
                </div>
                <div className="flex shrink-0 gap-2">
                  <InputPopup
                    buttonLabel="Ubah"
                    title={`Ubah pengguna: ${u.name}`}
                    submitLabel="Simpan"
                    variant="small"
                    action={async (fd) => { "use server"; await updateUser(fd); }}
                  >
                    <input type="hidden" name="id" value={u.id} />
                    <Field label="Nama">
                      <input name="name" required defaultValue={u.name} className={inputCls} />
                    </Field>
                    <Field label="Role">
                      <select name="role" required defaultValue={u.role} className={inputCls}>
                        {sortedRoles.map((r) => (
                          <option key={r.id} value={r.name}>{r.name}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Status">
                      <select name="active" defaultValue={u.active ? "aktif" : "nonaktif"} className={inputCls}>
                        <option value="aktif">Aktif</option>
                        <option value="nonaktif">Nonaktif</option>
                      </select>
                    </Field>
                  </InputPopup>
                  <InputPopup
                    buttonLabel="Reset"
                    title={`Reset kata sandi: ${u.name}`}
                    sub="Orang itu harus masuk lagi dengan kata sandi baru."
                    submitLabel="Reset kata sandi"
                    variant="small"
                    gridClassName="sm:grid-cols-1"
                    action={async (fd) => { "use server"; await resetUserPassword(fd); }}
                  >
                    <input type="hidden" name="id" value={u.id} />
                    <Field label="Kata sandi baru">
                      <input name="password" required minLength={6} placeholder="Kata sandi baru" className={inputCls} />
                    </Field>
                  </InputPopup>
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
