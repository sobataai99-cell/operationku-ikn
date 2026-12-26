import { getSessionUser } from "@/lib/auth";
import {
  ArsipError,
  arsipkanGambar,
  hapusGambarPermanen,
  loadArsipStatus,
  setMasaSimpanHari,
} from "@/lib/arsip-gambar";

/**
 * Arsip gambar kerja — hanya Admin / Konsultan Sistem (dicek di
 * src/lib/arsip-gambar.ts).
 *
 * GET  → status: masa simpan, Drive terhubung?, ukuran Neon,
 *        daftar kandidat arsip.
 * POST → JSON/FormData { aksi, ... }:
 *        - "arsipkan"    { ids?: number[] }  (kosong = semua kandidat)
 *        - "hapus"       { id, alasan }      (alasan wajib)
 *        - "masa-simpan" { hari: 30|90|180 }
 */

function gagal(err: unknown) {
  const status = err instanceof ArsipError ? err.status : 500;
  const message = err instanceof Error ? err.message : "Arsip gambar gagal.";
  return Response.json({ ok: false, error: message }, { status });
}

export async function GET() {
  try {
    const user = await getSessionUser();
    const status = await loadArsipStatus(user);
    return Response.json({ ok: true, ...status });
  } catch (err) {
    return gagal(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    const contentType = request.headers.get("content-type") ?? "";
    let body: Record<string, unknown> = {};
    if (contentType.includes("application/json")) {
      body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    } else {
      const fd = await request.formData().catch(() => null);
      if (fd) for (const [k, v] of fd.entries()) body[k] = typeof v === "string" ? v : "";
    }
    const aksi = String(body.aksi ?? body.action ?? "").trim();

    if (aksi === "arsipkan") {
      const raw = body.ids;
      const ids = Array.isArray(raw)
        ? raw.map(Number)
        : typeof raw === "string" && raw.trim()
          ? raw.split(",").map((s) => Number(s.trim()))
          : undefined;
      const hasil = await arsipkanGambar(user, ids);
      return Response.json({ ok: true, ...hasil });
    }
    if (aksi === "hapus") {
      const hasil = await hapusGambarPermanen(
        user,
        Number(body.id),
        String(body.alasan ?? ""),
      );
      return Response.json({ ok: true, ...hasil });
    }
    if (aksi === "masa-simpan" || aksi === "masaSimpan") {
      const hasil = await setMasaSimpanHari(user, Number(body.hari ?? body.masaHari));
      return Response.json({ ok: true, ...hasil });
    }
    return Response.json(
      { ok: false, error: "Aksi tidak dikenal — pakai arsipkan, hapus, atau masa-simpan." },
      { status: 400 },
    );
  } catch (err) {
    return gagal(err);
  }
}
