"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, inputCls } from "@/components/ui";
import { InputPopup } from "@/components/InputPopup";
import { MasterSearch } from "@/components/MasterSearch";
import { accBom, orderMaterial, saveBom } from "@/app/actions-bom";
import type { BomItemView, MaterialOption } from "@/lib/data";

/**
 * Tombol aksi antrean konfirmasi BOM dan Stock (Amir 2026-12-24):
 * Input/Ubah BOM pop-up gaya ERP, ACC naik ke Desain, Purchasing
 * pesan bahan. Hak tampil diatur halaman; server memeriksa ulang.
 */

const btnOrange =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)] hover:from-[#ea580c] hover:to-[#c2410c]";

export function BomButton({
  poId,
  soLabel,
  existing,
  materials,
  label,
  variant = "orange",
}: {
  poId: string;
  soLabel: string;
  existing: BomItemView[];
  materials: MaterialOption[];
  label: string;
  variant?: "orange" | "small";
}) {
  const [lineCount, setLineCount] = useState(Math.max(existing.length, 1));

  return (
    <InputPopup
      buttonLabel={label}
      title={`${existing.length > 0 ? "Ubah BOM" : "Input BOM"} — ${soLabel}`}
      sub="Kebutuhan bahan kertas terdaftar yang dibeli sendiri. Bahan finishing terima jadi dari vendor, tidak diisi di sini."
      submitLabel="Simpan BOM"
      variant={variant}
      gridClassName="sm:grid-cols-1"
      action={async (fd) => {
        fd.set("poId", poId);
        return saveBom(fd);
      }}
    >
      {Array.from({ length: lineCount }, (_, i) => {
        const ex = existing[i];
        return (
          <div
            key={i}
            className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_140px_110px]"
          >
            <Field label={`Bahan ${i + 1}`}>
              <MasterSearch
                name="materialId"
                defaultId={ex ? String(ex.materialId) : ""}
                options={materials.map((m) => ({ id: String(m.id), label: m.name, hint: m.sku }))}
                placeholder="Ketik nama bahan…"
              />
            </Field>
            <Field label="Jumlah kebutuhan">
              <input
                name="qty"
                type="number"
                min={1}
                defaultValue={ex ? ex.qty : ""}
                className={inputCls}
                placeholder="mis. 1100"
              />
            </Field>
            <Field label="Satuan">
              <input name="unit" defaultValue={ex ? ex.unit : "lembar"} className={inputCls} />
            </Field>
          </div>
        );
      })}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setLineCount((n) => n + 1)}
          className="rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
        >
          + Tambah bahan
        </button>
        {lineCount > 1 && (
          <button
            type="button"
            onClick={() => setLineCount((n) => Math.max(1, n - 1))}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Kurangi baris
          </button>
        )}
      </div>
    </InputPopup>
  );
}

export function AccBomButton({ poId }: { poId: string }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <span className="inline-block">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg("");
          const fd = new FormData();
          fd.set("poId", poId);
          const r = await accBom(fd);
          setBusy(false);
          if (!r.ok) setMsg(r.error ?? "ACC gagal.");
          else router.refresh();
        }}
        className="shrink-0 rounded-lg bg-gradient-to-b from-emerald-600 to-emerald-700 px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-60"
      >
        {busy ? "Meng-ACC…" : "ACC — naik ke Desain"}
      </button>
      {msg && <span className="mt-1 block max-w-[260px] text-xs font-semibold text-rose-700">{msg}</span>}
    </span>
  );
}

export function PurchasingButton({ poId }: { poId: string }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <span className="inline-block">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg("");
          const fd = new FormData();
          fd.set("poId", poId);
          const r = await orderMaterial(fd);
          setBusy(false);
          if (!r.ok) setMsg(r.error ?? "Pesan bahan gagal.");
          else router.refresh();
        }}
        className={`${btnOrange} disabled:opacity-60`}
      >
        {busy ? "Memesan…" : "Purchasing — pesan bahan"}
      </button>
      {msg && <span className="mt-1 block max-w-[260px] text-xs font-semibold text-rose-700">{msg}</span>}
    </span>
  );
}
