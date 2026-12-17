import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReceipt, splitByCategory } from "./receipt";

const NOW = new Date(2026, 10, 18, 15).getTime();

test("supermarket receipt: picks TOTAL, not subtotal, cash or change", () => {
  const text = `PUREGOLD PRICE CLUB INC
Puregold Jr. Taft
VAT REG TIN 000-123-456-000
11/18/2026 2:41PM
NESCAFE 3IN1 28G 10S      89.50
LUCKY ME PANCIT CANTON    15.25
EGGS LARGE 12S           112.00
SUBTOTAL                 216.75
TOTAL                    216.75
CASH                     500.00
CHANGE                   283.25
VATABLE SALES            193.53`;
  const r = parseReceipt(text, NOW);
  assert.equal(r.amount, 216.75);
  assert.equal(r.how, "total-line");
  assert.equal(r.merchant, "Puregold Price Club");
  assert.equal(r.cat, "Food");
  assert.equal(new Date(r.date!).getDate(), 18);
});

test("restaurant: AMOUNT DUE beats a plain total, thousands with commas", () => {
  const text = `Samgyupsal Republic
Date: Nov 15, 2026
Unli Pork Set x3        1,497.00
Total                   1,497.00
Service Charge             149.70
AMOUNT DUE              1,646.70`;
  const r = parseReceipt(text, NOW);
  assert.equal(r.amount, 1646.7);
  assert.equal(new Date(r.date!).getDate(), 15);
});

test("pharmacy and gas station categories", () => {
  assert.equal(parseReceipt("MERCURY DRUG CORP\nBIOGESIC 500MG 10S 45.00\nTOTAL 45.00", NOW).cat, "Health");
  assert.equal(parseReceipt("SHELL PILIPINAS\nV-POWER 20.5L\nAMOUNT DUE 1,230.00", NOW).cat, "Transport");
});

test("no total line: falls back to the largest amount", () => {
  const r = parseReceipt("Kape Tayo\nLatte 160.00\nCroissant 95.00\n255.00\nCash 300.00\nChange 45.00", NOW);
  assert.equal(r.amount, 255);
  assert.equal(r.how, "largest");
});

test("OCR quirks: comma as decimal, peso sign, amount on next line", () => {
  assert.equal(parseReceipt("TOTAL\n₱ 89,50", NOW).amount, 89.5);
  assert.equal(parseReceipt("GRAND TOTAL P1 234.00", NOW).amount, 1234);
});

test("ignores future or very old dates", () => {
  assert.equal(parseReceipt("TOTAL 10.00\n12/25/2027", NOW).date, undefined);
});

test("items: lines before the subtotal, with names, prices and categories", () => {
  const text = `PUREGOLD PRICE CLUB INC
VAT REG TIN 000-123-456-000
11/18/2026 2:41PM
NESCAFE 3IN1 28G 10S      89.50
VITAMINS C 500MG 10S     45.00 V
2 x Eggs Large           112.00
SUBTOTAL                 246.50
TOTAL                    246.50
CASH                     500.00
CHANGE                   253.50
VATABLE SALES            220.09`;
  const r = parseReceipt(text, NOW);
  assert.equal(r.items?.length, 3);
  assert.deepEqual(r.items?.map((i) => i.amount), [89.5, 45, 112]);
  assert.equal(r.items?.[1].cat, "Health");
  assert.equal(r.items?.[0].cat, "Food");
  assert.equal(r.items?.[2].name, "Eggs Large");
});

test("items: quantity before a price is not read as thousands; unit price is dropped", () => {
  const r = parseReceipt("Kape Tayo\nLatte 2 160.00\n3 x Siomai 45.00   135.00\nTOTAL 295.00", NOW);
  assert.deepEqual(r.items?.map((i) => i.amount), [160, 135]);
  assert.equal(r.items?.[1].name.length > 0, true);
});

test("items: none when the receipt has no item lines", () => {
  assert.equal(parseReceipt("TOTAL 10.00", NOW).items, undefined);
});

test("splitByCategory: tax/service goes to the biggest group so it adds up to the total", () => {
  const groups = splitByCategory(
    [
      { name: "Eggs", amount: 112, cat: "Food" },
      { name: "Coffee", amount: 89.5, cat: "Food" },
      { name: "Biogesic", amount: 45, cat: "Health" },
    ],
    260,
  );
  assert.deepEqual(groups?.map((g) => [g.cat, g.amount]), [["Food", 215], ["Health", 45]]);
  assert.equal(groups!.reduce((s, g) => s + g.amount, 0), 260);
});

test("splitByCategory: refuses when nothing is ticked or the numbers can't work", () => {
  assert.equal(splitByCategory([], 100), null);
  assert.equal(splitByCategory([{ amount: 50, cat: "Food" }, { amount: 30, cat: "Health" }], 20), null);
});

test("items: pack sizes and codes are dropped from names", () => {
  const r = parseReceipt("Store\nNESCAFE 3IN1 28G 10S   89.50\nVITAMINS C 500MG   45.00\nEGGS LARGE 128   112.00\n4800016 SPAM CLASSIC   99.00\nTOTAL 345.50", NOW);
  assert.deepEqual(r.items?.map((i) => i.name), ["Nescafe", "Vitamins C", "Eggs Large", "Spam Classic"]);
});
