import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyArc, phaseOf, skyColors, skyGradient } from "./daylight";

const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m);

test("the sky follows the local clock through the day", () => {
  assert.equal(phaseOf(at(2)), "night");
  assert.equal(phaseOf(at(5, 30)), "dawn");
  assert.equal(phaseOf(at(8)), "morning");
  assert.equal(phaseOf(at(12)), "noon");
  assert.equal(phaseOf(at(15)), "afternoon");
  assert.equal(phaseOf(at(17)), "golden");
  assert.equal(phaseOf(at(18, 30)), "dusk");
  assert.equal(phaseOf(at(21)), "night");
});

test("the changes happen exactly on the boundaries", () => {
  assert.equal(phaseOf(at(4, 59)), "night");
  assert.equal(phaseOf(at(5)), "dawn");
  assert.equal(phaseOf(at(6, 29)), "dawn");
  assert.equal(phaseOf(at(6, 30)), "morning");
  assert.equal(phaseOf(at(11)), "noon");
  assert.equal(phaseOf(at(14)), "afternoon");
  assert.equal(phaseOf(at(16, 30)), "golden");
  assert.equal(phaseOf(at(18, 15)), "dusk");
  assert.equal(phaseOf(at(19, 30)), "night");
});

test("colors blend between the hours instead of jumping", () => {
  const [a1] = skyColors(9);
  const [a3] = skyColors(10);
  assert.notEqual(a1, a3);
  assert.equal(skyColors(0)[0], skyColors(24)[0]); // midnight wraps round
  assert.equal(skyColors(-1)[0], skyColors(23)[0]);
  assert.match(skyGradient(12), /^linear-gradient\(180deg, rgb\(\d+, \d+, \d+\) 0%/);
});

test("the sun rises, peaks at noon and sets; the moon takes the night", () => {
  assert.equal(bodyArc(12).body, "sun");
  assert.ok(bodyArc(12).high > 0.99);
  assert.ok(bodyArc(6).high < 0.2 && bodyArc(6).x < 0.1);
  assert.ok(bodyArc(18).high < 0.2 && bodyArc(18).x > 0.9);
  assert.equal(bodyArc(23).body, "moon");
  assert.equal(bodyArc(2).body, "moon");
});

import { sceneOf } from "./closet";

test("the live sky is the default, a chosen scene wins, and 'none' means taken off on purpose", () => {
  assert.equal(sceneOf({}), "today");
  assert.equal(sceneOf({ scene: "beach" }), "beach");
  assert.equal(sceneOf({ scene: "none" }), undefined);
});
