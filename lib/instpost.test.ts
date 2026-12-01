import { test } from "node:test";
import assert from "node:assert/strict";
import { billAmount, billInterest, postPreview } from "./instpost";
import { normalize } from "./store";
import type { Installment } from "./types";

const plan = (over: Partial<Installment> = {}): Installment => ({
  id: "i1", acc: "c1", name: "Phone", kind: "purchase", principal: 12000, rate: 1, months: 12, fee: 0, start: 1, paid: 0, cat: "Shopping", program: "custom", created: 1, ...over,
});

const make = (p: Installment) =>
  normalize({
    accounts: [
      { id: "c1", name: "Visa", opening: 0, kind: "credit", color: "#334155" },
      { id: "a1", name: "GCash", opening: 5000, kind: "ewallet", color: "#2563eb" },
    ],
    txs: [{ id: "t1", type: "expense", amount: p.principal, cat: "Shopping", note: "Phone", acc: "c1", date: 1 }],
    installments: [p],
  })!;

test("the bill is the principal share plus the month's interest", () => {
  assert.equal(billInterest(plan()), 120);
  assert.equal(billAmount(plan()), 1120);
  assert.equal(billAmount(plan({ rate: 0 })), 1000);
});

test("the last bill is adjusted so the plan clears exactly", () => {
  const p = plan({ principal: 10000, rate: 0, months: 3 });
  const total = billAmount({ ...p, paid: 0 }) + billAmount({ ...p, paid: 1 }) + billAmount({ ...p, paid: 2 });
  assert.equal(Math.round(total * 100) / 100, 10000);
  const q = plan({ principal: 10000, rate: 1.5, months: 7 });
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += billAmount({ ...q, paid: i });
  assert.equal(Math.round(sum * 100) / 100, Math.round((10000 + billInterest(q) * 7) * 100) / 100);
});

test("posting with a payment: the card owes interest minus the payment, and the source goes down by the payment", () => {
  const p = plan();
  const r = postPreview(make(p), p, 1120, "a1")!;
  assert.deepEqual([r.card.before, r.card.after], [12000, 11000]);
  assert.deepEqual([r.source!.before, r.source!.after], [5000, 3880]);
  assert.equal(r.interest, 120);
});

test("posting without a payment only adds the interest to the card", () => {
  const p = plan();
  const r = postPreview(make(p), p, 1120)!;
  assert.deepEqual([r.card.before, r.card.after], [12000, 12120]);
  assert.equal(r.source, undefined);
});

test("a 0% plan changes the card only by the payment", () => {
  const p = plan({ rate: 0 });
  const r = postPreview(make(p), p, 1000, "a1")!;
  assert.deepEqual([r.card.before, r.card.after], [12000, 11000]);
});

test("a missing card gives no preview", () => {
  assert.equal(postPreview(make(plan()), plan({ acc: "nope" }), 100), null);
});

test("paying from an account in another currency debits what left it, while the card is credited the bill in its own currency", () => {
  const p = plan();
  const s = normalize({
    accounts: [
      { id: "c1", name: "Visa", opening: 0, kind: "credit", color: "#334155" },
      { id: "u1", name: "USD wallet", opening: 100, kind: "ewallet", color: "#2563eb", currency: "USD" },
    ],
    txs: [{ id: "t1", type: "expense", amount: 12000, cat: "Shopping", note: "Phone", acc: "c1", date: 1 }],
    installments: [p],
  })!;
  const r = postPreview(s, p, 1120, "u1", 20)!;
  assert.deepEqual([r.source!.before, r.source!.after], [100, 80]); // USD
  assert.deepEqual([r.card.before, r.card.after], [12000, 11000]); // PHP
});

test("paying with another credit card makes that card owe more, while this card owes less", () => {
  const p = plan();
  const s = normalize({
    accounts: [
      { id: "c1", name: "Visa", opening: 0, kind: "credit", color: "#334155" },
      { id: "c2", name: "Mastercard", opening: 0, kind: "credit", color: "#b91c1c", limit: 20000 },
    ],
    txs: [
      { id: "t1", type: "expense", amount: 12000, cat: "Shopping", note: "Phone", acc: "c1", date: 1 },
      { id: "t2", type: "expense", amount: 3000, cat: "Food", note: "x", acc: "c2", date: 1 },
    ],
    installments: [p],
  })!;
  const r = postPreview(s, p, 1120, "c2")!;
  assert.deepEqual([r.source!.before, r.source!.after], [3000, 4120]); // Mastercard owes more
  assert.deepEqual([r.card.before, r.card.after], [12000, 11000]); // Visa owes less
});
