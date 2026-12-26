import Link from "next/link";
import { loadProcesses, loadVendors } from "@/lib/data";
import { Card, CardBody, PageTitle } from "@/components/ui";

export default async function MasterPage() {
  const [vendors, processes] = await Promise.all([loadVendors(), loadProcesses()]);
  const nonaktif = vendors.filter((v) => !v.active).length;

  const cards = [
    {
      href: "/master/vendor",
      title: `Vendor (${vendors.length})`,
      desc: "Daftar semua vendor beserta alamat, PIC, dan jenis pekerjaan berkelompok tahap (Cetak, Finishing Cetak, Pond, Perakitan, Lainnya). Jenis pekerjaan dan tanda ★ unggulan diatur di sini.",
      meta: nonaktif > 0 ? `${nonaktif} vendor nonaktif` : "Semua vendor aktif",
    },
    {
      href: "/master/proses",
      title: `Jenis proses (${processes.length})`,
      desc: "Daftar jenis proses produksi berkelompok: Cetak, Finishing Cetak sebelum Pond, Pond, Perakitan sesudah Pond (pengeleman/pemasangan box), Lainnya — beserta jumlah vendor untuk tiap proses.",
      meta: "Klik satu proses untuk melihat vendornya",
    },
    {
      href: "/master/perlengkapan-cetak",
      title: "Perlengkapan Cetak",
      desc: "Master aset perlengkapan cetak milik IKN: pisau pond, klise, film, plat, dan lainnya — SKU unik, jenis, nama + ukuran/spek, kondisi. Satu data dengan BOM dan Stock › Perlengkapan Cetak.",
      meta: "Posisi terakhir dan riwayat perpindahan dipantau di BOM dan Stock",
    },
  ];

  return (
    <div>
      <PageTitle
        title="Data Master"
        sub="Daftar vendor dan jenis proses. Pilih sub-menu di bawah — masing-masing punya halaman sendiri supaya lebih rapi dan mudah dicari."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {cards.map((c) => (
          <Link key={c.href} href={c.href}>
            <Card className="h-full transition hover:border-blue-800 hover:shadow-md">
              <CardBody className="h-full">
              <h2 className="text-lg font-bold text-blue-800">{c.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{c.desc}</p>
              <p className="mt-3 text-xs font-semibold text-slate-500">{c.meta}</p>
              <p className="mt-3 text-sm font-semibold text-blue-800">Buka →</p>
              </CardBody>
            </Card>
          </Link>
        ))}
      </div>
      <p className="mt-4 text-sm text-slate-500">
        Ejaan proses “Laminasi Efload” dan “Steaching” ditulis persis seperti daftar awal. Kalau ejaannya mau diperbaiki, perbaikannya cukup
        dilakukan sekali di halaman Jenis Proses — semua tampilan mengikuti.
      </p>
    </div>
  );
}
