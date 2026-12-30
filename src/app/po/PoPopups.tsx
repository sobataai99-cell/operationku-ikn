"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Field, inputCls, labelCls } from "@/components/ui";
import { addPo } from "@/app/actions";
import { uploadGambarKerja } from "@/app/actions-distribusi";
import { GambarKerjaField, validasiGambarKerja } from "./[id]/DetailActions";
import {
  previewPoImport,
  importPos,
  type PoImportPreview,
  type PoImportResult,
} from "@/app/actions-po";

/**
 * Dua jalan masuk PO (Amir 2026-12-23), tombol pojok kanan atas:
 * "+ Input PO" pop-up form manual dan "Upload Data" pop-up templat.
 * Pola pop-up mencontoh ERP: kepala gradien biru, tidak tertutup klik
 * luar, di HP selebar layar, tombol Simpan menempel di bawah, gagal
 * validasi pop-up tetap terbuka, berhasil menutup + refresh di tempat.
 * Backdrop dirender lewat portal ke <body>: tombolnya ada di kepala
 * sticky yang memakai backdrop-blur, dan backdrop-filter membuat
 * `fixed` di dalamnya nempel ke kotak header (pop-up tampil di atas
 * banget, bukan di tengah layar — teguran Amir 2026-12-23).
 */

