import { test } from "node:test";
import assert from "node:assert/strict";
import { cloudAlpha } from "./skyTextures";

test("the cloud picture is the same every time and covers part of the sky, not all or none", () => {
  const a = cloudAlpha(160, 40);
  const b = cloudAlpha(160, 40);
  assert.deepEqual(a, b);
  const covered = a.filter((v) => v > 128).length / a.length;
  assert.ok(covered > 0.05 && covered < 0.6, `coverage ${covered}`);
  assert.ok(a.some((v) => v === 0));
});

test("clouds fade out at the top and bottom edges", () => {
  const w = 160;
  const h = 40;
  const a = cloudAlpha(w, h);
  const row = (y: number) => a.slice(y * w, (y + 1) * w).reduce((s, v) => s + v, 0);
  assert.equal(row(0), 0);
  assert.ok(row(h - 1) < row(Math.floor(h * 0.5)) / 4);
});
