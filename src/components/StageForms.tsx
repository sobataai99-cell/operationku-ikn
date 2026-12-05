"use client";

import { useState } from "react";
import { addStage } from "@/app/actions";
import { btnPrimary, inputCls, labelCls } from "@/components/ui";

export type ProcessOption = { id: number; name: string };
export type VendorLink = { processId: number; vendorId: number; vendorName: string; starred: boolean };

/**
 * Formulir tambah tahap: pilihan vendor otomatis hanya menampilkan vendor
 * yang bisa mengerjakan proses yang dipilih (dari Data Master).
 */
export function AddStageForm({
  poId,
  processes,
  links,
  disabled,
}: {
  poId: string;
  processes: ProcessOption[];
  links: VendorLink[];
  disabled: boolean;
}) {
  const [processId, setProcessId] = useState<number>(processes[0]?.id ?? 0);
  const vendors = links.filter((l) => l.processId === processId);
  return (
    <form action={async (fd) => { await addStage(fd); }} className="mt-3 grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="poId" value={poId} />
      <div>
        <label className={labelCls} htmlFor="processId">Proses</label>
        <select
          id="processId"
          name="processId"
          value={processId}
          onChange={(e) => setProcessId(Number(e.target.value))}
          className={inputCls}
        >
          {processes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor="vendorId">Vendor (yang bisa proses ini)</label>
        <select id="vendorId" name="vendorId" className={inputCls}>
          {vendors.length === 0 && <option value="">— tidak ada vendor untuk proses ini —</option>}
          {vendors.map((v) => (
            <option key={v.vendorId} value={v.vendorId}>
              {v.vendorName}
              {v.starred ? " ★" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-end">
        <button type="submit" className={btnPrimary} disabled={disabled || vendors.length === 0}>
          Tambah tahap
        </button>
      </div>
    </form>
  );
}
