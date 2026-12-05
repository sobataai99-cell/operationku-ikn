/**
 * Uji logika sistem average (tanpa database).
 * Jalankan: npx tsx scripts/verify-average.ts
 * Harus mencetak semua PASS — termasuk contoh Amir:
 *   Duplek 350gr 1000 @ Rp100, lalu 1000 @ Rp200 -> 2000 lembar @ Rp150.
 */
import { applyReceipt, applyUsage, materialCost } from "../src/lib/average";

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual} (harap ${expected})`);
}

const s0 = { qty: 0, avgCost: 0, totalValue: 0 };
const s1 = applyReceipt(s0, 1000, 100);
check("masuk 1000 @100 -> qty", s1.qty, 1000);
check("masuk 1000 @100 -> avg", s1.avgCost, 100);
check("masuk 1000 @100 -> nilai", s1.totalValue, 100_000);

const s2 = applyReceipt(s1, 1000, 200);
check("masuk lagi 1000 @200 -> qty", s2.qty, 2000);
check("masuk lagi 1000 @200 -> avg", s2.avgCost, 150);
check("masuk lagi 1000 @200 -> nilai", s2.totalValue, 300_000);

const s3 = applyUsage(s2, 500);
check("pakai 500 -> qty", s3.qty, 1500);
check("pakai 500 -> avg tetap", s3.avgCost, 150);
check("pakai 500 -> nilai", s3.totalValue, 225_000);

check("biaya HPP 500 lembar @150", materialCost(500, 150), 75_000);

const s4 = applyReceipt(s3, 500, 300);
check("masuk 500 @300 -> qty", s4.qty, 2000);
check("masuk 500 @300 -> avg", s4.avgCost, 188);
check("masuk 500 @300 -> nilai", s4.totalValue, 376_000);

let threw = false;
try {
  applyUsage(s4, 99999);
} catch {
  threw = true;
}
check("pakai melebihi stok ditolak", threw, true);

if (failures > 0) {
  console.error(`${failures} pengujian GAGAL`);
  process.exit(1);
}
console.log("Semua pengujian average lolos.");
