"use client";

import { useState } from "react";
import type { Ctx } from "@/lib/ui";
import { equalShares } from "@/lib/debts";
import { findProfile, peopleSummary, personKey } from "@/lib/people";
import { fmt } from "@/lib/format";
import { PersonAvatar } from "./People";
import MoneyInput from "./MoneyInput";

/** The state behind "who am I splitting with, and who pays how much" (shared by Add expense and Split a bill). */
export function useSplitState(ctx: Ctx, totalNum: number) {
  const [names, setNames] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [includeMe, setIncludeMe] = useState(true);
  const [mode, setMode] = useState<"equal" | "custom">("equal");
  const [custom, setCustom] = useState<Record<string, string>>({});

  const eq = equalShares(totalNum, names.length, includeMe);
  const shares = mode === "equal" ? names.map((n, i) => ({ name: n, share: eq.each[i] ?? 0 })) : names.map((n) => ({ name: n, share: parseFloat(custom[n] ?? "") || 0 }));
  const friendsTotal = shares.reduce((s, p) => s + p.share, 0);
  const myShare = mode === "equal" ? eq.mine : Math.max(0, Math.round((totalNum - friendsTotal) * 100) / 100);
  const overBy = mode === "custom" ? Math.round((friendsTotal - totalNum) * 100) / 100 : 0;

  function addName() {
    const parts = draft
      .split(",")
      .map((x) => x.trim())
      .filter((x) => x && !names.some((n) => personKey(n) === personKey(x)));
    if (parts.length) setNames([...names, ...parts]);
    setDraft("");
  }

  return {
    ctx,
    names,
    setNames,
    draft,
    setDraft,
    includeMe,
    setIncludeMe,
    mode,
    setMode,
    custom,
    setCustom,
    shares,
    friendsTotal,
    myShare,
    overBy,
    addName,
    /** Enough to save: someone to split with, a total, and friends' shares that fit within it. */
    ready: names.length > 0 && totalNum > 0 && overBy <= 0,
    totalNum,
  };
}
export type SplitState = ReturnType<typeof useSplitState>;

/** Everyone you know as tappable avatars (multi or single pick), plus a field for someone new. No browser dropdown. */
export function PeoplePicker({ ctx, selected, onChange, single = false, placeholder = "Someone new? Type a name" }: { ctx: Ctx; selected: string[]; onChange: (names: string[]) => void; single?: boolean; placeholder?: string }) {
  const { k } = ctx;
  const [draft, setDraft] = useState("");
  const everyone = peopleSummary(k.state);
  const knownKeys = new Set(everyone.map((p) => p.key));
  const picked = new Set(selected.map(personKey));
  // People typed in this session who aren't saved yet still show as tiles.
  const extra = selected.filter((n) => !knownKeys.has(personKey(n)));
  const tiles = [
    ...extra.map((n) => ({ key: personKey(n), name: n, emoji: findProfile(k.state, n)?.emoji, color: findProfile(k.state, n)?.color, label: undefined as string | undefined })),
    ...everyone.map((p) => ({ key: p.key, name: p.name, emoji: p.profile?.emoji, color: p.color, label: p.label })),
  ];

  function toggle(name: string) {
    const on = picked.has(personKey(name));
    if (single) onChange(on ? [] : [name]);
    else onChange(on ? selected.filter((x) => personKey(x) !== personKey(name)) : [...selected, name]);
  }
  function addNew() {
    const parts = draft
      .split(",")
      .map((x) => x.trim())
      .filter((x) => x && !picked.has(personKey(x)));
    if (parts.length) onChange(single ? [parts[0]] : [...selected, ...parts]);
    setDraft("");
  }

  return (
    <div className="ppicker">
      {tiles.length > 0 && (
        <div className="pgrid" role="group" aria-label="People">
          {tiles.map((p) => {
            const on = picked.has(p.key);
            return (
              <button type="button" key={p.key} className={`qperson${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(p.name)}>
                <span className="pavwrap">
                  <PersonAvatar name={p.name} emoji={p.emoji} color={p.color} label={p.label} size={44} />
                  {on && <span className="pcheck" aria-hidden="true">✓</span>}
                </span>
                <span>{p.name.split(" ").slice(0, 2).join(" ")}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="formrow pnew">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addNew();
            }
          }}
          placeholder={placeholder}
          aria-label="New person’s name"
          maxLength={40}
          style={{ flex: 1 }}
        />
        <button type="button" className="btn ghost sm" onClick={addNew} disabled={!draft.trim()}>
          Add
        </button>
      </div>
    </div>
  );
}

/** Pick the people, say whether you're in it, equal or custom shares, and see who owes what. */
export default function SplitFields({ s }: { s: SplitState }) {
  const { ctx } = s;
  return (
    <>
      <div>
        <div className="eyebrow" style={{ marginBottom: 6 }}>
          Split with{s.names.length > 0 ? ` · ${s.names.length} picked` : ""}
        </div>
        <PeoplePicker ctx={ctx} selected={s.names} onChange={s.setNames} />
      </div>
      <label className="check">
        <input type="checkbox" checked={s.includeMe} onChange={(e) => s.setIncludeMe(e.target.checked)} />
        <span>I’m part of the split too</span>
      </label>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={s.mode === "equal"} onClick={() => s.setMode("equal")}>
          Split equally
        </button>
        <button type="button" role="tab" aria-selected={s.mode === "custom"} onClick={() => s.setMode("custom")}>
          Custom amounts
        </button>
      </div>
      {s.names.length > 0 && s.totalNum > 0 && (
        <div className="quote">
          {s.includeMe && (
            <div className="frow">
              <span>Me</span>
              <b className="num">{fmt(s.myShare)}</b>
            </div>
          )}
          {s.shares.map((p) => (
            <div className="frow" key={p.name}>
              <span>{p.name}</span>
              {s.mode === "equal" ? (
                <b className="num">{fmt(p.share)}</b>
              ) : (
                <span style={{ width: 130 }}>
                  <MoneyInput value={s.custom[p.name] ?? ""} onChange={(v) => s.setCustom({ ...s.custom, [p.name]: v })} placeholder="0" className="budgetinput" />
                </span>
              )}
            </div>
          ))}
          {s.overBy > 0 && <p className="warnt">Friends’ shares are {fmt(s.overBy)} more than the total.</p>}
        </div>
      )}
    </>
  );
}
