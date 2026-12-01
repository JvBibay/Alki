import { test } from "node:test";
import assert from "node:assert/strict";
import { payoffPlan, paymentToClearIn } from "./payoff";

test("with no interest, the months are just balance over payment", () => {
  const r = payoffPlan(10000, 0, 2500);
  assert.equal(r.months, 4);
  assert.equal(r.totalInterest, 0);
  assert.equal(r.totalPaid, 10000);
});

test("the last month only pays what is left", () => {
  const r = payoffPlan(1000, 0, 400);
  assert.equal(r.months, 3);
  assert.equal(r.totalPaid, 1000);
});

test("interest adds up month by month and the totals reconcile", () => {
  const r = payoffPlan(10000, 3, 1000);
  assert.ok(r.months! > 10 && r.months! < 14);
  assert.ok(r.totalInterest > 0);
  assert.equal(Math.round((r.totalPaid - r.totalInterest) * 100) / 100, 10000);
});

test("a payment that only covers (or is below) the interest never pays it off", () => {
  assert.equal(payoffPlan(10000, 3, 300).neverPaysOff, true);
  assert.equal(payoffPlan(10000, 3, 250).months, null);
  assert.equal(payoffPlan(10000, 3, 0).neverPaysOff, true);
});

test("nothing owed means nothing to plan", () => {
  assert.deepEqual(payoffPlan(0, 3, 500), { months: 0, totalInterest: 0, totalPaid: 0, neverPaysOff: false });
});

test("the payment needed for a target clears the balance in that many months, and one centavo less does not", () => {
  for (const [bal, rate, n] of [[10000, 3, 12], [25000, 2, 6], [5000, 0, 5]] as const) {
    const pay = paymentToClearIn(bal, rate, n);
    assert.ok(payoffPlan(bal, rate, pay).months! <= n, `${bal} @ ${rate}% in ${n}`);
    if (rate > 0) assert.ok(payoffPlan(bal, rate, pay - 0.02).months! > n);
  }
  assert.equal(paymentToClearIn(0, 3, 12), 0);
});
