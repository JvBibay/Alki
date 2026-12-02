import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ConflictError, deleteSnapshot, listHistory, passphraseWorks, pullHistory, pullSnapshot, pushSnapshot, snapshotTime } from "./cloud";
import { setSupabaseForTests } from "./supabase";
import { freshState } from "./store";
import { balance } from "./stats";
import type { State } from "./types";

/** An in-memory stand-in for the `snapshots` table: one row per user, and updates match on updated_at like the real query. */
function fakeSupabase(userId: string | null = "u1") {
  const rows = new Map<string, { user_id: string; data: unknown; updated_at: string }>();
  let clock = 1_800_000_000_000;
  return {
    rows,
    auth: {
      getSession: async () => (userId ? { data: { session: { user: { id: userId } } }, error: null } : { data: { session: null }, error: null }),
    },
    history: [] as { id: number; user_id: string; data: unknown; saved_at: string }[],
    from(table: string) {
      if (table === "snapshot_history") {
        const rows = this.history;
        return {
          select: () => {
            const f: Record<string, unknown> = {};
            const q = {
              eq(k: string, v: unknown) {
                f[k] = v;
                return q;
              },
              order: () => q,
              limit: async () => ({ data: rows.filter((r) => r.user_id === f.user_id).sort((a, b) => b.saved_at.localeCompare(a.saved_at)), error: null }),
              maybeSingle: async () => ({ data: rows.find((r) => r.user_id === f.user_id && r.id === f.id) ?? null, error: null }),
            };
            return q;
          },
        };
      }
      return {
        insert(row: { user_id: string; data: unknown; updated_at: string }) {
          return {
            select: () => ({
              single: async () => {
                if (rows.has(row.user_id)) return { data: null, error: { code: "23505", message: "duplicate" } };
                const r = { ...row, updated_at: new Date(++clock).toISOString() };
                rows.set(row.user_id, r);
                return { data: { updated_at: r.updated_at }, error: null };
              },
            }),
          };
        },
        update(patch: { data: unknown }) {
          const f: Record<string, string> = {};
          const q = {
            eq(k: string, v: string) {
              f[k] = v;
              return q;
            },
            select: async () => {
              const r = rows.get(f.user_id);
              if (!r || r.updated_at !== f.updated_at) return { data: [], error: null };
              r.data = patch.data;
              r.updated_at = new Date(++clock).toISOString();
              return { data: [{ updated_at: r.updated_at }], error: null };
            },
          };
          return q;
        },
        select(cols: string) {
          return {
            eq: (_k: string, v: string) => ({
              maybeSingle: async () => {
                const r = rows.get(v);
                if (!r) return { data: null, error: null };
                return { data: cols.includes("data") ? { data: r.data, updated_at: r.updated_at } : { updated_at: r.updated_at }, error: null };
              },
            }),
          };
        },
        delete: () => ({
          eq: async (_k: string, v: string) => {
            rows.delete(v);
            return { error: null };
          },
        }),
      };
    },
  };
}

function money(): State {
  const s = freshState();
  s.accounts = [
    { id: "a1", name: "GCash", opening: 1000, kind: "ewallet", color: "#2563eb" },
    { id: "a2", name: "Card", opening: 0, kind: "credit", color: "#334155" },
  ];
  s.defAcc = "a1";
  s.txs = [
    { id: "t1", type: "expense", amount: 250.5, cat: "Food", note: "Lunch", acc: "a1", date: 1 },
    { id: "t2", type: "expense", amount: 99.99, cat: "Shopping", note: "Gadget", acc: "a2", date: 2 },
  ];
  return s;
}

beforeEach(() => setSupabaseForTests(null));

test("a pushed snapshot is ciphertext, and pulls back with the same balances", async () => {
  const sb = fakeSupabase();
  setSupabaseForTests(sb);
  const state = money();
  const at = await pushSnapshot(state, "correct horse", null);
  const stored = JSON.stringify(sb.rows.get("u1")!.data);
  assert.ok(!stored.includes("Lunch") && !stored.includes("GCash"), "the server must only hold ciphertext");
  const got = await pullSnapshot("correct horse");
  assert.equal(got.updatedAt, at);
  assert.equal(got.state.txs.length, 2);
  for (const a of state.accounts) assert.equal(balance(got.state, got.state.accounts.find((x) => x.id === a.id)!), balance(state, a));
});

