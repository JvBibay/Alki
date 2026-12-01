import type { State } from "./types";
import { paidAmount } from "./bills";
import { cardCycle, hasCycle } from "./cards";
import { debtLeft, isSettled } from "./debts";
import { dueDate, quote } from "./installments";

/** One thing happening on a day of the month calendar. */
export interface CalEvent {
  kind: "bill" | "income" | "installment" | "card" | "debt";
  label: string;
  /** In the account's (or the main) currency; absent when it isn't known yet (a card's next statement). */
  amount?: number;
  /** Currency code of `amount`, when it isn't the main currency. */
  currency?: string;
  /** Already paid or received for this month. */
  done?: boolean;
}

const clamp = (y: number, m: number, day: number) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate())).getDate();

/**
 * Everything due in month `m` (0-based) of year `y`, grouped by day (index 0 = the 1st): your bills and income,
 * installment payments still to post, credit card due dates, and debts with a due date. Past months show bills
 * as paid or not, and installments only while they are still unposted.
 */
export function monthEvents(state: State, y: number, m: number, now = Date.now()): CalEvent[][] {
  const days = new Date(y, m + 1, 0).getDate();
  const out: CalEvent[][] = Array.from({ length: days }, () => []);
  const put = (day: number, e: CalEvent) => out[day - 1].push(e);
  const key = `${y}-${m}`;
  const cur = (accId: string) => state.accounts.find((a) => a.id === accId)?.currency;

  for (const p of state.planned) {
    const done = p.done.includes(key);
    put(clamp(y, m, p.day), {
      kind: p.type === "income" ? "income" : "bill",
      label: p.name,
      amount: done ? paidAmount(p, key) : p.amount,
      currency: cur(p.acc),
      done,
    });
  }

  for (const p of state.installments ?? []) {
    for (let i = p.paid; i < p.months; i++) {
      const d = dueDate(p.start, i);
      if (d.getFullYear() === y && d.getMonth() === m) {
        const monthly = quote(p.principal, p.rate, p.months).monthly;
        put(d.getDate(), { kind: "installment", label: `${p.name} (${i + 1} of ${p.months})`, amount: monthly, currency: cur(p.acc) });
      }
    }
  }

  for (const a of state.accounts) {
    if (a.kind !== "credit" || a.archived || !hasCycle(a)) continue;
    const day = clamp(y, m, a.dueDay!);
    const c = cardCycle(state, a, now);
    // The amount is only known for the statement that is currently due.
    const due = c ? new Date(c.dueDate) : null;
    const known = !!c && !!due && due.getFullYear() === y && due.getMonth() === m && due.getDate() === day;
    put(day, {
      kind: "card",
      label: `${a.name} due`,
      amount: known ? (c!.left > 0 ? c!.left : c!.statementBalance) : undefined,
      currency: a.currency,
      done: known ? c!.left <= 0 : undefined,
    });
  }

  for (const d of state.debts ?? []) {
    if (!d.due || isSettled(d)) continue;
    const due = new Date(d.due);
    if (due.getFullYear() === y && due.getMonth() === m) {
      put(due.getDate(), { kind: "debt", label: d.direction === "owe" ? `You owe ${d.person}` : `${d.person} owes you`, amount: debtLeft(d) });
    }
  }

  return out;
}

/** Totals for the month: bills and installments and card statements going out, income coming in. Known amounts only, in each item's own currency. */
export function monthTotals(events: CalEvent[][]) {
  let out = 0;
  let inn = 0;
  for (const day of events)
    for (const e of day) {
      if (e.amount === undefined || e.done) continue;
      if (e.kind === "income") inn += e.amount;
      else if (e.kind !== "debt") out += e.amount;
    }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { out: r(out), in: r(inn) };
}
