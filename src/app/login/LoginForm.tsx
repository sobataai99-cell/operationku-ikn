"use client";

import { useState } from "react";
import { loginAction } from "@/app/actions-auth";
import { btnPrimary, inputCls, labelCls } from "@/components/ui";

/** Formulir masuk OperationKu — satu langkah: username + kata sandi. */
export default function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("username", username);
      fd.set("password", password);
      const r = await loginAction(fd);
      if (!r.ok) {
        setError(r.error ?? "Username atau kata sandi salah. Coba lagi ya.");
        return;
      }
      window.location.href = "/";
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#0a0f38] to-[#141a52] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto w-20 rounded-xl bg-white p-1.5">
            <img src="/logo-operationku.png" alt="Logo OperationKu" className="h-auto w-full rounded-lg object-contain" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">OperationKu</h1>
          <p className="mt-1 text-sm text-blue-200/80">Produksi IKN — percetakan box. Masuk dengan akun masing-masing.</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
          <form onSubmit={submit} className="grid gap-3">
            <h2 className="text-base font-bold text-slate-900">Masuk</h2>
            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                {error}
              </p>
            )}
            <label className="block">
              <span className={labelCls}>Username</span>
              <input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="mis. okta"
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Kata sandi</span>
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kata sandi kamu"
                className={inputCls}
              />
            </label>
            <button type="submit" disabled={busy} className={`${btnPrimary} mt-1 w-full disabled:opacity-60`}>
              {busy ? "Memeriksa…" : "Masuk"}
            </button>
            <p className="text-xs leading-relaxed text-slate-500">
              Lupa kata sandi? Minta admin sistem meresetnya lewat menu Pengaturan → Pengguna.
              Internal IKN saja — vendor tidak punya akun.
            </p>
          </form>
        </div>

        <div className="mt-6 text-center">
          <p className="text-[11px] font-semibold leading-tight tracking-wide text-blue-200">by</p>
          <div className="mx-auto mt-1 w-[70px] rounded-xl bg-white p-1">
            <img src="/logo-rancang-alur.png" alt="Rancang Alur" className="h-auto w-full" />
          </div>
          <p className="mt-1.5 text-[10px] font-medium leading-tight text-blue-200">Rancang Sistem Sesuai Alurmu</p>
        </div>
      </div>
    </div>
  );
}
