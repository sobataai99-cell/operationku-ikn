import { Field, inputCls } from "@/components/ui";
import { PISAU_CONDITIONS, type PisauView, type PondVendorOption } from "@/lib/pisau-pond";

/**
 * Isian master pisau pond yang sama untuk dua halaman (satu data):
 * Data Master › Pisau Pond (tanpa posisi) dan BOM dan Stock › Pisau
 * Pond (dengan posisi terakhir). SKU unik wajib.
 */
export function PisauFields({
  pisau,
  pondVendors,
  withPosition = false,
}: {
  pisau?: PisauView;
  pondVendors?: PondVendorOption[];
  withPosition?: boolean;
}) {
  return (
    <>
      {pisau && <input type="hidden" name="id" value={pisau.id} />}
      <Field label="SKU pisau *">
        <input name="sku" required defaultValue={pisau?.sku ?? ""} className={inputCls} placeholder="mis. PP-001" />
      </Field>
      <Field label="Nama pisau / produk *">
        <input name="name" required defaultValue={pisau?.name ?? ""} className={inputCls} placeholder="mis. Pisau Box Kopi 250gr" />
      </Field>
      <Field label="Pelanggan">
        <input name="customer" defaultValue={pisau?.customer ?? ""} className={inputCls} placeholder="mis. PT Kopi Nusantara" />
      </Field>
      <Field label="Ukuran">
        <input name="size" defaultValue={pisau?.size ?? ""} className={inputCls} placeholder="mis. 30 x 40 cm" />
      </Field>
      <Field label="Kondisi">
        <select name="condition" defaultValue={pisau?.condition ?? "baik"} className={inputCls}>
          {PISAU_CONDITIONS.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </Field>
      {withPosition && (
        <Field label="Posisi terakhir">
          <select name="vendorId" defaultValue={pisau?.vendorId ?? ""} className={inputCls}>
            <option value="">Gudang</option>
            {(pondVendors ?? []).map((v) => (
              <option key={v.id} value={v.id}>Di Vendor {v.name}</option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Catatan">
        <input name="note" defaultValue={pisau?.note ?? ""} className={inputCls} />
      </Field>
    </>
  );
}
