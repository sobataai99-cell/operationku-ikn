"use client";

import { useMemo, useState } from "react";
import { InputPopup } from "@/components/InputPopup";
import { assignPondVendorPisau } from "@/app/actions-pisau";

/**
 * Pop-up gabungan penentuan vendor Pond + pisau pond (Amir 2026-12-25):
 * Koordinator Vendor menentukan vendor pond sekaligus pisau yang
 * dipakai dalam satu langkah di Antrean Pond. Daftar pisau hanya yang
 * produk/pelanggannya cocok dengan PO ini (bila ada yang cocok), urut
 * posisi sudah di vendor terpilih paling atas; pisau yang belum di sana
 * berketerangan perlu dikirim dari Gudang/Di Vendor X. Boleh kosong —
 * tanpa pisau pun alur pond tetap jalan.
 */

export type PondPisauOption = {
  id: number;
  sku: string;
  name: string;
  customer: string;
  vendorId: number | null;
  positionLabel: string;
  condition: string;
  currentPoLabel: string;
};

const CONDITION_LABEL: Record<string, string> = { baik: "Baik", perlu_servis: "Perlu servis", rusak: "Rusak" };
const pisauConditionLabel = (c: string) => CONDITION_LABEL[c] ?? c;

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200";
const labelCls = "mb-1 block text-[11px] font-bold tracking-wide text-slate-500 uppercase";

export function PondVendorPopup({
  poId,
  poLabel,
  product,
  customer,
  stageId,
  currentVendorId,
  currentPisauId,
  vendors,
  pisauOptions,
}: {
  poId: string;
  poLabel: string;
  product: string;
  customer: string;
  stageId: number | null;
  currentVendorId: number | null;
  currentPisauId: number | null;
  vendors: { id: number; name: string }[];
  pisauOptions: PondPisauOption[];
}) {
  const [vendorId, setVendorId] = useState(currentVendorId ? String(currentVendorId) : "");
  const [pisauId, setPisauId] = useState(currentPisauId ? String(currentPisauId) : "");

  const cocok = useMemo(() => {
    const prod = product.trim().toLowerCase();
    const cust = customer.trim().toLowerCase();
    const match = pisauOptions.filter(
      (x) =>
        (prod && x.name.toLowerCase().includes(prod)) ||
        (cust && x.customer.trim().toLowerCase() === cust),
    );
    return match.length > 0 ? match : pisauOptions;
  }, [pisauOptions, product, customer]);

  const terurut = useMemo(() => {
    const v = Number(vendorId) || null;
    return [...cocok].sort((a, b) => {
      const aDi = v !== null && a.vendorId === v ? 0 : 1;
      const bDi = v !== null && b.vendorId === v ? 0 : 1;
      if (aDi !== bDi) return aDi - bDi;
      return a.sku.localeCompare(b.sku, "id");
    });
  }, [cocok, vendorId]);

  const pisauTerpilih = pisauOptions.find((x) => String(x.id) === pisauId);
  const vendorNama = vendors.find((v) => String(v.id) === vendorId)?.name ?? "";
  const perluKirim =
    pisauTerpilih && vendorId && pisauTerpilih.vendorId !== Number(vendorId);

  return (
    <InputPopup
      buttonLabel={stageId ? "Vendor + pisau pond" : "Tentukan vendor pond"}
      title={`Vendor Pond + Pisau — ${poLabel}`}
      sub="Tentukan vendor pond sekaligus pisau pond yang dipakai. Simpan: vendor tercatat, posisi pisau berubah otomatis ke vendor itu, riwayatnya terhubung PO ini. Pisau boleh kosong."
      submitLabel="Simpan vendor + pisau"
      action={assignPondVendorPisau}
      variant={stageId ? "small" : "orange"}
      gridClassName="sm:grid-cols-1"
    >
      <input type="hidden" name="poId" value={poId} />
      <input type="hidden" name="stageId" value={stageId ?? ""} />
      <div>
        <label className={labelCls}>Vendor Pond *</label>
        <select
          name="vendorId"
          required
          value={vendorId}
          onChange={(e) => setVendorId(e.target.value)}
          className={inputCls}
        >
          <option value="" disabled>Pilih vendor pond…</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>{v.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls}>Pisau Pond (SKU)</label>
        <select
          name="pisauId"
          value={pisauId}
          onChange={(e) => setPisauId(e.target.value)}
          className={inputCls}
        >
          <option value="">— tanpa pisau tercatat —</option>
          {terurut.map((x) => (
            <option key={x.id} value={x.id}>
              {x.sku} — {x.name} • {x.positionLabel} • {pisauConditionLabel(x.condition)}
              {x.currentPoLabel ? ` • sedang dipakai ${x.currentPoLabel}` : ""}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-slate-500">
          {pisauOptions.length === 0
            ? "Belum ada pisau terdaftar — daftarkan dulu di Data Master › Pisau Pond. Tanpa pisau pun vendor tetap bisa ditentukan."
            : "Pisau untuk produk/pelanggan PO ini, yang posisinya sudah di vendor terpilih tampil paling atas."}
        </p>
        {pisauTerpilih && vendorId && (
          <p className={`mt-1 text-xs ${perluKirim ? "font-semibold text-orange-700" : "font-semibold text-emerald-700"}`}>
            {perluKirim
              ? `Pisau ${pisauTerpilih.sku} perlu dikirim dari ${pisauTerpilih.positionLabel} ke Di Vendor ${vendorNama}.`
              : `Pisau ${pisauTerpilih.sku} sudah di Di Vendor ${vendorNama}.`}
          </p>
        )}
        {pisauTerpilih?.condition === "rusak" && (
          <p className="mt-1 text-xs font-semibold text-rose-700">
            Pisau {pisauTerpilih.sku} kondisinya rusak — server akan menolak, pilih pisau lain.
          </p>
        )}
      </div>
    </InputPopup>
  );
}
