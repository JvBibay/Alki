import { test } from "node:test";
import assert from "node:assert/strict";
import { freshAlerts } from "./alerts";
import { freshState } from "./store";

const NOW = new Date(2026, 10, 18, 12).getTime();

test("a fresh state has no alerts", () => {
  assert.equal(freshAlerts(freshState(), null, NOW), null);
});

test("a budget used up is announced once", () => {
  const s = freshState();
  s.budgets = { Food: 100 };
  s.txs = [{ id: "t", type: "expense", amount: 150, cat: "Food", note: "x", acc: s.accounts[0]?.id ?? "a1", date: NOW }];
  const first = freshAlerts(s, null, NOW);
  assert.ok(first?.notices.some((n) => n.title === "Food budget used up"));
  s.settings.alertsSeen = first!.seen;
  assert.equal(freshAlerts(s, null, NOW), null);
});

test("a budget that is barely touched is not announced", () => {
  const s = freshState();
  s.budgets = { Food: 1000 };
  s.txs = [{ id: "t", type: "expense", amount: 10, cat: "Food", note: "x", acc: s.accounts[0]?.id ?? "a1", date: NOW }];
  assert.equal(freshAlerts(s, null, NOW), null);
});

test("a budget at 85% is almost used, not used up", () => {
  const s = freshState();
  s.budgets = { Food: 100 };
  s.txs = [{ id: "t", type: "expense", amount: 85, cat: "Food", note: "x", acc: s.accounts[0]?.id ?? "a1", date: NOW }];
  const f = freshAlerts(s, null, NOW);
  assert.deepEqual(f?.notices.map((n) => n.title), ["Food budget almost used"]);
});
