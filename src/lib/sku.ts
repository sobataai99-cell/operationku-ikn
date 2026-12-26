/**
 * SKU otomatis meneruskan nomor tergantung jenisnya (Amir 2026-12-26):
 * Bahan BHN, Pisau Pond PP, Klise KL, Film FL, Plat PL, Lainnya PLG.
 * Nomor berikutnya = nomor terbesar SKU berawalan sama + 1, tiga digit
 * (BHN-001, PP-004, ...), membesar sendiri lewat 999.
 */

export const SKU_PREFIX_BAHAN = "BHN";

export const SKU_PREFIX_PERLENGKAPAN: Record<string, string> = {
  "Pisau Pond": "PP",
  Klise: "KL",
  Film: "FL",
  Plat: "PL",
  Lainnya: "PLG",
};

export function skuPrefixPerlengkapan(jenis: string): string {
  const norm = (jenis ?? "").trim().toLowerCase().replace(/[_-]+/g, " ");
  const key = Object.keys(SKU_PREFIX_PERLENGKAPAN).find((j) => j.toLowerCase() === norm);
  return key ? SKU_PREFIX_PERLENGKAPAN[key] : SKU_PREFIX_PERLENGKAPAN.Lainnya;
}

/** SKU berikutnya untuk awalan itu dari daftar SKU yang sudah ada. */
export function nextSku(prefix: string, existingSkus: Iterable<string>): string {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`, "i");
  let max = 0;
  for (const sku of existingSkus) {
    const m = pattern.exec((sku ?? "").trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

/** Peta SKU berikutnya per jenis perlengkapan, untuk form Input. */
export function nextSkusPerlengkapan(existingSkus: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [jenis, prefix] of Object.entries(SKU_PREFIX_PERLENGKAPAN)) {
    out[jenis] = nextSku(prefix, existingSkus);
  }
  return out;
}

/**
 * Tentukan SKU final di server: kosong → nomor berikutnya jenis itu;
 * terisi tapi sudah dipakai dan berpola awalan jenis itu (mis. saran
 * otomatis yang keburu dipakai orang lain) → lanjut nomor berikutnya
 * yang bebas; SKU manual lain yang bentrok → null (ditolak, diberi tahu).
 */
export function resolveSku(
  prefix: string,
  requested: string,
  existingSkus: Iterable<string>,
): string | null {
  const existing = [...existingSkus];
  const taken = new Set(existing.map((s) => s.trim().toUpperCase()));
  const req = (requested ?? "").trim().toUpperCase();
  if (!req) return nextSku(prefix, existing);
  if (!taken.has(req)) return req;
  if (new RegExp(`^${prefix}-\\d+$`, "i").test(req)) return nextSku(prefix, existing);
  return null;
}
