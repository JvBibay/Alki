import { test } from "node:test";
import assert from "node:assert/strict";
import { IDLE_MINUTES, IDLE_WARN_SEC, idleState } from "./idle";

const MIN = 60_000;

test("the rule is 3 minutes idle, then a 30 second warning", () => {
  assert.equal(IDLE_MINUTES, 3);
  assert.equal(IDLE_WARN_SEC, 30);
});

test("active until the limit, then a warning that counts down, then expired", () => {
  assert.deepEqual(idleState(2 * MIN + 59_000), { phase: "active" });
  assert.deepEqual(idleState(3 * MIN), { phase: "warning", secondsLeft: 30 });
  assert.deepEqual(idleState(3 * MIN + 20_000), { phase: "warning", secondsLeft: 10 });
  assert.deepEqual(idleState(3 * MIN + 30_000), { phase: "expired" });
});

test("coming back after a long absence is expired straight away", () => {
  assert.deepEqual(idleState(60 * MIN), { phase: "expired" });
});
