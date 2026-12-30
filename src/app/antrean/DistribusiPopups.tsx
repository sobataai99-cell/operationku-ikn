"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Field, inputCls } from "@/components/ui";
import {
  catatanStage,
  selesaiStage,
  statusStageVendor,
  sudahSampaiPerlengkapan,
  tambahFinishing,
  tambahPerakitan,
  tentukanVendor,
  uploadGambarKerja,
} from "@/app/actions-distribusi";
import {
  actBlue,
  actGreen,
  actOrange,
  keadaanKepingan,
  type BomOption,
  type EquipmentOption,
  type GambarKerja,
  type StageLite,
  type VendorOption,
  type VendorTabKey,
} from "./distribusi";

/**
 * Pop-up distribusi vendor Antrean Cetak/Finishing/Pond/Perakitan + unggah gambar
 * kerja Desain & SPK (pratinjau papan pantau 2026-12-26). Cangkang
 * pop-up mencontoh InputPopup gaya ERP (portal ke body, di tengah
 * halaman di PC, selebar layar di HP, kepala gradien biru, Batal/Simpan
 * menempel di bawah, tidak tertutup klik luar, gagal tetap terbuka
 * dengan pesan + isian dipertahankan, berhasil menutup + banner hasil
 * + refresh di tempat) — tombol pemicunya memakai gaya .actbtn tabel
 * antrean persis pratinjau (biru/hijau/oranye).
 */

type Hasil = { ok: boolean; error?: string; message?: string };

function Banner({ pesan, galat, tutup }: { pesan: string; galat?: boolean; tutup: () => void }) {
  return createPortal(
    <div
      className={`fixed right-3 bottom-3 z-[60] max-w-sm rounded-xl border px-4 py-3 text-sm font-semibold shadow-xl ${
        galat
          ? "border-rose-300 bg-rose-50 text-rose-900"
          : "border-emerald-300 bg-emerald-50 text-emerald-900"
      }`}
      role="status"
    >
      {pesan}
      <button type="button" onClick={tutup} aria-label="Tutup pesan" className="ml-2 font-bold">
        ✕
      </button>
    </div>,
    document.body,
  );
}

