import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReceipt, receiptReadWell, receiptScore, splitByCategory } from "./receipt";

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

test("prices the reader split with a space are mended", () => {
  const r = parseReceipt("Store\nVITAMINS C 500MG 1 00s          245, 00\nCOCA COLA 1.5L                   68. 00\nTOTAL                   313. 00", NOW);
  assert.equal(r.amount, 313);
  assert.deepEqual(r.items?.map((i) => i.amount), [245, 68]);
});

// Real reader output from a photographed dot-matrix receipt (digits and letters are misread in places).
const COCONUT = `COCONUT House       B
BY: COCOHAUS CIRCLE CB.
- Buezon City Circle Elliptical
Road Malaya fueron City
BIR Accre. Noli 048-005037570-000071
TIN: G07-710-784-000VaT      :
SERIAL HO. FC20111726-049
HIN: 11025509¢
FERHIT HO.: 1231-039-117847-000
Table No: 04          Faye           2
            DINE IN
Buco Juice, Glass         2     40.00
Suman                     i     £3.00
Coco Dkoy                1     85.00
Fancit Buco Res           i    105.00
Latins per order          1     93.00
Organic Rice. 2 . 40.00  .
Total Sty                             g
Gross Amount                     433.00
Yatable Amount          383.92
VAT-Exemet Sales    )     0.00
VAT Zero- Rate Sale       0.00
12% VAT                465.08
Bill Amount             430.00
Cash                   500.00
Chanse         0.00
THANK YOU! COME AGAIN!
This serves as an Officis] Receipt
05/18/2012 19:49:36 0.R. Not 0000001103
Term:       001    Trans No 0000001132
Cashier: JOVELYNE   Bill No: 001324`;

test("real dot-matrix receipt: Bill Amount is the total, qty column and stray dots don't break items", () => {
  const r = parseReceipt(COCONUT, new Date(2012, 4, 19).getTime());
  assert.equal(r.amount, 430);
  assert.equal(r.items?.length, 6);
  assert.deepEqual(r.items?.map((i) => i.name), ["Buco Juice Glass", "Suman", "Coco Dkoy", "Fancit Buco Res", "Latins per order", "Organic Rice"]);
  assert.deepEqual(r.items?.map((i) => i.amount), [40, 3, 85, 105, 93, 40]);
});

test("receiptReadWell: only when the items add up to the total", () => {
  assert.equal(receiptReadWell(COCONUT), false); // two prices misread, so the items don't add up
  assert.equal(receiptReadWell("Store\nCoffee 160.00\nCake 95.00\nTOTAL 255.00"), true);
  assert.equal(receiptReadWell("Store\nCoffee 160.00\nCake 95.00\nTOTAL 300.00"), false);
  assert.ok(receiptScore("Store\nCoffee 160.00\nCake 95.00\nTOTAL 255.00") > receiptScore("Store\nCoffee 160.00\nCake 95.00\nTOTAL 300.00"));
});