const btnOrange =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(234,88,12,0.4)] hover:from-[#ea580c] hover:to-[#c2410c] sm:px-3.5 sm:text-sm";
const btnGhost =
  "shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:px-3.5 sm:text-sm";
// Warna tombol kepala halaman PO perintah eksplisit Amir 2026-12-24:
// Upload Data oranye, + Input PO biru (gradien biru kepala pop-up).
const btnBlue =
  "shrink-0 rounded-lg bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-3 py-1.5 text-xs font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(29,78,216,0.4)] hover:from-[#1e40af] hover:to-[#1e3a8a] sm:px-3.5 sm:text-sm";

function Popup({
  title,
  sub,
  onClose,
  children,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return createPortal(
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-xl sm:max-h-[90vh] sm:max-w-3xl sm:rounded-xl sm:border sm:border-slate-300">
        <div className="flex shrink-0 items-start justify-between gap-2 bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-3 text-white">
          <div>
            <h3 className="text-sm font-bold">{title}</h3>
            {sub && <p className="text-xs text-white/85">{sub}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-md px-2 py-0.5 text-sm font-bold text-white/90 hover:bg-white/15"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function PopupFooter({
  onCancel,
  submitLabel,
  busy,
  submitDisabled,
}: {
  onCancel: () => void;
  submitLabel: string;
  busy: boolean;
  submitDisabled?: boolean;
}) {
  return (
    <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white px-3 py-2.5">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        Batal
      </button>
      <button type="submit" disabled={busy || submitDisabled} className={`${btnOrange} disabled:opacity-60`}>
        {busy ? "Menyimpan..." : submitLabel}
      </button>
    </div>
  );
}

const TAHAPAN_CENTANG = [
  { key: "cek-bahan", label: "Cek Bahan" },
  { key: "desain", label: "Desain & SPK" },
  { key: "cetak", label: "Cetak" },
  { key: "pond", label: "Pond" },
  { key: "perakitan", label: "Perakitan" },
  { key: "qc-packing", label: "QC & Packing" },
  { key: "pengiriman", label: "Pengiriman" },
] as const;

export function PoInputButtons({
  hasDb,
  finishingProcesses = [],
  perakitanProcesses = [],
}: {
  hasDb: boolean;
  finishingProcesses?: string[];
  perakitanProcesses?: string[];
}) {
  // Tahapan yang dilalui PO ini (Amir 2026-12-26, persis pratinjau):
  // centangan tahapan + centangan proses finishing cetak dan proses
  // perakitan terpisah sejak PO. Mencentang proses perakitan otomatis
  // mencentang tahapan Perakitan; mengosongkan tahapan Perakitan
  // mengosongkan kepingannya.
  const [tahapan, setTahapan] = useState<string[]>(TAHAPAN_CENTANG.map((t) => t.key));
  const [finishingPilih, setFinishingPilih] = useState<string[]>([]);
  const [perakitanPilih, setPerakitanPilih] = useState<string[]>([]);
  function toggleTahapan(key: string, checked: boolean) {
    setTahapan((prev) => (checked ? [...new Set([...prev, key])] : prev.filter((k) => k !== key)));
    if (key === "perakitan" && !checked) setPerakitanPilih([]);
  }
  function toggleKepingan(
    daftar: string[],
    setPilih: (fn: (prev: string[]) => string[]) => void,
    nama: string,
    checked: boolean,
  ) {
    setPilih((prev) => {
      if (!checked) return prev.filter((x) => x !== nama);
      if (prev.includes(nama) || prev.length >= 5) return prev;
      // Urutan kepingan mengikuti urutan daftar Jenis Proses.
      return daftar.filter((x) => x === nama || prev.includes(x));
    });
  }
  function toggleFinishing(nama: string, checked: boolean) {
    toggleKepingan(finishingProcesses, setFinishingPilih, nama, checked);
  }
  function togglePerakitan(nama: string, checked: boolean) {
    toggleKepingan(perakitanProcesses, setPerakitanPilih, nama, checked);
    if (checked) {
      setTahapan((prev) => (prev.includes("perakitan") ? prev : [...prev, "perakitan"]));
    }
  }
  const router = useRouter();
  const [open, setOpen] = useState<"" | "input" | "upload">("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const submitting = useRef(false);
  // PO sudah tersimpan tapi gambar kerja belum terunggah: simpan lagi
  // hanya mengulang unggah gambarnya, PO tidak dibuat dobel.
  const [poTersimpan, setPoTersimpan] = useState<{ poId: string; poNo: string; kledoNo: string } | null>(null);

  // Upload: file terpilih → pratinjau → impor → laporan, semua di pop-up.
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<PoImportPreview | null>(null);
  const [result, setResult] = useState<PoImportResult | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);

  function closeAll() {
    setOpen("");
    // Centangan tahapan/kepingan tidak boleh terbawa ke PO berikutnya.
    setTahapan(TAHAPAN_CENTANG.map((t) => t.key));
    setFinishingPilih([]);
    setPerakitanPilih([]);
    setErrorMsg("");
    setPoTersimpan(null);
    setFileName("");
    setPreview(null);
    setResult(null);
  }

  async function onSubmitInput(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    const fd = new FormData(e.currentTarget);
    const gambar = fd.get("gambarKerja");
    const fileGambar = gambar instanceof File && gambar.size > 0 ? gambar : null;
    if (fileGambar) {
      const errGambar = validasiGambarKerja(fileGambar);
      if (errGambar) {
        setErrorMsg(errGambar);
        return;
      }
    }
    submitting.current = true;
    setSaving(true);
    setErrorMsg("");
    try {
      let poId = poTersimpan?.poId ?? "";
      const poNo = poTersimpan?.poNo ?? String(fd.get("poNo") ?? "").trim();
      const kledoNo = poTersimpan?.kledoNo ?? String(fd.get("kledoNo") ?? "").trim();
      if (!poTersimpan) {
        fd.delete("gambarKerja");
        const res = await addPo(fd);
        if (!res.ok) {
          setErrorMsg(res.error ?? "Belum tersimpan — periksa isian wajib bertanda * lalu simpan lagi.");
          return;
        }
        // Nomor PO hasil simpan (bila backend mengembalikannya); selain
        // itu nomor PO/SO yang diisi dipakai mengenali PO barunya.
        poId = (res as { poId?: string }).poId ?? poNo;
      }
      if (fileGambar) {
        const up = new FormData();
        up.set("poId", poId);
        up.set("poNo", poNo);
        up.set("kledoNo", kledoNo);
        up.set("file", fileGambar);
        up.set("gambar", fileGambar);
        const resUp = await uploadGambarKerja(up);
        if (resUp && resUp.ok === false) {
          setPoTersimpan({ poId, poNo, kledoNo });
          setErrorMsg(
            `PO sudah tersimpan, tapi gambar kerja belum terunggah: ${resUp.error ?? "coba lagi"}. Tekan "Unggah gambar lagi", atau lengkapi nanti di detail PO / antrean Desain & SPK.`,
          );
          router.refresh();
          return;
        }
      }
      closeAll();
      router.refresh();
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  async function onPickFile() {
    const file = fileRef.current?.files?.[0];
    setResult(null);
    setPreview(null);
    if (!file) {
      setFileName("");
      return;
    }
    setFileName(file.name);
    setUploadBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      setPreview(await previewPoImport(fd));
    } finally {
      setUploadBusy(false);
    }
  }

  async function onImport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file || submitting.current) return;
    submitting.current = true;
    setUploadBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await importPos(fd);
      setResult(res);
      if (res.ok && res.masuk > 0) router.refresh();
    } finally {
      submitting.current = false;
      setUploadBusy(false);
    }
  }

  return (
    <>
      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={() => setOpen("upload")} className={btnOrange}>
          Upload Data
        </button>
        <button type="button" onClick={() => setOpen("input")} className={btnBlue}>
          + Input PO
        </button>
      </div>

      {open === "input" && (
        <Popup title="Input PO Manual" sub="Satu PO, diisi tangan. Untuk banyak PO pakai Upload Data." onClose={closeAll}>
          <form onSubmit={onSubmitInput} className="flex min-h-0 flex-1 flex-col">
            <div className="grid min-h-0 flex-1 content-start gap-2.5 overflow-y-auto p-3 sm:grid-cols-2">
              {!hasDb && (
                <p className="text-xs font-semibold text-rose-700 sm:col-span-2">
                  Database belum terhubung, jadi penambahan belum bisa tersimpan.
                </p>
              )}
              <Field label="No. SO (Kledo)">
                <input name="kledoNo" className={inputCls} placeholder="mis. SO-2026-130" />
              </Field>
              <Field label="Nomor PO">
                <input name="poNo" className={inputCls} placeholder="Nomor PO dari pelanggan (kosong = otomatis)" />
              </Field>
              <Field label="Pelanggan *">
                <input name="customer" required className={inputCls} placeholder="Nama pelanggan" />
              </Field>
              <Field label="Produk *">
                <input name="product" required className={inputCls} placeholder="mis. Box Kopi 250gr" />
              </Field>
              <Field label="Jumlah *">
                <input name="qty" type="number" min="1" required className={inputCls} placeholder="1000" />
              </Field>
              <Field label="Satuan">
                <input name="unit" defaultValue="box" className={inputCls} />
              </Field>
              <Field label="Tanggal PO">
                <input name="poDate" type="date" className={inputCls} />
              </Field>
              <Field label="Tanggal harus selesai">
                <input name="dueDate" type="date" className={inputCls} />
              </Field>
              <div className="rounded-xl border border-dashed border-blue-300 bg-blue-50/60 p-3 sm:col-span-2">
                <h4 className="text-sm font-bold text-slate-900">Gambar Kerja</h4>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  JPG/PNG/PDF, maks 10 MB. Diunggah sekali di awal, nempel ke PO ini, otomatis tampil di lembar
                  Cetak SPK semua tahap vendor. Boleh dikosongkan dulu dan dilengkapi di antrean Desain &amp; SPK
                  sebelum SPK terbit.
                </p>
                <div className="mt-2">
                  <GambarKerjaField name="gambarKerja" />
                </div>
              </div>
              <Field label="Catatan">
                <input name="notes" className={inputCls} />
              </Field>
              <div className="rounded-xl border border-dashed border-blue-300 bg-blue-50/60 p-3 sm:col-span-2">
                <h4 className="text-sm font-bold text-slate-900">Tahapan yang dilalui PO ini</h4>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Centang tahapan yang dilalui. Tahapan yang tidak dicentang tidak dilalui PO ini — tidak tampil di
                  rangkaian papan pantau dan tidak masuk antrean tahapannya. PO dan Selesai selalu ada.
                </p>
                <input type="hidden" name="tahapanDitandai" value="1" />
                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {TAHAPAN_CENTANG.map((t) => (
                    <label key={t.key} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        name="selectedStages"
                        value={t.key}
                        checked={tahapan.includes(t.key)}
                        onChange={(e) => toggleTahapan(t.key, e.target.checked)}
                        className="h-4 w-4 shrink-0 accent-blue-800"
                      />
                      {t.label}
                    </label>
                  ))}
                </div>
                <p className="mt-2.5 text-xs font-bold text-slate-800">
                  Proses finishing cetak{" "}
                  <span className="font-semibold text-slate-500">(sebelum Pond — laminating, hotprint, spot UV, dll)</span>
                </p>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {finishingProcesses.map((nama) => (
                      <label key={nama} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          name="finishingProcesses"
                          value={nama}
                          checked={finishingPilih.includes(nama)}
                          disabled={!finishingPilih.includes(nama) && finishingPilih.length >= 5}
                          onChange={(e) => toggleFinishing(nama, e.target.checked)}
                          className="h-4 w-4 shrink-0 accent-blue-800"
                        />
                        {nama}
                      </label>
                    ))}
                </div>
                <p className="mt-2.5 text-xs font-bold text-slate-800">
                  Proses perakitan{" "}
                  <span className="font-semibold text-slate-500">(sesudah Pond — pengeleman/pemasangan box, bukan finishing cetak)</span>
                </p>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {perakitanProcesses.map((nama) => (
                      <label key={nama} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          name="perakitanProcesses"
                          value={nama}
                          checked={perakitanPilih.includes(nama)}
                          disabled={!perakitanPilih.includes(nama) && perakitanPilih.length >= 5}
                          onChange={(e) => togglePerakitan(nama, e.target.checked)}
                          className="h-4 w-4 shrink-0 accent-blue-800"
                        />
                        {nama}
                      </label>
                    ))}
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  Kepingan finishing dan perakitan terbentuk sejak PO sesuai proses terpilih; mencentang proses
                  perakitan otomatis mencentang tahapan Perakitan, mengosongkan tahapan Perakitan mengosongkan
                  kepingannya. Vendor tiap kepingan ditentukan Koordinator Vendor belakangan.
                </p>
              </div>
              <p className="text-xs text-slate-500 sm:col-span-2">
                BOM belum perlu diisi di sini — Purchasing mengisinya di menu BOM dan Stock. PO yang belum ada BOM tampil bertanda
                “BOM belum diisi”.
              </p>
              {errorMsg && <p className="text-xs font-semibold text-rose-700 sm:col-span-2">{errorMsg}</p>}
            </div>
            <PopupFooter onCancel={closeAll} submitLabel={poTersimpan ? "Unggah gambar lagi" : "Simpan PO"} busy={saving} submitDisabled={!hasDb} />
          </form>
        </Popup>
      )}

      {open === "upload" && (
        <Popup
          title="Upload Data PO"
          sub="Unduh templat → lengkapi → unggah ulang → PO otomatis masuk."
          onClose={closeAll}
        >
          <form onSubmit={onImport} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                <p className="text-sm font-bold text-slate-900">1. Unduh templat resmi</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Kolom bertanda * wajib diisi (Nomor PO, Pelanggan, Produk, Jumlah), sisanya boleh kosong — termasuk kolom BOM.
                  Kolom Finishing (proses cetak sebelum Pond) dan Perakitan (pengeleman/pemasangan box sesudah Pond)
                  masing-masing droplist tidak wajib: kosong = tahapan lengkap, &quot;Tidak ada&quot;, atau prosesnya
                  dipisah titik koma (1–5 proses).
                  Di dalam templat ada baris contoh dan keterangan cara isi. Templat Excel untuk diisi
                  manual; CSV untuk file hasil ekspor sistem lain.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <a href="/po/templat?format=xlsx" className={btnOrange}>
                    ⬇ Unduh Templat Excel
                  </a>
                  <a href="/po/templat?format=csv" className={btnGhost}>
                    ⬇ Templat CSV
                  </a>
                </div>
              </div>

              <div>
                <p className="text-sm font-bold text-slate-900">2. Lengkapi, lalu unggah ulang di sini</p>
                <label className={`${labelCls} mt-2`} htmlFor="po-upload-file">
                  File templat yang sudah dilengkapi (.xlsx atau .csv)
                </label>
                <input
                  id="po-upload-file"
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={onPickFile}
                  className={`${inputCls} file:mr-2 file:rounded-md file:border-0 file:bg-blue-800 file:px-2 file:py-1 file:text-xs file:font-bold file:text-white`}
                />
                {fileName && <p className="mt-1 text-xs text-slate-500">File: {fileName}</p>}
              </div>

              {uploadBusy && !preview && !result && (
                <p className="text-xs font-semibold text-slate-600">Membaca file…</p>
              )}

              {preview && !result && (
                <div className="rounded-xl border border-slate-300">
                  <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                    {preview.ok ? (
                      <>
                        Terbaca {preview.total} PO: {preview.siap} siap masuk, {preview.sudahAda} sudah ada
                        (dilewati), {preview.bermasalah} bermasalah
                        {preview.contohDilewati > 0 &&
                          `, ${preview.contohDilewati} baris contoh dilewati`}
                        .
                      </>
                    ) : (
                      <span className="text-rose-700">{preview.error}</span>
                    )}
                  </div>
                  {preview.rows.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[15px] font-bold text-black">
                            <th className="px-3 py-1.5 text-[15px] font-bold text-black">Baris</th>
                            <th className="px-3 py-1.5 text-[15px] font-bold text-black">Nomor PO</th>
                            <th className="px-3 py-1.5 text-[15px] font-bold text-black">Pelanggan</th>
                            <th className="px-3 py-1.5 text-[15px] font-bold text-black">Produk</th>
                            <th className="px-3 py-1.5 text-[15px] font-bold text-black">Jumlah</th>
                            <th className="px-3 py-1.5 text-[15px] font-bold text-black">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.rows.map((r) => (
                            <tr
                              key={r.line}
                              className={`border-b border-slate-100 ${r.state === "bermasalah" ? "bg-rose-50" : r.state === "sudah-ada" ? "bg-amber-50" : ""}`}
                            >
                              <td className="px-3 py-1.5">{r.line}</td>
                              <td className="px-3 py-1.5 font-semibold">{r.id || "—"}</td>
                              <td className="px-3 py-1.5">{r.customer || "—"}</td>
                              <td className="px-3 py-1.5">{r.product || "—"}</td>
                              <td className="px-3 py-1.5">{r.qty ? r.qty.toLocaleString("id-ID") : "—"}</td>
                              <td className="px-3 py-1.5">
                                {r.state === "siap" ? (
                                  <span className="font-semibold text-emerald-700">Siap masuk</span>
                                ) : (
                                  <span className={r.state === "bermasalah" ? "font-semibold text-rose-700" : "font-semibold text-amber-700"}>
                                    {r.problem}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {preview.total > preview.rows.length && (
                        <p className="px-3 py-1.5 text-xs text-slate-500">
                          …dan {preview.total - preview.rows.length} PO berikutnya.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {result && (
                <div className={`rounded-xl border p-3 text-sm ${result.ok ? "border-emerald-300 bg-emerald-50" : "border-rose-300 bg-rose-50"}`}>
                  {result.ok ? (
                    <>
                      <p className="font-bold text-slate-900">
                        Selesai: {result.masuk} PO masuk, {result.dilewati} dilewati (nomor PO sudah ada),{" "}
                        {result.gagal} gagal
                        {result.contohDilewati > 0 &&
                          `, ${result.contohDilewati} baris contoh dilewati`}
                        .
                      </p>
                      {result.gagalDetail.length > 0 && (
                        <ul className="mt-1 list-disc pl-5 text-xs text-rose-700">
                          {result.gagalDetail.map((d) => (
                            <li key={d}>{d}</li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-1 text-xs text-slate-600">
                        PO yang masuk berstatus Berjalan dan langsung tampil di daftar.
                      </p>
                    </>
                  ) : (
                    <p className="font-bold text-rose-700">{result.error}</p>
                  )}
                </div>
              )}
            </div>
            <PopupFooter
              onCancel={closeAll}
              submitLabel="Impor sekarang"
              busy={uploadBusy}
              submitDisabled={!preview?.ok || preview.siap === 0 || !!result}
            />
          </form>
        </Popup>
      )}
    </>
  );
}
