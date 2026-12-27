import { connection } from "next/server";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db, hasDb } from "@/db";
import * as schema from "@/db/schema";
import { LEVELS, MODULES, normalizeLevel, pengaturanManager, sortRoles } from "@/lib/rbac";
import { addRole, savePermissionMatrix } from "@/app/actions-users";
import { Card, CardBody, CardHeader, Field, btnPrimary, inputCls } from "@/components/ui";
import { HelpButton } from "@/components/HelpButton";
import { InputPopup } from "@/components/InputPopup";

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
  const sortedRoles = sortRoles(roles);
  const levelOf = (roleId: number, module: string) =>
    normalizeLevel(perms.find((p) => p.roleId === roleId && p.module === module)?.level ?? "none") ?? "none";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Hak Akses</h1>
            <HelpButton title="Hak Akses">
              <p>
                Siapa boleh apa. Tiap role diatur levelnya per menu, sekarang cukup <b>3 level</b>:
              </p>
              <ul className="list-disc pl-5">
                <li><b>Tidak bisa</b> — menu tidak tampil sama sekali.</li>
                <li><b>Lihat</b> — menu tampil, hanya membaca.</li>
                <li><b>Kelola</b> — boleh menambah, mengubah, dan menghapus data di menu itu.</li>
              </ul>
              <p>
                Level <b>Approve</b> dan <b>Penuh</b> dihapus karena selama ini tidak dibedakan dari Kelola. Nilai lama
                Approve/Penuh otomatis menjadi Kelola, tidak ada yang kehilangan akses.
              </p>
              <p><b>ACC tetap per jabatan</b>, seperti alur kerja IKN:</p>
              <ul className="list-disc pl-5">
                <li>ACC bahan — Purchasing</li>
                <li>ACC desain — Desain</li>
                <li>Terbitkan SPK — Admin SPK</li>
                <li>Distribusi vendor &amp; keputusan reject QC — Koordinator Vendor</li>
                <li>Validasi Register HPP — Finance</li>
                <li>Backup &amp; Pulihkan — Owner / Admin / Konsultan Sistem</li>
              </ul>
              <p>Jadi tombol ACC muncul karena jabatannya berhak, bukan karena levelnya.</p>
            </HelpButton>
          </div>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">Siapa boleh apa.</p>
        </div>
        {
          <InputPopup
            buttonLabel="+ Tambah Role"
            title="Tambah role"
            sub="Role baru mulai dari semua menu Tidak bisa — atur levelnya di matriks di bawah, lalu pasang ke pengguna di halaman Pengguna."
            submitLabel="Tambah role"
            gridClassName="sm:grid-cols-1"
            action={async (fd) => { "use server"; await addRole(fd); }}
          >
            <Field label="Nama role">
              <input name="name" required placeholder="mis. QC" className={inputCls} />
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
          title="Matriks hak akses"
          action={
            <HelpButton title="Matriks hak akses">
              <p>Ubah level yang perlu, lalu tekan Simpan matriks. Menu tiap orang langsung mengikuti.</p>
              <p>Pilihannya sekarang hanya Tidak bisa, Lihat, atau Kelola.</p>
            </HelpButton>
          }
        />
        <CardBody>
          <form action={savePermissionMatrix}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-left">
                    <th className="px-2 py-2 text-[15px] font-bold text-black">Role</th>
                    {MODULES.map((m) => (
                      <th key={m} className="px-1 py-2 text-[15px] font-bold text-black">{m}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedRoles.map((r) => (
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
                Role Owner, Admin, dan Konsultan Sistem harus tetap bisa mengelola Pengaturan, supaya tidak ada yang terkunci di luar.
              </p>
            </div>
          </form>
        </CardBody>
      </Card>

    </div>
  );
}
