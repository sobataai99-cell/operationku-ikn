import { redirect } from "next/navigation";

/** /vendor → Vendor Aktif (sub-menu sidebar, Amir 2026-12-24). */
export default function VendorIndexPage() {
  redirect("/vendor/aktif");
}
