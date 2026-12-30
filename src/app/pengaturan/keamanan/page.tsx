import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { changeOwnPassword } from "@/app/actions-auth";
import { Card, CardBody, CardHeader, PageTitle, btnPrimary, labelCls } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";

/**
 * Pengaturan → Keamanan: ganti kata sandi sendiri.
 * Boleh dibuka semua yang sudah masuk, walau menu Pengaturan tidak tampil
 * untuk role-nya (jalan masuknya dari area nama pengguna di sidebar).
 */
export default async function KeamananPage({
  searchParams,
}: {
  searchParams: Promise<{ pesan?: string }>;
}) {
  await connection();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { pesan } = await searchParams;

  return (
    <div>
      <PageTitle
        title="Keamanan"
        sub={`Akun ${user.name} (@${user.username}, ${user.role}). Ganti kata sandi sendiri di sini.`}
      />
      {pesan && (
        <p className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">
          {pesan}
        </p>
      )}
      <Card className="max-w-lg">
        <CardHeader title="Ganti kata sandi" sub="Minimal 6 karakter. Jangan pakai kata sandi yang sama dengan akun lain." />
        <CardBody>
          <form action={changeOwnPassword} className="grid gap-3">
            <div>
              <label className={labelCls} htmlFor="passwordLama">Kata sandi lama</label>
              <PasswordInput id="passwordLama" name="passwordLama" autoComplete="current-password" required />
            </div>
            <div>
              <label className={labelCls} htmlFor="passwordBaru">Kata sandi baru</label>
              <PasswordInput id="passwordBaru" name="passwordBaru" autoComplete="new-password" required minLength={6} />
            </div>
            <div>
              <label className={labelCls} htmlFor="passwordUlangi">Ulangi kata sandi baru</label>
              <PasswordInput id="passwordUlangi" name="passwordUlangi" autoComplete="new-password" required minLength={6} />
            </div>
            <div>
              <button type="submit" className={btnPrimary}>Ganti kata sandi</button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
