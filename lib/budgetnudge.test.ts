import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetCounts, budgetNotification, reminderPayload } from "./reminders";
import { planNativeReminders } from "./nativeReminders";
import { freshState } from "./store";

const NOW = new Date(2026, 10, 18, 8).getTime();
const spend = (amount: number) => [{ id: "t", type: "expense" as const, amount, cat: "Food", note: "x", acc: "a1", date: NOW }];

test("no budgets, no budget notification", () => {
  assert.equal(budgetNotification({ budget: budgetCounts(freshState(), NOW) }), null);
});

test("a budget near or past its limit is counted without names or amounts", () => {
  const s = freshState();
  s.budgets = { Food: 100 };
  s.txs = spend(85);
  assert.deepEqual(budgetCounts(s, NOW), { over: 0, near: 1 });
  s.txs = spend(120);
  const n = budgetNotification({ budget: budgetCounts(s, NOW) });
  assert.ok(n && n.title.includes("used up") && !/Food|120|100/.test(n.body));
});

test("turning it off removes it from the saved list and the phone schedule", () => {
  const s = freshState();
  s.budgets = { Food: 100 };
  s.txs = spend(120);
  s.settings.reminders = { enabled: true, names: true, logNudge: false };
  assert.ok(planNativeReminders(s, NOW).some((p) => p.title.includes("budget")));
  s.settings.reminders = { enabled: true, names: true, logNudge: false, budgetNudge: false };
  assert.equal(reminderPayload(s, NOW).budget, undefined);
  assert.ok(!planNativeReminders(s, NOW).some((p) => p.title.includes("budget")));
});
