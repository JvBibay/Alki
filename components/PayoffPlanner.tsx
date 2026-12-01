"use client";

import { useState } from "react";
import { fmtIn } from "@/lib/format";
import { payoffPlan, paymentToClearIn } from "@/lib/payoff";
import MoneyInput from "./MoneyInput";

const GOALS = [3, 6, 12, 24];

/**
 * "How long will this take?": what happens if you pay a fixed amount each month (months, interest), and what
 * to pay each month to be done by a target. Estimates only: the interest rate is yours to set (cards charge up
 * to 3% a month), and banks work interest out daily.
 */
export default function PayoffPlanner({ owed, cur, suggested }: { owed: number; cur: string; suggested: number }) {
  const [pay, setPay] = useState(suggested > 0 && suggested < owed ? String(suggested) : "");
  const [rate, setRate] = useState("3");
  const r = Math.min(10, Math.max(0, parseFloat(rate) || 0));
  const value = parseFloat(pay) || 0;
  const plan = value > 0 ? payoffPlan(owed, r, value) : null;

  return (
    <details className="moreopt payoff">
      <summary>How long to pay it off?</summary>
      <div className="form" style={{ marginTop: 8 }}>
        <label>
          <div className="eyebrow" style={{ marginBottom: 6 }}>
            If I pay this every month
          </div>
          <MoneyInput value={pay} onChange={setPay} placeholder="0" currency={cur} />
        </label>
        <label>
          <div className="eyebrow" style={{ marginBottom: 6 }}>
            Interest a month (%)
          </div>
          <input type="number" inputMode="decimal" min="0" max="10" step="0.1" value={rate} onChange={(e) => setRate(e.target.value)} aria-label="Interest a month in percent" />
        </label>

        {plan && (
          <div className="card" role="status" style={{ margin: 0, padding: "10px 12px" }}>
            {plan.neverPaysOff ? (
              <p className="warnt">
                That doesn’t cover the interest (about {fmtIn(Math.round(owed * r) / 100, cur)} a month), so what you owe keeps growing. Pay more than that to make progress.
              </p>
            ) : (
              <>
                <p>
                  Paid off in <b>{plan.months} month{plan.months === 1 ? "" : "s"}</b>, with about <b>{fmtIn(plan.totalInterest, cur)}</b> interest.
                </p>
                <p className="sub">Total paid: {fmtIn(plan.totalPaid, cur)}</p>
              </>
            )}
          </div>
        )}

        <div>
          <div className="eyebrow" style={{ marginBottom: 6 }}>
            Or: finish in
          </div>
          <div className="payoffgoals">
            {GOALS.map((m) => {
              const need = paymentToClearIn(owed, r, m);
              return (
                <button key={m} type="button" className="chip" onClick={() => setPay(String(need))} aria-label={`Finish in ${m} months: pay ${fmtIn(need, cur)} a month`}>
                  {m} mo · {fmtIn(need, cur)}/mo
                </button>
              );
            })}
          </div>
        </div>
        <p className="hint" style={{ margin: 0 }}>An estimate. Your bank’s statement has the real interest and minimum.</p>
      </div>
    </details>
  );
}
