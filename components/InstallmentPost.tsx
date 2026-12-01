"use client";

import { FormEvent, useState } from "react";
import type { Ctx } from "@/lib/ui";
import type { Installment } from "@/lib/types";
import { activeAccounts, baseCurrency } from "@/lib/stats";
import { billAmount, postPreview } from "@/lib/instpost";
import { dueDate } from "@/lib/installments";
import { creditInfo, statementForCharge } from "@/lib/cards";
import { convert, defaultFx, roundIn } from "@/lib/currency";
import { fmtIn, shortDate } from "@/lib/format";
import { Modal } from "./Sheet";
import MoneyInput from "./MoneyInput";

/**
 * "Post bill": the bank billed this month's installment. Pick the account you paid it from and Kwenta records the payment
 * (a transfer to the card) along with the month's interest, so the card and the account both match. If you'd rather pay later
 * from the card's Pay screen, you can post the bill without a payment.
 */
export default function InstallmentPost({ ctx, plan, onClose }: { ctx: Ctx; plan: Installment; onClose: () => void }) {
  const { k, toast } = ctx;
  const { state } = k;
  const card = state.accounts.find((a) => a.id === plan.acc);
  const cur = card?.currency || baseCurrency(state);
  const n = plan.paid + 1;
  // Any account you could pay from; one in another currency gets its own "leaves this account" amount.
  // Other credit cards count too (the payment goes on that card), listed after your debit accounts.
  const sources = activeAccounts(state)
    .filter((a) => a.kind !== "locked" && a.id !== plan.acc)
    .sort((a, b) => Number(a.kind === "credit") - Number(b.kind === "credit"));
  const lastFrom = [...state.txs]
    .sort((a, b) => b.date - a.date)
    .find((t) => t.type === "transfer" && t.to === plan.acc && sources.some((s) => s.id === t.acc))?.acc;
  const [from, setFrom] = useState(lastFrom ?? sources.find((s) => s.id === state.defAcc)?.id ?? sources[0]?.id ?? "");
  const [amount, setAmount] = useState(String(billAmount(plan)));
  const value = parseFloat(amount) || 0;
  const src = sources.find((a) => a.id === from);
  const srcCur = src?.currency || baseCurrency(state);
  const cross = !!src && srcCur !== cur;
  // What leaves the account: the bill converted at your saved rate, unless you typed what your wallet really took.
  const [taken, setTaken] = useState("");
  const suggested = cross ? roundIn(convert(value, cur, srcCur, state.fx ?? defaultFx()), srcCur) : value;
  const debit = cross ? (taken !== "" ? parseFloat(taken) || 0 : suggested) : value;
  const pv = postPreview(state, plan, value, from || undefined, debit);
  // When you paid it: it decides which statement a card payment lands on (a day after the cut-off goes on the next one).
  const todayStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const [day, setDay] = useState(todayStr);
  const when = (() => {
    const [y, m, d] = (day || todayStr).split("-").map(Number);
    const now = new Date();
    return new Date(y, m - 1, d, now.getHours(), now.getMinutes()).getTime();
  })();

  if (!card || !pv) return null;
  const onCard = pv.source?.acc.kind === "credit";
  const low = !!pv.source && !onCard && pv.source.after < 0;
  const room = pv.source && onCard ? creditInfo(state, pv.source.acc) : null;
  const overLimit = !!room && room.limit > 0 && debit > room.available + 0.005;
  const stmt = onCard && src ? statementForCharge(src, when) : null;
  const short = (ts: number) => new Date(ts).toLocaleDateString("en-PH", { month: "short", day: "numeric" });

  function post(e?: FormEvent) {
    e?.preventDefault();
    if (!(value > 0) || !from || !(debit > 0)) return;
    k.postInstallment(plan.id, { payFrom: from, amount: value, fromAmount: cross ? debit : undefined, date: when });
    toast(`Bill ${n}/${plan.months} posted · paid ${fmtIn(cross ? debit : value, cross ? srcCur : cur)} from ${pv!.source?.acc.name ?? "your account"}`);
    onClose();
  }

  function postOnly() {
    k.postInstallment(plan.id);
    toast(`Bill ${n}/${plan.months} posted${pv!.interest > 0 ? ` · ${fmtIn(pv!.interest, cur)} interest added to ${card!.name}` : ""}. No payment recorded.`);
    onClose();
  }

  return (
    <Modal title={`Post bill ${n}/${plan.months}`} onClose={onClose}>
      <form className="form" onSubmit={post}>
        <div>
          <b>{plan.name}</b>
          <div className="sub">
            {card.name} · due {shortDate(dueDate(plan.start, plan.paid))}
          </div>
        </div>

        <div>
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            How much did you pay?
          </div>
          <MoneyInput value={amount} onChange={setAmount} placeholder="0" currency={cur} required />
          <p className="hint" style={{ marginTop: 4 }}>
            Worked out from the plan{pv.interest > 0 ? ` (includes ${fmtIn(pv.interest, cur)} interest)` : ""}. Change it if your bank billed a different amount.
          </p>
        </div>

        {sources.length > 0 ? (
          <div>
            <div className="eyebrow" style={{ marginBottom: 8 }}>
              Paid from
            </div>
            <div className="chips wrap" role="radiogroup" aria-label="Paid from">
              {sources.map((a) => (
                <button key={a.id} type="button" role="radio" aria-checked={from === a.id} className="chip" onClick={() => { setFrom(a.id); setTaken(""); }}>
                  {a.name}
                  {a.kind === "credit" ? " (card)" : ""}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="sub">You have no account to pay from yet. You can still post the bill below.</p>
        )}

        {cross && (
          <div>
            <div className="eyebrow" style={{ marginBottom: 8 }}>
              Amount taken from {src!.name} ({srcCur})
            </div>
            <MoneyInput value={taken !== "" ? taken : String(suggested)} onChange={setTaken} placeholder="0" currency={srcCur} aria-label={`Amount taken from ${src!.name} in ${srcCur}`} />
            <p className="hint" style={{ marginTop: 4 }}>
              1 {cur} ≈ {fmtIn(convert(1, cur, srcCur, state.fx ?? defaultFx()), srcCur, true)} at your saved rate. Change it to what your wallet really took.
            </p>
          </div>
        )}

        <label>
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            Date paid
          </div>
          <input type="date" value={day} max={todayStr} required onChange={(e) => setDay(e.target.value)} />
        </label>

        <div className="card" role="status" aria-label="What this will change" style={{ margin: 0, padding: "8px 12px" }}>
          {pv.source && (
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: "0.86rem", padding: "3px 0" }}>
              <span>
                {onCard ? "Charged to" : "From"} <b>{pv.source.acc.name}</b>
                {onCard ? " (owed)" : ""}
              </span>
              <span className={low ? "warnt" : undefined}>
                {fmtIn(pv.source.before, srcCur)} → <b>{fmtIn(pv.source.after, srcCur)}</b>
              </span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: "0.86rem", padding: "3px 0" }}>
            <span>
              <b>{card.name}</b> (owed)
            </span>
            <span>
              {fmtIn(pv.card.before, cur)} → <b>{fmtIn(pv.card.after, cur)}</b>
            </span>
          </div>
          {low && (
            <p className="warnt" style={{ margin: "4px 0 0", fontSize: "0.82rem" }}>
              This takes {pv.source!.acc.name} below zero. Check you picked the account you really paid from.
            </p>
          )}
          {stmt && (
            <p className="sub" style={{ margin: "4px 0 0" }}>
              On {pv.source!.acc.name}’s {short(stmt.statementDate)} statement, due <b>{short(stmt.dueDate)}</b>. Nothing leaves your accounts until then.
            </p>
          )}
          {overLimit && room && (
            <p className="warnt" style={{ margin: "4px 0 0", fontSize: "0.82rem" }}>
              That’s more than {pv.source!.acc.name} has left on its limit ({fmtIn(Math.max(0, room.available), srcCur)} available).
            </p>
          )}
        </div>

        <button className="btn wide" type="submit" disabled={!(value > 0) || !from || !(debit > 0)}>
          {value > 0 && from ? `Post bill and pay ${fmtIn(value, cur)}` : "Post bill and pay"}
        </button>
        <div>
          <button type="button" className="link" onClick={postOnly}>
            Post without recording a payment
          </button>
          <p className="hint" style={{ marginTop: 4 }}>
            The month’s interest is still added to the card, but no account changes. Record the payment later from the card’s Pay screen so its balance stays right.
          </p>
        </div>
      </form>
    </Modal>
  );
}
