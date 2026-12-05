import type { Account, Debt, Installment, Planned, State } from "./types";

/**
 * Three-way merge of two devices' data.
 *
 * Both devices started from the same last-synced copy (the "base"), then each changed it. We don't
 * keep the base itself, only a fingerprint of every item in it (a Manifest). That is enough to tell
 *  - "added on the other device"   (not in the base)       → keep it
 *  - "deleted on the other device" (in the base, now gone) → drop it, unless this side changed it since
 *  - "edited on one side only"                             → take the edited one
 *  - "edited on both sides"                                → this device's version wins
 * Without a base (first merge) nothing is treated as deleted, so nothing is ever lost.
 */

/** collection name → item key → fingerprint, as of the last sync. */
export type Manifest = Record<string, Record<string, string>>;

/** Stable JSON: object keys sorted, so the same data always gives the same text. */
function stable(v: unknown): string {
  if (v === undefined) return "u";
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(",")}}`;
}

/** cyrb53: a quick 53-bit string hash. Not for security, only for noticing a change. */
function hash(v: unknown): string {
  const s = stable(v);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** The collections that are lists of things with an id. */
const LISTS = ["accounts", "txs", "goals", "planned", "installments", "debts", "splits", "people"] as const;
type ListName = (typeof LISTS)[number];
/** Whole-value fields, each treated as one item. */
const BLOBS = ["fx", "defAcc", "photoKey"] as const;
/** Objects whose keys are the items. */
const RECORDS = ["budgets", "budgetPeriods", "settings"] as const;

type Item = { id: string };
const listOf = (s: State, name: ListName): Item[] => ((s[name] as unknown as Item[] | undefined) ?? []) as Item[];

function fingerprints<T>(items: Iterable<[string, T]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of items) out[k] = hash(v);
  return out;
}

/**
 * Whether replacing `before` with `after` would lose a suspicious amount of data: a quarter or more
 * of the transactions (at least 5), or any account when there are several. Automatic syncs refuse
 * to apply such a change on their own and ask the user instead.
 */
export function shrinks(before: State, after: State): boolean {
  const lostTxs = before.txs.length - after.txs.length;
  if (lostTxs >= 5 && lostTxs * 4 >= before.txs.length) return true;
  const lostAccounts = before.accounts.length - after.accounts.length;
  return before.accounts.length >= 2 && lostAccounts >= 1 && after.accounts.length * 2 <= before.accounts.length;
}

/** A fingerprint of every item in this data, to remember as the base for the next merge. */
export function buildManifest(s: State): Manifest {
  const m: Manifest = {};
  for (const name of LISTS) m[name] = fingerprints(listOf(s, name).map((x) => [x.id, x]));
  m.customCats = fingerprints((s.customCats ?? []).map((c) => [c.name, c]));
  m.blobs = fingerprints(BLOBS.map((k) => [k, s[k]]));
  for (const name of RECORDS) m[name] = fingerprints(Object.entries((s[name] as Record<string, unknown> | undefined) ?? {}));
  return m;
}

/** Merges two keyed sets of items. `merge` may refine the winner when both sides changed the same item. */
function mergeKeyed<T>(local: Map<string, T>, remote: Map<string, T>, base: Record<string, string> | undefined, both?: (l: T, r: T) => T): Map<string, T> {
  const out = new Map<string, T>();
  for (const [key, l] of local) {
    const r = remote.get(key);
    const b = base?.[key];
    if (r === undefined && !remote.has(key)) {
      // Only here. If it was in the base the other device deleted it, unless this side edited it since.
      if (b !== undefined && hash(l) === b) continue;
      out.set(key, l);
      continue;
    }
    const hl = hash(l);
    const hr = hash(r);
    if (hl === hr) out.set(key, l);
    else if (b !== undefined && hl === b) out.set(key, r as T); // only the other device edited it
    else if (b !== undefined && hr === b) out.set(key, l); // only this one did
    else out.set(key, both ? both(l, r as T) : l); // both did (or no base): this device wins
  }
  for (const [key, r] of remote) {
    if (local.has(key)) continue;
    const b = base?.[key];
    if (b !== undefined && hash(r) === b) continue; // this device deleted it
    out.set(key, r);
  }
  return out;
}

const byId = <T extends Item>(xs: T[]) => new Map(xs.map((x) => [x.id, x] as [string, T]));
const union = <T>(a: T[] | undefined, b: T[] | undefined): T[] => [...new Set([...(a ?? []), ...(b ?? [])])];

/** A debt both devices touched: keep the winner's fields, but never drop a payment either side recorded. */
function mergeDebt(l: Debt, r: Debt): Debt {
  const seen = new Set(l.payments.map((p) => p.id));
  return { ...l, payments: [...l.payments, ...r.payments.filter((p) => !seen.has(p.id))] };
}

function mergePlanned(l: Planned, r: Planned): Planned {
  const paid = { ...(r.paid ?? {}), ...(l.paid ?? {}) };
  return { ...l, done: union(l.done, r.done), paid: Object.keys(paid).length ? paid : undefined };
}

function mergeInstallment(l: Installment, r: Installment): Installment {
  const win = l.paid >= r.paid ? l : r;
  const interest = union(l.txIds?.interest, r.txIds?.interest);
  return { ...l, paid: win.paid, txIds: l.txIds || r.txIds ? { ...(r.txIds ?? {}), ...(l.txIds ?? {}), interest } : undefined };
}

function mergeAccount(l: Account, r: Account): Account {
  const m: Account = { ...l };
  const paidCycles = union(l.paidCycles, r.paidCycles);
  if (paidCycles.length) m.paidCycles = paidCycles;
  // Interest keeps moving forward; take whichever device has posted further, with its carry.
  if ((r.interestFrom ?? 0) > (l.interestFrom ?? 0)) {
    m.interestFrom = r.interestFrom;
    m.interestCarry = r.interestCarry;
  }
  if ((r.checkedAt ?? 0) > (l.checkedAt ?? 0)) m.checkedAt = r.checkedAt;
  return m;
}

/**
 * Combines this device's data with the cloud's. `base` is what both started from (null if unknown).
 * Nothing either device added is lost; an item deleted on one device stays deleted.
 */
export function mergeStates(local: State, remote: State, base: Manifest | null): State {
  const pick = <T extends Item>(name: ListName, both?: (l: T, r: T) => T): T[] => {
    const merged = mergeKeyed(byId(listOf(local, name) as T[]), byId(listOf(remote, name) as T[]), base?.[name], both);
    // This device's order first, then what only the other device had.
    const order = [...listOf(local, name), ...listOf(remote, name)].map((x) => x.id);
    return [...new Set(order)].map((id) => merged.get(id)).filter((x): x is T => x !== undefined);
  };

  const txs = pick<State["txs"][number]>("txs");
  const txIds = new Set(txs.map((t) => t.id));

  // A payment or paid-month whose entry was deleted on the other device must not come back.
  const debts = pick<Debt>("debts", mergeDebt).map((d) => {
    const payments = d.payments.filter((p) => !p.txId || txIds.has(p.txId));
    return payments.length === d.payments.length ? d : { ...d, payments };
  });
  const planned = pick<Planned>("planned", mergePlanned).map((p) => {
    if (!p.paid) return p;
    const gone = Object.keys(p.paid).filter((k) => !txIds.has(p.paid![k].txId));
    if (!gone.length) return p;
    const paid = { ...p.paid };
    for (const k of gone) delete paid[k];
    return { ...p, paid: Object.keys(paid).length ? paid : undefined, done: p.done.filter((k) => !gone.includes(k)) };
  });

  const customCats = [...mergeKeyed(new Map((local.customCats ?? []).map((c) => [c.name, c])), new Map((remote.customCats ?? []).map((c) => [c.name, c])), base?.customCats).values()];

  const blob = <K extends (typeof BLOBS)[number]>(k: K): State[K] => {
    const l = local[k];
    const r = remote[k];
    if (l === undefined) return r;
    if (r === undefined) return l;
    const b = base?.blobs?.[k];
    if (b !== undefined && hash(l) === b) return r; // untouched here: take the other device's
    return l;
  };

  const record = <T>(k: (typeof RECORDS)[number], l: Record<string, T> | undefined, r: Record<string, T> | undefined) =>
    Object.fromEntries(mergeKeyed(new Map(Object.entries(l ?? {})), new Map(Object.entries(r ?? {})), base?.[k]));

  const settings = record("settings", local.settings as unknown as Record<string, unknown>, remote.settings as unknown as Record<string, unknown>) as unknown as State["settings"];
  // Lists inside settings: keep both devices' notices and announced badges.
  const noticeIds = new Set<string>();
  const notices = [...(local.settings.notices ?? []), ...(remote.settings.notices ?? [])]
    .filter((n) => (noticeIds.has(n.id) ? false : (noticeIds.add(n.id), true)))
    .sort((a, b) => b.at - a.at)
    .slice(0, 50);
  if (notices.length) settings.notices = notices;
  const badgesSeen = union(local.settings.badgesSeen, remote.settings.badgesSeen);
  if (badgesSeen.length) settings.badgesSeen = badgesSeen;
  const alertsSeen = union(local.settings.alertsSeen, remote.settings.alertsSeen);
  if (alertsSeen.length) settings.alertsSeen = alertsSeen.slice(-200);

  const merged: State = {
    ...local,
    accounts: pick<Account>("accounts", mergeAccount),
    txs,
    budgets: record("budgets", local.budgets, remote.budgets),
    goals: pick("goals"),
    planned,
    installments: pick<Installment>("installments", mergeInstallment),
    debts,
    splits: pick("splits"),
    people: pick("people"),
    fx: blob("fx"),
    settings,
    defAcc: blob("defAcc"),
  };
  const periods = record("budgetPeriods", local.budgetPeriods, remote.budgetPeriods);
  if (Object.keys(periods).length || local.budgetPeriods) merged.budgetPeriods = periods as State["budgetPeriods"];
  else delete merged.budgetPeriods;
  if (!merged.people?.length && !local.people) delete merged.people;
  if (customCats.length || local.customCats) merged.customCats = customCats;
  else delete merged.customCats;
  const key = blob("photoKey");
  if (key) merged.photoKey = key;
  else delete merged.photoKey;

  // Don't leave the default account pointing at one that no longer exists.
  if (!merged.accounts.some((a) => a.id === merged.defAcc)) merged.defAcc = merged.accounts[0]?.id ?? merged.defAcc;
  return merged;
}
