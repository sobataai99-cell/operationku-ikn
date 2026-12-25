"use client";

import { useMemo, useState } from "react";
import { InputPopup } from "@/components/InputPopup";
import { moveMaterialLocation } from "@/app/actions";

/**
 * Pop-up Pindah Lokasi (Amir 2026-12-25) persis pratinjau: Bahan dicari
 * dari master (daftar hasil baru muncul sesudah mengetik), Dari lokasi
 * dengan qty tersedia, Ke lokasi tidak boleh sama dengan asal, Qty
 * tidak melebihi tersedia. Bahan Masuk sudah langsung memilih tujuan
 * Gudang/Di Vendor; ini hanya memindah stok yang sudah ada.
 */

export type PindahMaterial = {
  sku: string;
  name: string;
  unit: string;
  positions: { vendorId: number | null; label: string; qty: number }[];
};

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200";
const labelCls = "mb-1 block text-[11px] font-bold tracking-wide text-slate-500 uppercase";
const hintCls = "mt-1 text-xs text-slate-500";

export function PindahLokasiPopup({
  materials,
  vendors,
}: {
  materials: PindahMaterial[];
  vendors: { id: number; name: string }[];
}) {
  const [query, setQuery] = useState("");
  const [sku, setSku] = useState("");
  const [openList, setOpenList] = useState(false);
  const [dari, setDari] = useState(""); // "" = Gudang, selain itu vendorId
  const [ke, setKe] = useState("");
  const [qty, setQty] = useState("");

  const material = materials.find((m) => m.sku === sku);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || sku) return [];
    return materials
      .filter((m) => `${m.name} ${m.sku}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [query, materials, sku]);

  const dariQty = material?.positions.find((x) => String(x.vendorId ?? "") === dari)?.qty ?? 0;
  const keQty = material?.positions.find((x) => String(x.vendorId ?? "") === ke)?.qty ?? 0;
  const qtyNum = Number(qty) || 0;
  const fmt = (n: number) => n.toLocaleString("id-ID");
  const namaLokasi = (v: string) =>
    v === "" ? "Gudang" : `Di Vendor ${vendors.find((x) => String(x.id) === v)?.name ?? ""}`;

  function pilihBahan(m: PindahMaterial) {
    setSku(m.sku);
    setQuery(`${m.name} (${m.sku})`);
    setOpenList(false);
    const asal = m.positions.find((x) => x.qty > 0);
    const asalVal = asal ? String(asal.vendorId ?? "") : "";
    setDari(asalVal);
    setKe(asalVal === "" ? String(vendors[0]?.id ?? "") : "");
  }

  function gantiDari(v: string) {
    setDari(v);
    if (ke === v) setKe(v === "" ? String(vendors[0]?.id ?? "") : "");
  }

  return (
    <InputPopup
      buttonLabel="Pindah Lokasi"
      title="Pindah Lokasi"
      sub="Bahan Masuk sudah langsung ke Gudang atau Di Vendor tujuan. Pindah Lokasi hanya memindah stok yang sudah ada dari satu lokasi ke lokasi lain — saldo asal berkurang, saldo tujuan bertambah, tercatat di pergerakan bahan. Total stok tidak berubah."
      submitLabel="Simpan Pindah Lokasi"
      action={moveMaterialLocation}
      variant="ghost"
      gridClassName="sm:grid-cols-2"
    >
      <input type="hidden" name="sku" value={sku} />
      <input type="hidden" name="fromVendorId" value={dari} />
      <input type="hidden" name="toVendorId" value={ke} />
      <div className="sm:col-span-2">
        <label className={labelCls}>Bahan *</label>
        <span className="relative block">
          <input
            value={query}
            required={!sku}
            placeholder="Ketik nama bahan / SKU dari master…"
            autoComplete="off"
            className={inputCls}
            onChange={(e) => { setQuery(e.target.value); setSku(""); setOpenList(true); }}
            onFocus={() => setOpenList(true)}
            onBlur={() => setTimeout(() => setOpenList(false), 150)}
          />
          {openList && query.trim() && !sku && (
            <span className="absolute z-30 mt-1 block max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
              {results.length === 0 ? (
                <span className="block px-3 py-2 text-sm text-slate-400">Tidak ada yang cocok.</span>
              ) : results.map((m) => (
                <button
                  key={m.sku}
                  type="button"
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-blue-50"
                  onMouseDown={(e) => { e.preventDefault(); pilihBahan(m); }}
                >
                  <span className="font-semibold text-slate-900">{m.name}</span>{" "}
                  <span className="text-xs text-slate-400">{m.sku}</span>
                </button>
              ))}
            </span>
          )}
        </span>
        <p className={hintCls}>Daftar hasil baru muncul sesudah mengetik. Bahan harus dari master Bahan terdaftar.</p>
      </div>
      <div>
        <label className={labelCls}>Dari lokasi *</label>
        <select value={dari} onChange={(e) => gantiDari(e.target.value)} className={inputCls} disabled={!material}>
          <option value="">Gudang{material ? ` — tersedia ${fmt(material.positions.find((x) => x.vendorId === null)?.qty ?? 0)} ${material.unit}` : ""}</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              Di Vendor {v.name}
              {material ? ` — tersedia ${fmt(material.positions.find((x) => x.vendorId === v.id)?.qty ?? 0)} ${material.unit}` : ""}
            </option>
          ))}
        </select>
        <p className={hintCls}>
          {material
            ? `Tersedia di ${namaLokasi(dari)}: ${fmt(dariQty)} ${material.unit}.`
            : "Pilih bahan dulu untuk melihat qty tersedia."}
        </p>
      </div>
      <div>
        <label className={labelCls}>Ke lokasi *</label>
        <select value={ke} onChange={(e) => setKe(e.target.value)} className={inputCls}>
          <option value="" disabled={dari === ""}>Gudang</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id} disabled={dari === String(v.id)}>
              Di Vendor {v.name}
            </option>
          ))}
        </select>
        <p className={hintCls}>Tidak boleh sama dengan lokasi asal.</p>
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>Qty dipindah{material ? ` (${material.unit})` : ""} *</label>
        <input
          name="qty"
          type="number"
          min={1}
          step={1}
          required
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          placeholder="Contoh: 500"
          className={inputCls}
        />
        {material && qtyNum > 0 && (
          <p className={`mt-1 text-xs ${qtyNum > dariQty ? "font-semibold text-rose-700" : "text-slate-500"}`}>
            {qtyNum > dariQty
              ? `Melebihi stok tersedia di ${namaLokasi(dari)} (${fmt(dariQty)} ${material.unit}) — kurangi qty-nya.`
              : `${namaLokasi(dari)} tersisa ${fmt(dariQty - qtyNum)} ${material.unit} • ${namaLokasi(ke)} menjadi ${fmt(keQty + qtyNum)} ${material.unit}.`}
          </p>
        )}
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>Catatan</label>
        <textarea name="note" rows={2} placeholder="Contoh: persiapan cetak PO berikutnya" className={inputCls} />
      </div>
    </InputPopup>
  );
}
