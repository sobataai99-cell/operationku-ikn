import { buildTemplateCsv, buildTemplateXlsx } from "@/lib/po-import";
import { can, moduleLevel } from "@/lib/rbac";

/** Unduh templat resmi impor PO: /po/templat?format=xlsx (bawaan) atau ?format=csv. */
export async function GET(request: Request) {
  if (!can(await moduleLevel("Pesanan (PO)"), "kelola")) {
    return new Response("Hak aksesmu tidak bisa mengunduh templat PO.", { status: 403 });
  }
  const format = new URL(request.url).searchParams.get("format");
  if (format === "csv") {
    return new Response(buildTemplateCsv(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="templat-po-operationku.csv"',
      },
    });
  }
  return new Response(new Uint8Array(buildTemplateXlsx()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="templat-po-operationku.xlsx"',
    },
  });
}
