"use client";

import { useMemo, useState } from "react";
import type { Ctx } from "@/lib/ui";
import { baseCurrency } from "@/lib/stats";
import { monthEvents, monthTotals, type CalEvent } from "@/lib/calendar";
import { fmtIn } from "@/lib/format";
import Icon from "./Icon";

const KIND_LABEL: Record<CalEvent["kind"], string> = { bill: "Bill", income: "Income", installment: "Installment", card: "Card due", debt: "Debt" };
const WEEK = ["S", "M", "T", "W", "T", "F", "S"];

/** A month at a glance: which days have bills, income, installments, card due dates and debts. Tap a day to see them. */
export default function BillCalendar({ ctx }: { ctx: Ctx }) {
  const { state } = ctx.k;
  const today = new Date();
  const [ym, setYm] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [sel, setSel] = useState<number | null>(today.getDate());
  const events = useMemo(() => monthEvents(state, ym.y, ym.m), [state, ym.y, ym.m]);
  const totals = monthTotals(events);
  const base = baseCurrency(state);
  const first = new Date(ym.y, ym.m, 1).getDay();
  const isNow = ym.y === today.getFullYear() && ym.m === today.getMonth();
  const title = new Date(ym.y, ym.m, 1).toLocaleDateString("en-PH", { month: "long", year: "numeric" });
  const money = (e: CalEvent) => (e.amount === undefined ? "amount set at the statement" : fmtIn(e.amount, e.currency || base));

  function go(delta: number) {
    const d = new Date(ym.y, ym.m + delta, 1);
    setYm({ y: d.getFullYear(), m: d.getMonth() });
    setSel(d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() ? today.getDate() : null);
  }

  const picked = sel ? events[sel - 1] ?? [] : [];

  return (
    <div className="card billcal" aria-label="Bill calendar">
      <div className="calhead">
        <button className="x" aria-label="Previous month" onClick={() => go(-1)}>
          <Icon name="back" size={18} />
        </button>
        <b>{title}</b>
        <button className="x" aria-label="Next month" onClick={() => go(1)}>
          <Icon name="chevron" size={18} />
        </button>
      </div>
      <div className="calgrid" role="group" aria-label={title}>
        {WEEK.map((w, i) => (
          <span key={i} className="calwd" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: first }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {events.map((list, i) => {
          const day = i + 1;
          const kinds = [...new Set(list.map((e) => e.kind))];
          const label = `${new Date(ym.y, ym.m, day).toLocaleDateString("en-PH", { month: "long", day: "numeric" })}: ${list.length ? list.map((e) => `${e.label}${e.done ? " (done)" : ""}`).join(", ") : "nothing due"}`;
          return (
            <button key={day} type="button" className={`calday${isNow && day === today.getDate() ? " today" : ""}${sel === day ? " sel" : ""}`} aria-pressed={sel === day} aria-label={label} onClick={() => setSel(sel === day ? null : day)}>
              <span>{day}</span>
              <span className="caldots" aria-hidden="true">
                {kinds.slice(0, 4).map((k) => (
                  <i key={k} className={`d-${k}${list.filter((e) => e.kind === k).every((e) => e.done) ? " done" : ""}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="callegend" aria-hidden="true">
        {(Object.keys(KIND_LABEL) as CalEvent["kind"][]).map((k) => (
          <span key={k}>
            <i className={`d-${k}`} /> {KIND_LABEL[k]}
          </span>
        ))}
      </div>
      {sel && (
        <div className="calpick" aria-live="polite">
          {picked.length === 0 ? (
            <p className="sub">Nothing due on {new Date(ym.y, ym.m, sel).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}.</p>
          ) : (
            picked.map((e, i) => (
              <div key={i} className="calev">
                <i className={`d-${e.kind}`} aria-hidden="true" />
                <span className="calname">
                  {e.label}
                  <small>{KIND_LABEL[e.kind]}{e.done ? " · done" : ""}</small>
                </span>
                <span className={`num ${e.kind === "income" ? "in" : ""}`}>{money(e)}</span>
              </div>
            ))
          )}
        </div>
      )}
      {(totals.out > 0 || totals.in > 0) && (
        <p className="sub calsum">
          Still to go out {fmtIn(totals.out, base)}
          {totals.in > 0 ? ` · still to come in ${fmtIn(totals.in, base)}` : ""}
          <small> (amounts in other currencies are added as they are)</small>
        </p>
      )}
    </div>
  );
}
