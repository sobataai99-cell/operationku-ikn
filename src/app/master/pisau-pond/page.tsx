import { redirect } from "next/navigation";

/** Pisau Pond berganti nama Perlengkapan Cetak — tautan lama diarahkan. */
export default function Page() {
  redirect("/master/perlengkapan-cetak");
}
