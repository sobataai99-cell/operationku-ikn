"use client";

import { useState } from "react";
import { Field, inputCls } from "@/components/ui";
import type { PisauView } from "@/lib/pisau-pond";

const PISAU_CONDITIONS = [
  { id: "baik", label: "Baik" },
  { id: "perlu_servis", label: "Perlu servis" },
  { id: "rusak", label: "Rusak" },
] as const;

export const PERLENGKAPAN_JENIS = ["Pisau Pond", "Klise", "Film", "Plat", "Lainnya"] as const;

/** Jenis tersimpan boleh label ("Pisau Pond") atau slug ("pisau_pond"). */
export function jenisLabel(jenis: string): string {
  const norm = (jenis ?? "").trim().toLowerCase().replace(/[_-]+/g, " ");
  return PERLENGKAPAN_JENIS.find((j) => j.toLowerCase() === norm) ?? (jenis?.trim() || "Lainnya");
}

type VendorOption = { id: number; name: string };

/**
 * Isian Input/Ubah perlengkapan yang sama untuk dua halaman.
 * Input baru: SKU tampil otomatis meneruskan nomor jenisnya
 * (PP/KL/FL/PL/PLG) dan ikut berganti saat Jenis diganti, selama
 * belum diubah manual. Kosong pun server meneruskan nomornya.
 */
export function PerlengkapanFields({
  item,
  vendors,
  nextSkus,
}: {
  item?: PisauView;
  vendors: VendorOption[];
  nextSkus?: Record<string, string>;
}) {
  const [jenis, setJenis] = useState(item ? jenisLabel(item.jenis) : "Pisau Pond");
  const [sku, setSku] = useState(item?.sku ?? nextSkus?.["Pisau Pond"] ?? "");
  const [skuManual, setSkuManual] = useState(false);

  return (
    <>
      {item && <input type="hidden" name="id" value={item.id} />}
      {/* customer/size isian lama: kosong — pelanggan & ukuran ditulis
          langsung di nama perlengkapan (pratinjau). */}
      <input type="hidden" name="customer" value={item?.customer ?? ""} />
      <input type="hidden" name="size" value={item?.size ?? ""} />
      {item?.note && <input type="hidden" name="note" value={item.note} />}
      <Field label="SKU (otomatis)">
        <input
          name="sku"
          value={sku}
          onChange={(e) => {
            setSku(e.target.value);
            setSkuManual(true);
          }}
          className={inputCls}
          placeholder="otomatis meneruskan nomor jenisnya"
        />
        <span className="mt-0.5 block text-xs text-slate-400">
          Terisi otomatis meneruskan nomor terakhir jenisnya — boleh diubah manual bila perlu.
        </span>
      </Field>
      <Field label="Jenis *">
        <select
          name="jenis"
          required
          value={jenis}
          onChange={(e) => {
            setJenis(e.target.value);
            if (!item && !skuManual) setSku(nextSkus?.[e.target.value] ?? "");
          }}
          className={inputCls}
        >
          {PERLENGKAPAN_JENIS.map((j) => (
            <option key={j} value={j}>
              {j}
            </option>
          ))}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Nama perlengkapan + ukuran/spek *">
          <input
            name="name"
            required
            defaultValue={item?.name ?? ""}
            className={inputCls}
            placeholder="mis. Pisau Pond Box Kopi 250gr 30x40cm — Contoh pelanggan"
          />
          <span className="mt-0.5 block text-xs text-slate-400">
            Ukuran/spek langsung di nama. Kalau khusus pelanggan tertentu, nama pelanggan ditulis di dalam nama
            perlengkapan — tidak ada isian pelanggan/ukuran terpisah.
          </span>
        </Field>
      </div>
      <Field label="Kondisi *">
        <select name="condition" defaultValue={item?.condition ?? "baik"} className={inputCls}>
          {PISAU_CONDITIONS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Posisi terakhir *">
        <select name="vendorId" defaultValue={item?.vendorId ?? ""} className={inputCls}>
          <option value="">Gudang</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              Di Vendor {v.name}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}
