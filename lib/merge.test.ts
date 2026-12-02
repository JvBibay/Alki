import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize } from "./store";
import { buildManifest, mergeStates, shrinks } from "./merge";
import type { State, Tx } from "./types";

const tx = (id: string, amount = 100, extra: Partial<Tx> = {}): Tx => ({ id, type: "expense", amount, cat: "Food", note: id, acc: "a1", date: 1_700_000_000_000, ...extra });

function make(txs: Tx[], extra: Record<string, unknown> = {}): State {
  const s = normalize({ accounts: [{ id: "a1", name: "Cash", opening: 1000, kind: "cash", color: "#000" }], txs, ...extra });
  assert.ok(s);
  return s!;
}
const ids = (s: State) => s.txs.map((t) => t.id).sort();

test("entries added on both devices are all kept", () => {
  const base = make([tx("t1")]);
  const phone = make([tx("t1"), tx("p1")]);
  const laptop = make([tx("t1"), tx("l1")]);
  const merged = mergeStates(phone, laptop, buildManifest(base));
  assert.deepEqual(ids(merged), ["l1", "p1", "t1"]);
});

test("without a base nothing is ever dropped", () => {
  const merged = mergeStates(make([tx("a")]), make([tx("b")]), null);
  assert.deepEqual(ids(merged), ["a", "b"]);
});

test("an entry deleted on one device stays deleted", () => {
  const base = make([tx("t1"), tx("t2")]);
  const phone = make([tx("t1")]); // deleted t2
  const laptop = make([tx("t1"), tx("t2"), tx("l1")]);
  const merged = mergeStates(phone, laptop, buildManifest(base));
  assert.deepEqual(ids(merged), ["l1", "t1"]);
  // and the other way round
  const back = mergeStates(laptop, phone, buildManifest(base));
  assert.deepEqual(ids(back), ["l1", "t1"]);
});

test("an entry edited on one device takes the edit; edited on both, this device wins", () => {
  const base = make([tx("t1", 100)]);
  const phone = make([tx("t1", 150)]);
  const laptop = make([tx("t1", 100), tx("l1")]);
  assert.equal(mergeStates(phone, laptop, buildManifest(base)).txs.find((t) => t.id === "t1")!.amount, 150);
  assert.equal(mergeStates(laptop, phone, buildManifest(base)).txs.find((t) => t.id === "t1")!.amount, 150);
  const laptop2 = make([tx("t1", 175)]);
  assert.equal(mergeStates(phone, laptop2, buildManifest(base)).txs.find((t) => t.id === "t1")!.amount, 150);
});

test("a deleted entry isn't resurrected if the other device edited it", () => {
  const base = make([tx("t1", 100)]);
  const phone = make([]); // deleted
  const laptop = make([tx("t1", 120)]); // edited
  assert.deepEqual(ids(mergeStates(phone, laptop, buildManifest(base))), ["t1"]);
});

test("debt payments recorded on both devices are combined", () => {
  const debt = (payments: { id: string; amount: number; date: number }[]) => ({ id: "d1", person: "Kirby", direction: "owed", amount: 300, note: "", created: 1, payments });
  const base = make([], { debts: [debt([])] });
  const phone = make([], { debts: [debt([{ id: "p1", amount: 100, date: 1 }])] });
  const laptop = make([], { debts: [debt([{ id: "p2", amount: 50, date: 2 }])] });
  const merged = mergeStates(phone, laptop, buildManifest(base));
  assert.deepEqual(merged.debts[0].payments.map((p) => p.id).sort(), ["p1", "p2"]);
});

test("a payment whose entry was deleted on the other device doesn't come back", () => {
  const debt = (payments: { id: string; amount: number; date: number; txId?: string }[]) => ({ id: "d1", person: "Kirby", direction: "owed", amount: 300, note: "", created: 1, payments });
  const pay = { id: "p1", amount: 100, date: 1, txId: "t9" };
  const base = make([tx("t9")], { debts: [debt([pay])] });
  const phone = make([], { debts: [debt([])] }); // undid the payment: entry and payment gone
  const laptop = make([tx("t9"), tx("l1")], { debts: [debt([pay])] });
  const merged = mergeStates(phone, laptop, buildManifest(base));
  assert.equal(merged.debts[0].payments.length, 0);
  assert.deepEqual(ids(merged), ["l1"]);
});

test("a split saved on one device and a new person on the other both survive", () => {
  const base = make([tx("t1")]);
  const phone = make([tx("t1"), tx("s1", 165.84)], {
    debts: [{ id: "d1", person: "Kirby", direction: "owed", amount: 71.42, note: "Grab", created: 1, payments: [], splitId: "sp1" }],
    splits: [{ id: "sp1", title: "Grab", total: 165.84, myShare: 94.42, date: 1, people: [{ name: "Kirby", share: 71.42, debtId: "d1" }], txIds: ["s1"] }],
  });
  const laptop = make([tx("t1")], { people: [{ id: "pr1", name: "Jomar" }] });
  const merged = mergeStates(phone, laptop, buildManifest(base));
  assert.equal(merged.splits.length, 1);
  assert.equal(merged.debts.length, 1);
  assert.equal(merged.people?.length, 1);
  assert.ok(merged.txs.some((t) => t.id === "s1"));
});

test("merging identical data changes nothing", () => {
  const s = make([tx("t1"), tx("t2")]);
  assert.equal(JSON.stringify(mergeStates(s, structuredClone(s), buildManifest(s))), JSON.stringify(s));
});

test("shrinks: flags a sync that would drop a big share of the data, not small deletions or growth", () => {
  const many = (n: number) => make(Array.from({ length: n }, (_, i) => tx(`t${i}`)));
  assert.equal(shrinks(many(100), many(10)), true); // old copy replacing a full one
  assert.equal(shrinks(many(100), many(60)), true);
  assert.equal(shrinks(many(100), many(95)), false); // a few deleted elsewhere
  assert.equal(shrinks(many(3), many(0)), false); // too small to matter
  assert.equal(shrinks(many(10), many(100)), false); // growth
  const two = normalize({ accounts: [{ id: "a1", name: "A", opening: 0, kind: "cash", color: "#000" }, { id: "a2", name: "B", opening: 0, kind: "cash", color: "#000" }], txs: [] })!;
  assert.equal(shrinks(two, make([])), true); // half the accounts gone
});
