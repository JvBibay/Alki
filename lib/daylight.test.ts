import { test } from "node:test";
import assert from "node:assert/strict";
import { phaseOf } from "./daylight";

const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m);

test("the sky follows the local clock through the day", () => {
  assert.equal(phaseOf(at(2)), "night");
  assert.equal(phaseOf(at(5, 30)), "dawn");
  assert.equal(phaseOf(at(12)), "day");
  assert.equal(phaseOf(at(17)), "golden");
  assert.equal(phaseOf(at(18, 30)), "dusk");
  assert.equal(phaseOf(at(21)), "night");
});

test("the changes happen exactly on the boundaries", () => {
  assert.equal(phaseOf(at(4, 59)), "night");
  assert.equal(phaseOf(at(5)), "dawn");
  assert.equal(phaseOf(at(6, 44)), "dawn");
  assert.equal(phaseOf(at(6, 45)), "day");
  assert.equal(phaseOf(at(16, 30)), "golden");
  assert.equal(phaseOf(at(18, 15)), "dusk");
  assert.equal(phaseOf(at(19, 30)), "night");
});
