import test from "node:test";
import assert from "node:assert/strict";
import { unseenDevices, type LoginDevice } from "./devices";

const dev = (id: string): LoginDevice => ({ id, name: id, location: null, created_at: "", last_active: "" });

test("first look remembers devices without alerting", () => {
  assert.deepEqual(unseenDevices([dev("a"), dev("b")], null, "a"), []);
});
test("a device not seen before is reported, this device never is", () => {
  const out = unseenDevices([dev("a"), dev("b"), dev("c")], ["a", "b"], "a");
  assert.deepEqual(out.map((d) => d.id), ["c"]);
  assert.deepEqual(unseenDevices([dev("a")], [], "a"), []);
});
