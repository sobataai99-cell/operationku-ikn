import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getSessionUser } from "@/lib/auth";

/**
 * Gambar kerja PO: GET /po/<id>/gambar?v=<version> (tanpa v = versi
 * aktif/terbaru). File base64 di Neon dikembalikan sebagai file asli
 * untuk pratinjau detail + Cetak SPK. Wajib login — gambar kerja
 * pelanggan tidak publik.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return new Response("Belum login.", { status: 401 });
  if (!db) return new Response("Database belum terhubung.", { status: 503 });
  const { id } = await params;
  const poId = decodeURIComponent(id);
  const vParam = new URL(request.url).searchParams.get("v");
  const version = vParam ? Number(vParam) : null;
  if (vParam && (!Number.isInteger(version) || (version as number) <= 0)) {
    return new Response("Versi gambar tidak terbaca.", { status: 400 });
  }
  const rows = version
    ? await db
        .select()
        .from(schema.gambarKerja)
        .where(and(eq(schema.gambarKerja.poId, poId), eq(schema.gambarKerja.version, version)))
        .limit(1)
    : await db
        .select()
        .from(schema.gambarKerja)
        .where(eq(schema.gambarKerja.poId, poId))
        .orderBy(desc(schema.gambarKerja.version))
        .limit(1);
  const gambar = rows[0];
  if (!gambar) return new Response("Gambar kerja tidak ditemukan.", { status: 404 });
  if (gambar.hapusPada) {
    return new Response(
      `Gambar kerja ini sudah dihapus permanen${gambar.hapusOleh ? ` oleh ${gambar.hapusOleh}` : ""}${gambar.hapusAlasan ? ` — alasan: ${gambar.hapusAlasan}` : ""}.`,
      { status: 410 },
    );
  }
  if (!gambar.dataBase64 && gambar.arsipUrl) {
    // Sudah diarsipkan ke Drive: arahkan ke tautan arsipnya.
    return Response.redirect(gambar.arsipUrl, 302);
  }
  const body = Buffer.from(gambar.dataBase64, "base64");
  const filename = (gambar.filename || `gambar-kerja-v${gambar.version}`).replace(/["\r\n]/g, "");
  return new Response(body, {
    headers: {
      "Content-Type": gambar.mime || "application/octet-stream",
      "Content-Length": String(body.length),
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
