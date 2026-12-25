import { buildBahanTemplateCsv, buildBahanTemplateXlsx } from "@/lib/bahan-import";
import { can, moduleLevel } from "@/lib/rbac";
import { loadVendors } from "@/lib/data";

/** Unduh templat resmi Stok Bahan: /bahan/daftar/templat?format=xlsx|csv. */
export async function GET(request: Request) {
  if (!can(await moduleLevel("Bahan"), "kelola")) {
    return new Response("Hak aksesmu tidak bisa mengunduh templat stok bahan.", { status: 403 });
  }
  const format = new URL(request.url).searchParams.get("format");
  if (format === "csv") {
    return new Response(buildBahanTemplateCsv(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="templat-stok-bahan-operationku.csv"',
      },
    });
  }
  const vendors = await loadVendors();
  const vendorNames = vendors.filter((v) => v.active).map((v) => v.name).sort();
  return new Response(new Uint8Array(buildBahanTemplateXlsx(vendorNames)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="templat-stok-bahan-operationku.xlsx"',
    },
  });
}
