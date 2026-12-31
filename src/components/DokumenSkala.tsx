"use client";
// Dokumen mempertahankan layout/format awal (lebar desktop) dan hanya
// mengecil secara keseluruhan mengikuti lebar layar — tidak ditata
// ulang/bertumpuk/mengecil sebagian (prinsip Amir 2026-12-31, pola
// DokumenSkala GO INPACK). Saat cetak/PDF skala dilepas: kartu tampil
// lebar penuh halaman.
import { useEffect, useRef, useState, type ReactNode } from "react";

export default function DokumenSkala({ lebar = 744, children }: { lebar?: number; children: ReactNode }) {
  const luar = useRef<HTMLDivElement>(null);
  const dalam = useRef<HTMLDivElement>(null);
  const [skala, setSkala] = useState(1);
  const [tinggi, setTinggi] = useState<number | undefined>(undefined);

  useEffect(() => {
    const ukur = () => {
      const w = luar.current?.clientWidth ?? lebar;
      const s = Math.min(1, w / lebar);
      setSkala(s);
      if (dalam.current) setTinggi(dalam.current.scrollHeight * s);
    };
    ukur();
    const ro = new ResizeObserver(ukur);
    if (luar.current) ro.observe(luar.current);
    if (dalam.current) ro.observe(dalam.current);
    return () => ro.disconnect();
  }, [lebar]);

  return (
    <div ref={luar} className="dokumen-skala-luar" style={{ height: tinggi, overflow: "hidden" }}>
      <div
        ref={dalam}
        className="dokumen-skala-dalam"
        style={{ width: lebar, transform: `scale(${skala})`, transformOrigin: "top left" }}
      >
        {children}
      </div>
      <style>{`
        @media print {
          .dokumen-skala-luar { height: auto !important; overflow: visible !important; }
          .dokumen-skala-dalam { width: 100% !important; transform: none !important; }
        }
      `}</style>
    </div>
  );
}
