import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize } from "./store";
import { planLive, LIVE_DUE_ID, LIVE_SYNC_ID } from "./liveStatus";

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();

function make(reminders = true) {
  const s = normalize({
    accounts: [{ id: "a1", name: "Cash", opening: 1000, kind: "cash", color: "#000" }],
    txs: [],
    planned: [{ id: "p1", name: "Internet", type: "expense", amount: 1499, cat: "Bills", acc: "a1", day: 2, done: [] }],
  });
  assert.ok(s);
  s!.settings.reminders = { enabled: reminders, names: true, logNudge: false };
  return s!;
}
const byId = (plan: ReturnType<typeof planLive>, id: number) => plan.find((p) => p.id === id)!.notice;

test("a sync waiting for the network shows as offline, an upload shows progress, a finished sync shows nothing", () => {
  const now = at(2026, 12, 5);
  assert.equal(byId(planLive(make(), "offline", now), LIVE_SYNC_ID)!.chip, "Offline");
  assert.equal(byId(planLive(make(), "syncing", now), LIVE_SYNC_ID)!.progress, -1);
  assert.equal(byId(planLive(make(), "synced", now), LIVE_SYNC_ID), null);
  assert.equal(byId(planLive(make(), "off", now), LIVE_SYNC_ID), null);
});

test("a bill due today shows as a live update, only when reminders are on", () => {
  const now = at(2026, 12, 2); // Internet is due on the 2nd
  const on = byId(planLive(make(true), "synced", now), LIVE_DUE_ID);
  assert.ok(on);
  assert.match(on!.text, /Internet/);
  assert.equal(byId(planLive(make(false), "synced", now), LIVE_DUE_ID), null);
});

test("nothing due and nothing syncing means nothing is posted", () => {
  const s = make(true);
  s.planned[0].done = ["2026-10", "2026-11", "2026-12"]; // already paid (month keys are 0-based)
  const plan = planLive(s, "synced", at(2026, 12, 20));
  assert.ok(plan.every((p) => p.notice === null));
});