function useBanner() {
  const [banner, setBanner] = useState<{ pesan: string; galat?: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  function tampil(pesan: string, galat = false) {
    window.clearTimeout(timer.current);
    setBanner({ pesan, galat });
    timer.current = window.setTimeout(() => setBanner(null), 6000);
  }
  const node = banner ? (
    <Banner pesan={banner.pesan} galat={banner.galat} tutup={() => setBanner(null)} />
  ) : null;
  return { tampil, node };
}

function PopupShell({
  buttonLabel,
  buttonClassName,
  title,
  submitLabel,
  action,
  validate,
  children,
}: {
  buttonLabel: string;
  buttonClassName: string;
  title: string;
  submitLabel: string;
  action: (fd: FormData) => Promise<Hasil>;
  /** Pesan galat isian (pop-up tetap terbuka) atau null bila boleh simpan. */
  validate?: () => string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const { tampil, node } = useBanner();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const submitting = useRef(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    const galat = validate?.();
    if (galat) {
      setErrorMsg(galat);
      return;
    }
    submitting.current = true;
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await action(new FormData(e.currentTarget));
      if (!res.ok) {
        setErrorMsg(res.error ?? "Belum tersimpan — periksa isian wajib bertanda * lalu simpan lagi.");
      } else {
        setOpen(false);
        if (res.message) tampil(res.message);
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Belum tersimpan — coba lagi.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClassName}>
        {buttonLabel}
      </button>
      {node}
      {open &&
        createPortal(
          <div
            className="modal-backdrop fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-xl sm:max-h-[90vh] sm:max-w-2xl sm:rounded-xl sm:border sm:border-slate-300">
              <div className="flex shrink-0 items-start justify-between gap-2 bg-gradient-to-r from-[#1d4ed8] to-[#1e40af] px-4 py-3 text-white">
                <h3 className="text-sm font-bold">{title}</h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup"
                  className="rounded-md px-2 py-0.5 text-sm font-bold text-white/90 hover:bg-white/15"
                >
                  ✕
                </button>
              </div>
              <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
                <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto p-4 sm:grid-cols-1">
                  {children}
                  {errorMsg && <p className="text-xs font-semibold text-rose-700">{errorMsg}</p>}
                </div>
                <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    disabled={saving}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Batal
                  </button>
                  <button type="submit" disabled={saving} className={`${actOrange} disabled:opacity-60`}>
                    {saving ? "Menyimpan..." : submitLabel}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Tombol satu-klik (Diterima Vendor / Mulai Dikerjakan / Sudah sampai). */
function OneClickButton({
  label,
  className,
  action,
  fields,
  title,
}: {
  label: string;
  className: string;
  action: (fd: FormData) => Promise<Hasil>;
  fields: Record<string, string>;
  title?: string;
}) {
  const router = useRouter();
  const { tampil, node } = useBanner();
  const [saving, setSaving] = useState(false);
  return (
    <>
      <button
        type="button"
        title={title}
        disabled={saving}
        className={className}
        onClick={async () => {
          if (saving) return;
          setSaving(true);
          try {
            const fd = new FormData();
            for (const [k, v] of Object.entries(fields)) fd.set(k, v);
            const res = await action(fd);
            if (!res.ok) tampil(res.error ?? "Belum tersimpan — coba lagi.", true);
            else {
              if (res.message) tampil(res.message);
              router.refresh();
            }
          } catch (err) {
            tampil(err instanceof Error ? err.message : "Belum tersimpan — coba lagi.", true);
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? "Menyimpan..." : label}
      </button>
      {node}
    </>
  );
}

export function StatusVendorButton({
  stage,
  aksi,
  label,
}: {
  stage: StageLite;
  aksi: "diterima" | "mulai";
  label: string;
}) {
  return (
    <OneClickButton
      label={label}
      className={actBlue}
      action={statusStageVendor}
      fields={{ stageId: String(stage.id), aksi }}
      title={`${stage.process} — Vendor ${stage.vendor}`}
    />
  );
}

export function SudahSampaiButton({ stageEquipmentId, label }: { stageEquipmentId: number; label: string }) {
  return (
    <OneClickButton
      label="Sudah sampai"
      className="inline-block shrink-0 rounded-lg bg-gradient-to-br from-[#f97316] to-[#ea580c] px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap text-white hover:from-[#ea580c] hover:to-[#c2410c] disabled:opacity-55"
      action={sudahSampaiPerlengkapan}
      fields={{ stageEquipmentId: String(stageEquipmentId) }}
      title={`Tandai ${label} sudah sampai di vendor`}
    />
  );
}

/** Tombol cetak lembar SPK (window.print, CSS print hanya lembar). */
export function PrintButton({ label = "Cetak / Simpan PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={actOrange}>
      {label}
    </button>
  );
}

const descCls = "text-xs leading-relaxed text-slate-600";
const hintCls = "mt-0.5 block text-xs text-slate-400";

/**
 * Tentukan/Ganti vendor satu tahap (Finishing/Perakitan: droplist
 * kepingan PO itu berstatus vendornya, bawaan kepingan berjalan;
 * memilih kepingan lain = perencanaan di muka. Cetak/Pond proses
 * terkunci). Vendor hanya yang bisa proses itu, unggulan ★ paling
 * atas. Perlengkapan Cetak (klise/film/plat) / Pond (Pisau Pond)
 * baris pilihan + Tambah + Hapus; Finishing/Perakitan tanpa
 * perlengkapan persis pratinjau. Alasan wajib bila
 * vendor diganti.
 */
export function TentukanVendorPopup({
  poId,
  poLabel,
  tab,
  stages,
  runningId,
  vendorOptionsByProcess,
  equipmentOptions,
}: {
  poId: string;
  poLabel: string;
  tab: VendorTabKey;
  /** Tahap terkait sub-menu ini urut seq (Finishing/Perakitan: semua kepingan). */
  stages: StageLite[];
  runningId: number | null;
  vendorOptionsByProcess: Record<string, VendorOption[]>;
  /** Perlengkapan sesuai tab (Cetak klise/film/plat, Pond Pisau Pond). */
  equipmentOptions: EquipmentOption[];
}) {
  const pilihan = stages.filter((s) => s.status !== "selesai" && s.status !== "lanjut");
  const bawaan = pilihan.find((s) => s.id === runningId) ?? pilihan[0];
  const [stageId, setStageId] = useState(bawaan?.id ?? 0);
  const stage = pilihan.find((s) => s.id === stageId) ?? bawaan;
  const [vendorId, setVendorId] = useState<string>(
    stage?.vendorId ? String(stage.vendorId) : "",
  );
  const [equipRows, setEquipRows] = useState<string[]>(() =>
    stage && stage.equipment.length > 0
      ? stage.equipment.map((e) => String(e.equipmentId))
      : [""],
  );
  const [alasan, setAlasan] = useState("");
  if (!stage) return null;

  const vendors = vendorOptionsByProcess[stage.process] ?? [];
  const vendorTerpilih = vendors.find((v) => String(v.id) === vendorId);
  const ganti = !!stage.vendorId && vendorId !== "" && Number(vendorId) !== stage.vendorId;
  const adaPerlengkapan = tab === "cetak" || tab === "pond";
  const verb = stage.vendorId ? "Ganti" : "Tentukan";
  const title =
    tab === "pond"
      ? `${verb} vendor + perlengkapan pond — ${poLabel}`
      : `${verb} vendor — ${poLabel}`;

  function pilihStage(id: number) {
    const s = pilihan.find((x) => x.id === id);
    setStageId(id);
    setVendorId(s?.vendorId ? String(s.vendorId) : "");
    setEquipRows(
      s && s.equipment.length > 0 ? s.equipment.map((e) => String(e.equipmentId)) : [""],
    );
    setAlasan("");
  }

  // Perlengkapan yang posisinya sudah di vendor terpilih tampil paling atas.
  const equipUrut = [...equipmentOptions].sort((a, b) => {
    const diA = vendorId && a.vendorId === Number(vendorId) ? 0 : 1;
    const diB = vendorId && b.vendorId === Number(vendorId) ? 0 : 1;
    return diA - diB || a.sku.localeCompare(b.sku);
  });

  return (
    <PopupShell
      buttonLabel={bawaan?.vendorId ? "Ganti vendor" : "Tentukan vendor"}
      buttonClassName={actBlue}
      title={title}
      submitLabel={
        stage.vendorId ? "Ganti vendor" : tab === "pond" ? "Simpan vendor + perlengkapan" : "Simpan vendor"
      }
      action={tentukanVendor}
      validate={() => {
        if (!vendorId) return "Pilih vendor dulu — daftar hanya vendor yang bisa proses ini.";
        if (ganti && !alasan.trim())
          return `Alasan ganti vendor wajib diisi — vendor lama ${stage.vendor} terkendala apa?`;
        return null;
      }}
    >
      <input type="hidden" name="poId" value={poId} />
      <input type="hidden" name="stageId" value={stage.id} />
      {adaPerlengkapan && (
        <input
          type="hidden"
          name="equipmentIds"
          value={JSON.stringify(equipRows.filter(Boolean).map(Number))}
        />
      )}
      <p className={descCls}>
        {tab === "pond" ? (
          <>
            Tentukan vendor pond sekaligus perlengkapan pond (jenis Pisau Pond) yang dipakai. Simpan:
            vendor tercatat, posisi perlengkapan berubah otomatis ke vendor itu, riwayatnya terhubung
            PO ini. Boleh kosong.
          </>
        ) : (
          <>
            Prosesnya sudah diketahui sejak input PO — di sini Koordinator Vendor mendistribusikannya
            ke vendor mana. Daftar vendor hanya yang bisa jenis proses ini, unggulan ★ tampil paling
            atas.
          </>
        )}
      </p>
      <Field label="Proses">
        {(tab === "finishing" || tab === "perakitan") && pilihan.length > 1 ? (
          <>
            <select
              value={stage.id}
              onChange={(e) => pilihStage(Number(e.target.value))}
              className={inputCls}
            >
              {pilihan.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.process} — {s.vendor ? `Vendor ${s.vendor}` : "vendor belum ditentukan"} (
                  {keadaanKepingan(s, runningId)})
                </option>
              ))}
            </select>
            <span className={hintCls}>
              PO ini punya beberapa kepingan {tab} — pilih proses yang mau ditentukan vendornya.
              Kepingan yang sedang berjalan terpilih sebagai bawaan; memilih kepingan berikutnya
              berarti menentukan vendor <strong>perencanaan di muka</strong> untuk kepingan itu,
              daftar vendor menyesuaikan jenis prosesnya.
            </span>
          </>
        ) : (
          <select value={stage.process} disabled className={`${inputCls} bg-slate-50`}>
            <option value={stage.process}>{stage.process}</option>
          </select>
        )}
      </Field>
      <Field label={tab === "pond" ? "Vendor pond *" : "Vendor *"}>
        <select
          name="vendorId"
          required
          value={vendorId}
          onChange={(e) => setVendorId(e.target.value)}
          className={inputCls}
        >
          <option value="">— pilih vendor —</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
              {v.starred ? " ★" : ""}
            </option>
          ))}
        </select>
        {vendors.length === 0 && (
          <span className="mt-0.5 block text-xs font-semibold text-rose-700">
            Belum ada vendor yang bisa proses {stage.process} — daftarkan dulu di Data Master ›
            Vendor.
          </span>
        )}
      </Field>
      {adaPerlengkapan && (
        <div>
          <span className="mb-0.5 block text-[11px] font-bold tracking-wide text-slate-600 uppercase">
            {tab === "pond" ? "Perlengkapan pond — Pisau Pond (SKU)" : "Perlengkapan cetak (klise / film / plat)"}
          </span>
          <div className="space-y-2">
            {equipRows.map((row, i) => {
              const eq = equipmentOptions.find((x) => String(x.id) === row);
              const sudahDiVendor = !!eq && !!vendorId && eq.vendorId === Number(vendorId);
              return (
                <div key={i}>
                  <div className="flex items-center gap-2">
                    <select
                      value={row}
                      onChange={(e) =>
                        setEquipRows((rows) => rows.map((r, j) => (j === i ? e.target.value : r)))
                      }
                      className={inputCls}
                      aria-label={`Perlengkapan ${i + 1}`}
                    >
                      <option value="">— tanpa perlengkapan tercatat —</option>
                      {equipUrut.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.jenis} {x.sku} — {x.name || x.customer || "tanpa nama"} • {x.positionLabel}
                          {x.condition && x.condition !== "baik" ? ` • ${x.condition}` : ""}
                        </option>
                      ))}
                    </select>
                    {equipRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setEquipRows((rows) => rows.filter((_, j) => j !== i))}
                        className="shrink-0 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-bold whitespace-nowrap text-rose-700 hover:bg-rose-50"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  {eq && vendorTerpilih && (
                    <span
                      className={`mt-0.5 block text-xs font-bold ${sudahDiVendor ? "text-[#15803d]" : "text-[#c2410c]"}`}
                    >
                      {sudahDiVendor
                        ? `${eq.jenis} ${eq.sku} sudah di Di Vendor ${vendorTerpilih.name}.`
                        : `${eq.jenis} ${eq.sku} perlu dikirim dari ${eq.positionLabel} ke Di Vendor ${vendorTerpilih.name} — sesudah simpan tampil badge oranye Menunggu perlengkapan di kolom vendor sampai ditandai Sudah sampai.`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setEquipRows((rows) => [...rows, ""])}
            className={`${actBlue} mt-2`}
          >
            + Tambah perlengkapan
          </button>
          <span className={hintCls}>
            {tab === "pond"
              ? "Pisau pond untuk produk/pelanggan PO ini, yang posisinya sudah di vendor terpilih tampil paling atas. Boleh kosong, alur tetap jalan."
              : "Satu PO bisa memakai beberapa perlengkapan sekaligus (klise + film + plat) — tekan Tambah perlengkapan untuk baris berikutnya, baris tambahan bisa dihapus. Kalau tidak dipakai, cukup satu baris pilihan ini dan biarkan kosong. Simpan memindahkan semua perlengkapan terpilih ke vendor cetak; yang belum di sana tampil badge oranye Menunggu perlengkapan … dari lokasi asal → vendor di kolom vendor antrean sampai ditandai Sudah sampai."}
          </span>
        </div>
      )}
      <Field label="Catatan untuk vendor">
        <input
          key={stage.id}
          name="catatanVendor"
          defaultValue={stage.vendorNote}
          className={inputCls}
          placeholder="Mis. warna khusus, contoh hasil diminta…"
        />
      </Field>
      {ganti && (
        <Field label="Alasan ganti vendor *">
          <input
            name="alasan"
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            className={inputCls}
            placeholder="Wajib bila vendor diganti — mis. vendor lama terkendala mesin…"
          />
          <span className={hintCls}>
            Vendor lama tetap tercatat di garis riwayat vendor detail PO beserta alasan
            penggantiannya.
          </span>
        </Field>
      )}
      {!ganti && <input type="hidden" name="alasan" value="" />}
    </PopupShell>
  );
}

/** Catatan tahap vendor: qty jadi/reject, tanggal, catatan, kendala. */
export function CatatanPopup({ poLabel, stage }: { poLabel: string; stage: StageLite }) {
  return (
    <PopupShell
      buttonLabel="Catatan"
      buttonClassName={actBlue}
      title={`Catatan — ${poLabel} — ${stage.process}${stage.vendor ? `, Vendor ${stage.vendor}` : ""}`}
      submitLabel="Simpan catatan"
      action={catatanStage}
    >
      <input type="hidden" name="stageId" value={stage.id} />
      <p className={descCls}>
        Catatan tahap vendor: jumlah tercetak riil, waste/reject, tanggal selesai, catatan, dan
        kendala. Tersedia dari garis riwayat vendor di detail PO dan dari antrean tahapnya.
      </p>
      <Field label="Jumlah tercetak riil / qty jadi">
        <input name="qtyDone" type="number" min="0" defaultValue={stage.qtyDone || ""} className={inputCls} placeholder="Mis. 1040" />
      </Field>
      <Field label="Waste / qty reject">
        <input name="qtyReject" type="number" min="0" defaultValue={stage.qtyReject || ""} className={inputCls} placeholder="Mis. 10" />
      </Field>
      <Field label="Tanggal selesai">
        <input name="dateOut" type="date" defaultValue={stage.dateOut.slice(0, 10)} className={inputCls} />
      </Field>
      <Field label="Catatan internal">
        <input name="note" defaultValue={stage.note} className={inputCls} placeholder="Catatan untuk tim sendiri…" />
      </Field>
      <Field label="Catatan vendor">
        <input name="vendorNote" defaultValue={stage.vendorNote} className={inputCls} placeholder="Catatan dari/untuk vendor…" />
      </Field>
      <Field label="Kendala (bila ada)">
        <input name="kendala" defaultValue={stage.kendala} className={inputCls} placeholder="Mis. mesin vendor rusak, bahan kurang…" />
      </Field>
      <Field label="Perkiraan selesai">
        <input name="kendalaEta" type="date" defaultValue={stage.kendalaEta} className={inputCls} />
      </Field>
    </PopupShell>
  );
}

/**
 * Selesai tahap vendor: wajib qty riil + waste + bahan terpotong
 * (droplist BOM PO), hitungan langsung BOM/selisih/waste/total persis
 * pratinjau.
 */
export function SelesaiPopup({
  poLabel,
  tab,
  stage,
  bomItems,
}: {
  poLabel: string;
  tab: VendorTabKey;
  stage: StageLite;
  bomItems: BomOption[];
}) {
  const label =
    tab === "cetak" ? "Selesai Cetak" : tab === "pond" ? "Selesai Pond" : "Selesaikan Kepingan";
  const [materialId, setMaterialId] = useState(bomItems[0] ? String(bomItems[0].materialId) : "");
  const [qtyReal, setQtyReal] = useState("");
  const [waste, setWaste] = useState("");
  const bahan = bomItems.find((b) => String(b.materialId) === materialId);
  const bom = bahan?.qty ?? 0;
  const unit = bahan?.unit || "lembar";
  const fmt = (n: number) => n.toLocaleString("id-ID");
  let hitung = `BOM ${fmt(bom)} • riil — • selisih — • waste — • total potongan stok —`;
  if (qtyReal !== "" || waste !== "") {
    const riil = Number(qtyReal) || 0;
    const w = Number(waste) || 0;
    const selisih = tab === "cetak" ? riil - bom : 0;
    const potong = Math.max(selisih, 0) + w;
    const kembali = Math.max(-selisih, 0);
    hitung =
      `BOM ${fmt(bom)} • riil ${fmt(riil)} • selisih ${selisih > 0 ? "+" : ""}${fmt(selisih)} • waste ${fmt(w)} • total potongan stok ${fmt(potong)} ${unit}` +
      (kembali > 0 ? ` • kembali ke stok ${fmt(kembali)} ${unit}` : "") +
      ` • total bahan riil ${fmt(bom + potong - kembali)} ${unit}`;
  }
  return (
    <PopupShell
      buttonLabel={label}
      buttonClassName={actGreen}
      title={`${label}${tab === "finishing" || tab === "perakitan" ? ` ${stage.process}` : ""} — ${poLabel}`}
      submitLabel="Simpan selesai"
      action={selesaiStage}
      validate={() => {
        if (qtyReal === "" || waste === "" || Number(qtyReal) < 0 || Number(waste) < 0)
          return "Jumlah tercetak riil dan waste wajib diisi (waste isi 0 bila tidak ada).";
        if (bomItems.length > 0 && !materialId) return "Pilih bahan yang terpotong dari BOM PO ini.";
        return null;
      }}
    >
      <input type="hidden" name="stageId" value={stage.id} />
      <p className={descCls}>
        Wajib isi <strong>jumlah tercetak riil</strong> dan <strong>waste</strong>. Bukan hanya
        waste: <strong>selisih riil di atas BOM</strong> juga memotong stok bahan posisi vendor ini{" "}
        <strong>di luar jadwal BOM</strong>. Bila riil di bawah BOM, selisihnya{" "}
        <strong>dikembalikan</strong> ke stok posisi vendor. Semuanya tercatat baris terpisah di
        Pergerakan Bahan + Register bahan riil vs rencana.
      </p>
      <Field label={`BOM awal (${unit})`}>
        <input type="number" value={bom} readOnly className={`${inputCls} bg-slate-50`} />
      </Field>
      <Field label="Jumlah tercetak riil *">
        <input
          name="qtyReal"
          type="number"
          min="0"
          required
          value={qtyReal}
          onChange={(e) => setQtyReal(e.target.value)}
          className={inputCls}
          placeholder="Mis. 1050"
        />
      </Field>
      <Field label="Waste / reject *">
        <input
          name="waste"
          type="number"
          min="0"
          required
          value={waste}
          onChange={(e) => setWaste(e.target.value)}
          className={inputCls}
          placeholder="Mis. 20 (isi 0 bila tidak ada)"
        />
      </Field>
      <Field label="Bahan yang terpotong / kembali">
        {bomItems.length > 0 ? (
          <select
            name="materialId"
            value={materialId}
            onChange={(e) => setMaterialId(e.target.value)}
            className={inputCls}
          >
            {bomItems.map((b) => (
              <option key={b.materialId} value={b.materialId}>
                {b.material} — BOM {fmt(b.qty)} {b.unit}
              </option>
            ))}
          </select>
        ) : (
          <>
            <input type="hidden" name="materialId" value="" />
            <span className="block text-xs font-semibold text-rose-700">
              BOM PO ini belum diisi — bahan terpotong belum bisa dipilih.
            </span>
          </>
        )}
        <span className={hintCls}>Posisi stok: Di Vendor {stage.vendor || "—"}</span>
        <span className="mt-2 block rounded-[10px] border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2.5 text-sm font-bold text-slate-900">
          {hitung}
        </span>
      </Field>
      <Field label="Catatan">
        <input name="note" className={inputCls} placeholder="Catatan penyelesaian…" />
      </Field>
    </PopupShell>
  );
}

/** Tambah proses finishing/perakitan di tengah proses (master Jenis Proses). */
export function TambahKepinganPopup({
  poId,
  poLabel,
  processes,
  kind,
}: {
  poId: string;
  poLabel: string;
  processes: { name: string; vendors: VendorOption[] }[];
  kind: "finishing" | "perakitan";
}) {
  const [processName, setProcessName] = useState(processes[0]?.name ?? "");
  const vendors = processes.find((p) => p.name === processName)?.vendors ?? [];
  return (
    <PopupShell
      buttonLabel={`+ Tambah proses ${kind}`}
      buttonClassName={actOrange}
      title={`Tambah proses ${kind} — ${poLabel}`}
      submitLabel="Tambah proses"
      action={kind === "perakitan" ? tambahPerakitan : tambahFinishing}
      validate={() => (processName ? null : `Pilih proses ${kind} baru dari master Jenis Proses.`)}
    >
      <input type="hidden" name="poId" value={poId} />
      <p className={descCls}>
        Untuk perubahan di tengah proses. Proses baru dipilih dari master Jenis Proses kelompok{" "}
        {kind === "perakitan" ? "Perakitan (pengeleman/pemasangan box sesudah Pond)" : "Finishing Cetak (sebelum Pond)"},
        kepingannya masuk antrean {kind} PO ini, penanda tahapan ikut bertambah, dan tercatat di log
        siapa yang menambah.
      </p>
      <Field label={`Proses ${kind} baru *`}>
        <select
          name="processName"
          value={processName}
          onChange={(e) => setProcessName(e.target.value)}
          className={inputCls}
        >
          {processes.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Vendor">
        <select name="vendorId" className={inputCls} defaultValue="">
          <option value="">— vendor belum ditentukan —</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
              {v.starred ? " ★" : ""}
            </option>
          ))}
        </select>
        <span className={hintCls}>
          Vendor sesuai jenis proses, unggulan ★ paling atas — boleh dikosongkan dan ditentukan
          belakangan, bisa diganti lagi lewat Ganti vendor.
        </span>
      </Field>
      <Field label="Alasan perubahan">
        <input
          name="alasan"
          className={inputCls}
          placeholder={kind === "perakitan" ? "Mis. pelanggan minta Lem Box…" : "Mis. pelanggan minta tambah Spot UV…"}
        />
      </Field>
    </PopupShell>
  );
}

export function TambahFinishingPopup(props: {
  poId: string;
  poLabel: string;
  processes: { name: string; vendors: VendorOption[] }[];
}) {
  return <TambahKepinganPopup {...props} kind="finishing" />;
}

export function TambahPerakitanPopup(props: {
  poId: string;
  poLabel: string;
  processes: { name: string; vendors: VendorOption[] }[];
}) {
  return <TambahKepinganPopup {...props} kind="perakitan" />;
}

/** Unggah/ganti gambar kerja PO (versi baru, tampil di lembar SPK). */
export function UnggahGambarPopup({
  poId,
  poLabel,
  gambar,
}: {
  poId: string;
  poLabel: string;
  gambar: GambarKerja | null;
}) {
  const [fileInfo, setFileInfo] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [galatFile, setGalatFile] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  function pilihFile(f: File | undefined) {
    setGalatFile("");
    setPreviewUrl("");
    if (!f) {
      setFileInfo("");
      return;
    }
    if (!/\.(jpg|jpeg|png|pdf)$/i.test(f.name)) {
      setGalatFile("Format tidak didukung. Pakai JPG/PNG/PDF.");
      setFileInfo("");
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setGalatFile("File lebih dari 10 MB. Kecilkan dulu ukurannya.");
      setFileInfo("");
      return;
    }
    setFileInfo(`${f.name} (${Math.round(f.size / 1024).toLocaleString("id-ID")} KB)`);
    if (!/\.pdf$/i.test(f.name)) setPreviewUrl(URL.createObjectURL(f));
  }

  return (
    <PopupShell
      buttonLabel="Unggah Gambar Kerja"
      buttonClassName={actBlue}
      title={
        gambar
          ? `Ganti Gambar Kerja — versi baru — ${poLabel}`
          : `Unggah Gambar Kerja — ${poLabel}`
      }
      submitLabel="Simpan gambar kerja"
      action={uploadGambarKerja}
      validate={() => {
        const f = fileRef.current?.files?.[0];
        if (!f) return "Pilih file gambar kerja dulu (JPG/PNG/PDF, maks 10 MB).";
        if (galatFile) return galatFile;
        return null;
      }}
    >
      <input type="hidden" name="poId" value={poId} />
      <p className={descCls}>
        Gambar kerja diunggah <strong>sekali di awal</strong> dan nempel ke PO ini. Sesudah
        tersimpan, gambar otomatis tampil di lembar <strong>Cetak SPK</strong> semua tahap vendor.
        Mengganti gambar membuat <strong>versi baru</strong>; versi lama tetap tercatat di riwayat
        versi detail PO.
        {gambar && (
          <>
            {" "}
            Versi aktif sekarang: <strong>v{gambar.version}</strong> ({gambar.filename}).
          </>
        )}
      </p>
      <Field label="File gambar kerja *">
        <input
          ref={fileRef}
          name="gambar"
          type="file"
          accept=".jpg,.jpeg,.png,.pdf"
          onChange={(e) => pilihFile(e.target.files?.[0])}
          className={inputCls}
        />
        <span className={hintCls}>JPG/PNG/PDF, maks 10 MB.</span>
      </Field>
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-center text-xs text-slate-600">
        {galatFile ? (
          <strong className="text-rose-700">{galatFile}</strong>
        ) : previewUrl ? (
          <>
            {/* Pratinjau file lokal sebelum unggah. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="Pratinjau gambar kerja" src={previewUrl} className="mx-auto max-h-64 rounded" />
            <div className="mt-2 font-bold text-slate-800">{fileInfo}</div>
          </>
        ) : fileInfo ? (
          <span>
            <strong>PDF terpilih:</strong> {fileInfo} — tampil sebagai lampiran gambar kerja di SPK.
          </span>
        ) : (
          "Belum ada file dipilih."
        )}
      </div>
    </PopupShell>
  );
}
