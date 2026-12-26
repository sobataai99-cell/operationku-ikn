import { PerlengkapanCetakPage, type PerlengkapanSearch } from "@/app/bahan/perlengkapan-cetak/PerlengkapanCetak";

/** Data Master › Perlengkapan Cetak — satu data dengan BOM dan Stock. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<PerlengkapanSearch>;
}) {
  return <PerlengkapanCetakPage variant="master" params={await searchParams} />;
}
