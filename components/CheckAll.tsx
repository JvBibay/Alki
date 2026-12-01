"use client";

import { FormEvent, useState } from "react";
import type { Ctx } from "@/lib/ui";
import { activeAccounts, baseCurrency } from "@/lib/stats";
import { adjustmentFor, daysSinceChecked, staleAccounts } from "@/lib/reconcile";
import { fmtIn } from "@/lib/format";
import { Modal } from "./Sheet";
import MoneyInput from "./MoneyInput";
import BankLogo from "./BankLogo";

/**
 * Check several accounts against your bank in one go. Type what each real account shows; leave a row blank to skip it
 * (nothing is marked as checked unless you entered a balance). A matching balance just marks the account checked;
 * a different one is recorded as a "Balance adjustment", kept out of income and spending, like the single-account check.
 */
export default function CheckAll({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { k, toast } = ctx;
  const { state } = k;
  const [all, setAll] = useState(false);
  const [vals, setVals] = useState<Record<string, string>>({});
  const stale = new Set(staleAccounts(state).map((a) => a.id));
  const rows = activeAccounts(state).filter((a) => a.kind !== "locked" && (all || stale.has(a.id)));

  const parsed = rows.map((a) => {
    const raw = vals[a.id];
    const n = raw === undefined || raw === "" ? NaN : parseFloat(raw);
    const ok = Number.isFinite(n) && (a.kind !== "credit" || n >= 0);
    return { a, ok, ...adjustmentFor(state, a, ok ? n : 0), entered: ok };
  });
  const todo = parsed.filter((r) => r.entered);
  const changes = todo.filter((r) => r.diff !== 0);

  function save(e: FormEvent) {
    e.preventDefault();
    if (todo.length === 0) return;
    const now = Date.now();
    for (const r of todo) {
      k.updateAccount(r.a.id, { checkedAt: now });
      if (r.diff !== 0) k.addTx({ type: r.type, amount: Math.abs(r.diff), cat: "Adjustment", note: "Balance adjustment", acc: r.a.id, date: now });
    }
    toast(`Checked ${todo.length} account${todo.length === 1 ? "" : "s"}${changes.length ? ` · ${changes.length} adjusted` : " · all matched"}`);
    onClose();
  }

  return (
    <Modal title="Check your accounts" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="sub">
          Type what each real account shows in its own app. Leave one blank to skip it. Differences are saved as a “Balance adjustment”, which doesn’t count as income or spending.
        </p>
        {rows.length === 0 && <p className="sub">Every account was checked recently. Tick the box below to check them anyway.</p>}
        {parsed.map((r) => {
          const cur = r.a.currency || baseCurrency(state);
          const credit = r.a.kind === "credit";
          const d = daysSinceChecked(r.a);
          return (
            <div key={r.a.id} className="card" style={{ margin: 0, padding: "10px 12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <BankLogo account={r.a} size={32} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{r.a.name}</b>
                  <div className="sub">
                    {credit ? "Kwenta says you owe" : "Kwenta says"} {fmtIn(r.current, cur, true)} · {d === null ? "never checked" : d === 0 ? "checked today" : `checked ${d} day${d === 1 ? "" : "s"} ago`}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 8 }}>
                <MoneyInput aria-label={credit ? `What the bank says you owe on ${r.a.name}` : `What ${r.a.name} really has`} value={vals[r.a.id] ?? ""} onChange={(v) => setVals((x) => ({ ...x, [r.a.id]: v }))} currency={cur} placeholder={credit ? "What you really owe" : "What it really has"} />
              </div>
              {r.entered && (
                <p className="sub" role="status" style={{ marginTop: 6 }}>
                  {r.diff === 0 ? "Matches" : `Will adjust by ${r.diff > 0 ? "+" : "−"}${fmtIn(Math.abs(r.diff), cur, true)}`}
                </p>
              )}
            </div>
          );
        })}
        <label style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-start" }}>
          <input type="checkbox" style={{ width: "auto", flex: "none" }} checked={all} onChange={(e) => setAll(e.target.checked)} />
          <span>Include accounts I checked recently</span>
        </label>
        <button className="btn wide" type="submit" disabled={todo.length === 0}>
          {todo.length === 0 ? "Enter at least one balance" : `Save ${todo.length} account${todo.length === 1 ? "" : "s"}${changes.length ? ` (${changes.length} adjusted)` : ""}`}
        </button>
      </form>
    </Modal>
  );
}