test("a wrong passphrase is refused and never opens the backup", async () => {
  setSupabaseForTests(fakeSupabase());
  await pushSnapshot(money(), "right one", null);
  assert.equal(await passphraseWorks("right one"), true);
  assert.equal(await passphraseWorks("typo"), false);
  await assert.rejects(pullSnapshot("typo"), /Wrong sync passphrase/);
});

test("with no backup yet, any passphrase can start one and pulling says there is none", async () => {
  setSupabaseForTests(fakeSupabase());
  assert.equal(await passphraseWorks("anything"), true);
  assert.equal(await snapshotTime(), null);
  await assert.rejects(pullSnapshot("anything"), /no cloud backup/);
});

test("a save from a device that is behind raises a conflict and keeps the newer backup", async () => {
  setSupabaseForTests(fakeSupabase());
  const seenByBoth = await pushSnapshot(money(), "pw", null);
  const a = money();
  a.txs.push({ id: "t3", type: "expense", amount: 10, cat: "Food", note: "From A", acc: "a1", date: 3 });
  await pushSnapshot(a, "pw", seenByBoth); // device A saves first
  const b = money();
  b.txs.push({ id: "t4", type: "expense", amount: 20, cat: "Food", note: "From B", acc: "a1", date: 4 });
  await assert.rejects(pushSnapshot(b, "pw", seenByBoth), ConflictError); // device B still thinks the cloud is at seenByBoth
  const cloud = await pullSnapshot("pw");
  assert.ok(cloud.state.txs.some((t) => t.note === "From A"));
  assert.ok(!cloud.state.txs.some((t) => t.note === "From B"), "B must not have overwritten A");
});

test("a device that has never synced cannot overwrite an existing backup", async () => {
  setSupabaseForTests(fakeSupabase());
  await pushSnapshot(money(), "pw", null);
  await assert.rejects(pushSnapshot(freshState(), "pw", null), ConflictError);
});

test("keeping this device (force) overwrites, and the next normal save then works", async () => {
  setSupabaseForTests(fakeSupabase());
  await pushSnapshot(money(), "pw", null);
  const mine = money();
  mine.txs.push({ id: "t9", type: "income", amount: 500, cat: "Income", note: "Mine", acc: "a1", date: 9 });
  const at = await pushSnapshot(mine, "pw", "force");
  assert.ok((await pullSnapshot("pw")).state.txs.some((t) => t.note === "Mine"));
  await pushSnapshot(mine, "pw", at); // no conflict after forcing
});

test("saving needs a signed-in user, and deleting removes the backup", async () => {
  setSupabaseForTests(fakeSupabase(null));
  await assert.rejects(pushSnapshot(money(), "pw", null), /sign in/i);
  setSupabaseForTests(fakeSupabase());
  await pushSnapshot(money(), "pw", null);
  await deleteSnapshot();
  assert.equal(await snapshotTime(), null);
});

test("earlier backups: listed newest first, each opens with the passphrase, and a missing one is refused", async () => {
  const sb = fakeSupabase();
  setSupabaseForTests(sb);
  const full = money();
  await pushSnapshot(full, "pw", null);
  // What the database trigger does when the backup is overwritten: keep the replaced copy.
  const old = sb.rows.get("u1")!;
  sb.history.push({ id: 1, user_id: "u1", data: old.data, saved_at: "2026-12-01T10:00:00.000Z" });
  sb.history.push({ id: 2, user_id: "u2", data: old.data, saved_at: "2026-12-01T11:00:00.000Z" }); // someone else's
  const list = await listHistory();
  assert.deepEqual(list, [{ id: 1, savedAt: "2026-12-01T10:00:00.000Z" }]);
  const got = await pullHistory(1, "pw");
  assert.equal(got.state.txs.length, 2);
  assert.equal(got.updatedAt, "2026-12-01T10:00:00.000Z");
  await assert.rejects(pullHistory(1, "typo"), /Wrong sync passphrase/);
  await assert.rejects(pullHistory(2, "pw"), /isn’t available/); // not this user's
});
