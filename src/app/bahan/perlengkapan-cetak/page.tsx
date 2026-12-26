import { PerlengkapanCetakPage, type PerlengkapanSearch } from "./PerlengkapanCetak";

/** BOM dan Stock › Perlengkapan Cetak (menggantikan Pisau Pond). */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<PerlengkapanSearch>;
}) {
  return <PerlengkapanCetakPage variant="stok" params={await searchParams} />;
}
