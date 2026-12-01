import type { Account, Installment, State } from "./types";
import { quote } from "./installments";
import { shownBalance } from "./reconcile";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The interest Kwenta adds to the card when this plan's bill is posted (same figure the store logs). */
export const billInterest = (p: Pick<Installment, "principal" | "rate">) => Math.round(p.principal * p.rate) / 100;

/**
 * What you pay the bank for the next bill: principal share plus interest. The last bill is adjusted by a few centavos so
 * the plan clears the card to exactly zero (the monthly figure is rounded, so months × monthly can drift).
 */
export function billAmount(p: Pick<Installment, "principal" | "rate" | "months" | "paid">): number {
  const q = quote(p.principal, p.rate, p.months);
  if (p.paid + 1 < p.months) return q.monthly;
  const interest = billInterest(p);
  const before = r2(q.monthly * (p.months - 1));
  return Math.max(0, r2(p.principal + interest * p.months - before));
}

export interface PostPreview {
  card: { acc: Account; before: number; after: number };
  /** The account the payment comes out of, if one is chosen. */
  source?: { acc: Account; before: number; after: number };
  interest: number;
}

/**
 * Before and after for posting a bill and paying it: the card gets this month's interest (what you owe goes up), then the
 * payment brings it down; the source account goes down by the payment. `amount` is in the card's currency. When the source is in
 * another currency, `debit` is what leaves it, in the source's own currency (defaults to `amount`). The source can be another
 * credit card: it then owes more instead of having less.
 */
export function postPreview(state: State, p: Installment, amount: number, fromId?: string, debit?: number): PostPreview | null {
  const card = state.accounts.find((a) => a.id === p.acc);
  if (!card) return null;
  const interest = billInterest(p);
  const before = shownBalance(state, card);
  const out: PostPreview = { card: { acc: card, before, after: r2(before + interest - (fromId ? amount : 0)) }, interest };
  const src = fromId ? state.accounts.find((a) => a.id === fromId) : undefined;
  if (src) {
    const sb = shownBalance(state, src);
    // A card shows what you owe, so paying with it raises that; any other account goes down.
    const d = debit ?? amount;
    out.source = { acc: src, before: sb, after: r2(src.kind === "credit" ? sb + d : sb - d) };
  }
  return out;
}
