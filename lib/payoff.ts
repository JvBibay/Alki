/**
 * Credit card payoff maths. Interest is charged each month on what is still owed (monthly rate in %),
 * then the payment comes off. These are estimates: banks work out interest daily from the statement,
 * so the real figures differ a little.
 */

export interface Payoff {
  /** Months until the balance reaches zero, or null when the payment never gets there. */
  months: number | null;
  /** Interest paid over those months (0 when it never pays off). */
  totalInterest: number;
  /** Everything paid, principal plus interest (0 when it never pays off). */
  totalPaid: number;
  /** The payment doesn't even cover the interest, so the balance only grows. */
  neverPaysOff: boolean;
}

const MAX_MONTHS = 600;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** What happens if you owe `balance` and pay `payment` every month at `monthlyRatePct` % interest a month. */
export function payoffPlan(balance: number, monthlyRatePct: number, payment: number): Payoff {
  const never: Payoff = { months: null, totalInterest: 0, totalPaid: 0, neverPaysOff: true };
  if (!(balance > 0)) return { months: 0, totalInterest: 0, totalPaid: 0, neverPaysOff: false };
  if (!(payment > 0)) return never;
  const rate = Math.max(0, monthlyRatePct) / 100;
  let owed = balance;
  let interest = 0;
  let paid = 0;
  for (let m = 1; m <= MAX_MONTHS; m++) {
    const charge = r2(owed * rate);
    owed = r2(owed + charge);
    interest = r2(interest + charge);
    const pay = Math.min(payment, owed);
    owed = r2(owed - pay);
    paid = r2(paid + pay);
    if (owed <= 0) return { months: m, totalInterest: interest, totalPaid: paid, neverPaysOff: false };
    // Once the balance is growing, it never comes back down.
    if (m === 1 && payment <= charge) return never;
  }
  return never;
}

/** The monthly payment that clears `balance` in exactly `months` months (rounded up to the centavo). */
export function paymentToClearIn(balance: number, monthlyRatePct: number, months: number): number {
  if (!(balance > 0) || !(months >= 1)) return 0;
  const n = Math.floor(months);
  const i = Math.max(0, monthlyRatePct) / 100;
  if (i === 0) return Math.ceil((balance / n) * 100) / 100;
  const p = (balance * i) / (1 - Math.pow(1 + i, -n));
  return Math.ceil(p * 100 - 1e-9) / 100;
}
