import Link from "next/link";
import { loadProcesses, loadVendors } from "@/lib/data";
import { Card, CardBody, PageTitle } from "@/components/ui";

export default async function MasterPage() {
  const [vendors, processes] = await Promise.all([loadVendors(), loadProcesses()]);
  const hubungan = vendors.reduce((s, v) => s + v.processes.length, 0);
  const nonaktif = vendors.filter((v) => !v.active).length;

  const cards = [
    {
      href: "/master/vendor",
      title: `Vendor (${vendors.length})`,
      desc: "Daftar semua vendor, lengkap dengan proses yang bisa dikerjakan dan status aktifnya. Bisa dicari dan difilter per proses.",
      meta: nonaktif > 0 ? `${nonaktif} vendor nonaktif` : "Semua vendor aktif",
    },
    {
      href: "/master/proses",
      title: `Jenis proses (${processes.length})`,
      desc: "Daftar jenis proses produksi, dari Cetak sampai Pengerajin Pisau, beserta jumlah vendor untuk tiap proses.",
      meta: "Klik satu proses untuk melihat vendornya",
    },
    {
      href: "/master/hubungan",
      title: `Hubungan vendor ↔ proses (${hubungan})`,
      desc: "Siapa mengerjakan apa. Atur hubungan baru dan tandai vendor unggulan (bintang 5) untuk tiap proses.",
      meta: "Bisa difilter per vendor dan per proses",
    },
  ];

  return (
    <div>
      <PageTitle
        title="Data Master"
        sub="Daftar vendor, jenis proses, dan hubungannya. Pilih sub-menu di bawah — masing-masing punya halaman sendiri supaya lebih rapi dan mudah dicari."
      />
      <div className="grid gap-4 lg:grid-cols-3">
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
