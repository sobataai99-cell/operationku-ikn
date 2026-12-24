import { buildInvoiceTemplateCsv, buildInvoiceTemplateXlsx } from "@/lib/invoice-import";
import { can, moduleLevel } from "@/lib/rbac";

/** Unduh templat resmi Invoice Vendor: /invoice/templat?format=xlsx|csv. */
export async function GET(request: Request) {
  if (!can(await moduleLevel("Invoice"), "kelola")) {
    return new Response("Hak aksesmu tidak bisa mengunduh templat invoice vendor.", { status: 403 });
  }
  const format = new URL(request.url).searchParams.get("format");
  if (format === "csv") {
    return new Response(buildInvoiceTemplateCsv(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="templat-invoice-vendor-operationku.csv"',
      },
    });
  }
  return new Response(new Uint8Array(buildInvoiceTemplateXlsx()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="templat-invoice-vendor-operationku.xlsx"',
    },
  });
}
