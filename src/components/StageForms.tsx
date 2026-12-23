"use client";

import { useState } from "react";
import { inputCls, labelCls } from "@/components/ui";

export type ProcessOption = { id: number; name: string };
export type VendorLink = { processId: number; vendorId: number; vendorName: string; starred: boolean };

/**
 * Isian formulir tambah tahap (di dalam pop-up InputPopup gaya ERP):
 * pilihan vendor otomatis hanya menampilkan vendor yang bisa mengerjakan
 * proses yang dipilih (dari Data Master).
 */
export function AddStageFields({
  poId,
  processes,
  links,
}: {
  poId: string;
  processes: ProcessOption[];
  links: VendorLink[];
}) {
  const [processId, setProcessId] = useState<number>(processes[0]?.id ?? 0);
  const vendors = links.filter((l) => l.processId === processId);
  return (
    <>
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
      {vendors.length === 0 && (
        <p className="text-xs font-semibold text-rose-700 sm:col-span-2">
          Belum ada vendor untuk proses ini — hubungkan dulu di Data Master, baru tahap bisa ditambah.
        </p>
      )}
    </>
  );
}
