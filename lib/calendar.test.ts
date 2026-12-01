import { test } from "node:test";
import assert from "node:assert/strict";
import { monthEvents, monthTotals } from "./calendar";
import { freshState } from "./store";
import type { State } from "./types";

const base = (): State => {
  const s = freshState();
  s.accounts = [
    { id: "a1", name: "Cash", opening: 0, kind: "cash", color: "#2e7d4f" },
    { id: "c1", name: "Visa", opening: 0, kind: "credit", color: "#334155", statementDay: 5, dueDay: 25, limit: 50000 },
  ];
  s.defAcc = "a1";
  return s;
};
const now = new Date(2026, 11, 10).getTime(); // 10 Dec 2026

test("bills and income land on their day, with paid ones marked and showing what was really paid", () => {
  const s = base();
  s.planned = [
    { id: "p1", name: "Meralco", type: "expense", amount: 3400, cat: "Bills", acc: "a1", day: 15, done: [] },
    { id: "p2", name: "Rent", type: "expense", amount: 8000, cat: "Bills", acc: "a1", day: 1, done: ["2026-10"], paid: { "2026-10": { txId: "t", amount: 7900, date: 1, created: true } } },
    { id: "p3", name: "Sweldo", type: "income", amount: 30000, cat: "Income", acc: "a1", day: 31, done: [] },
  ];
  const dec = monthEvents(s, 2026, 11, now);
  assert.equal(dec.length, 31);
  assert.deepEqual(dec[14].filter((e) => e.kind === "bill").map((e) => [e.label, e.amount, e.done]), [["Meralco", 3400, false]]);
  assert.equal(dec[30].find((e) => e.kind === "income")?.amount, 30000);
  const nov = monthEvents(s, 2026, 10, now);
  assert.deepEqual(nov[0].map((e) => [e.label, e.amount, e.done]), [["Rent", 7900, true]]);
});

test("a day that is missing from a short month moves to the last day", () => {
  const s = base();
  s.planned = [{ id: "p1", name: "Loan", type: "expense", amount: 100, cat: "Bills", acc: "a1", day: 31, done: [] }];
  const feb = monthEvents(s, 2027, 1, now);
  assert.equal(feb.length, 28);
  assert.equal(feb[27][0].label, "Loan");
});

test("credit card due days show up, with the amount known only for the statement due now", () => {
  const s = base();
  s.txs = [{ id: "t1", type: "expense", amount: 1200, cat: "Shopping", note: "x", acc: "c1", date: new Date(2026, 10, 20).getTime() }];
  const dec = monthEvents(s, 2026, 11, now);
  const card = dec[24].find((e) => e.kind === "card")!;
  assert.equal(card.label, "Visa due");
  assert.equal(card.amount, 1200);
  const jan = monthEvents(s, 2027, 0, now);
  const next = jan[24].find((e) => e.kind === "card")!;
  assert.equal(next.amount, undefined);
});

test("debts with a due date appear while unsettled, and not once settled", () => {
  const s = base();
  s.debts = [
    { id: "d1", person: "Ana", direction: "owe", amount: 1000, note: "", due: new Date(2026, 11, 20).getTime(), created: 1, payments: [{ id: "x", amount: 400, date: 2 }] },
    { id: "d2", person: "Ben", direction: "owed", amount: 500, note: "", due: new Date(2026, 11, 22).getTime(), created: 1, payments: [{ id: "y", amount: 500, date: 2 }] },
  ] as State["debts"];
  const dec = monthEvents(s, 2026, 11, now);
  assert.deepEqual(dec[19].map((e) => [e.label, e.amount]), [["You owe Ana", 600]]);
  assert.equal(dec[21].length, 0);
});

test("installment payments still to post are listed in their month", () => {
  const s = base();
  s.installments = [{ id: "i1", acc: "c1", name: "Phone", kind: "purchase", principal: 12000, rate: 0, months: 12, fee: 0, start: new Date(2026, 9, 12).getTime(), paid: 1, cat: "Shopping", program: "none", created: 1 }];
  const dec = monthEvents(s, 2026, 11, now);
  assert.deepEqual(dec[11].map((e) => [e.kind, e.label, e.amount]), [["installment", "Phone (3 of 12)", 1000]]);
  assert.equal(monthEvents(s, 2026, 9, now).flat().filter((e) => e.kind === "installment").length, 0, "payment 1 is already posted");
});

test("month totals count what is still to go out and come in, and skip paid items and unknown amounts", () => {
  const s = base();
  s.planned = [
    { id: "p1", name: "Meralco", type: "expense", amount: 3400, cat: "Bills", acc: "a1", day: 15, done: [] },
    { id: "p2", name: "Water", type: "expense", amount: 500, cat: "Bills", acc: "a1", day: 3, done: ["2026-11"] },
    { id: "p3", name: "Sweldo", type: "income", amount: 30000, cat: "Income", acc: "a1", day: 30, done: [] },
  ];
  assert.deepEqual(monthTotals(monthEvents(s, 2026, 11, now)), { out: 3400 + 500 - 500 + 0, in: 30000 });
});
