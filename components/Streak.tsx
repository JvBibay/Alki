"use client";

import type { Ctx } from "@/lib/ui";
import { badges, CATEGORIES, TIERS, TIER_LABEL } from "@/lib/badges";
import AlkiCloset from "./AlkiCloset";
import { DAY, startOfDay, streak } from "@/lib/stats";
import Sheet from "./Sheet";
import BadgeCoin from "./BadgeCoin";
import Fire from "./Fire";

/** Streak lengths worth aiming for. */
const MILESTONES = [3, 7, 14, 30, 60, 100, 200, 365];

export default function Streak({ ctx }: { ctx: Ctx }) {
  const { k, close } = ctx;
  const { state } = k;
  const st = streak(state.txs);
  const list = badges(state);
  const earned = list.filter((b) => b.earned);
  const locked = list.filter((b) => !b.earned).sort((a, b) => b.progress - a.progress);
  const nextBadge = locked[0];

  const logged = new Set(state.txs.filter((t) => !t.auto).map((t) => startOfDay(t.date)));
  const today = startOfDay(Date.now());
  // Four weeks as a calendar, Sunday to Saturday, ending with this week.
  const weekStart = today - new Date(today).getDay() * DAY;
  const cells = Array.from({ length: 28 }, (_, i) => weekStart - 21 * DAY + i * DAY);
  const loggedInGrid = cells.filter((d) => d <= today && logged.has(d)).length;
  const daysSoFar = cells.filter((d) => d <= today).length;

  const target = MILESTONES.find((m) => m > st.count) ?? st.count + 1;
  const away = target - st.count;
  const atRisk = st.count > 0 && !st.loggedToday;

  return (
    <Sheet title="Streaks & rewards" onClose={close}>
      <div className="streakhero2 card">
        <div className="sh-top">
          <div className="flame" aria-hidden="true">
            <Fire size={72} lit={st.count > 0} sparks />
          </div>
          <div className="sh-num">
            <div className="big num">{st.count}</div>
            <div className="sub">{st.count === 1 ? "day" : "days"} in a row</div>
          </div>
        </div>
        <p className={`sh-msg${atRisk ? " risk" : ""}`} role="status">
          {st.loggedToday ? "You’ve logged today. See you tomorrow!" : atRisk ? "Log anything today to keep your streak alive." : "Log something today to start a streak."}
        </p>
        <div className="sh-goal">
          <div className="sh-goalhead">
            <span>Next goal: {target} days</span>
            <b className="num">{away} to go</b>
          </div>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={st.count} aria-label={`Streak progress toward ${target} days`}>
            <i style={{ width: `${Math.min(100, (st.count / target) * 100)}%`, background: "var(--accent)" }} />
          </div>
        </div>
        <div className="sh-stats">
          <div>
            <b className="num">{st.best}</b>
            <small>Best streak</small>
          </div>
          <div>
            <b className="num">{st.totalDays}</b>
            <small>Days logged</small>
          </div>
          <div>
            <b className="num">
              {earned.length}/{list.length}
            </b>
            <small>Badges</small>
          </div>
        </div>
      </div>

      <div className="sectionhead">
        <h2>Last 4 weeks</h2>
        <span className="sub">
          {loggedInGrid} of {daysSoFar} days
        </span>
      </div>
      <div className="card streakcal" role="group" aria-label={`Days you logged in the last 4 weeks: ${loggedInGrid} of ${daysSoFar}`}>
        {["S", "M", "T", "W", "T", "F", "S"].map((w, i) => (
          <span key={i} className="wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((d) => {
          const future = d > today;
          const on = logged.has(d);
          return (
            <span
              key={d}
              className={`dc${on ? " on" : ""}${d === today ? " today" : ""}${future ? " future" : ""}`}
              title={new Date(d).toDateString()}
              aria-label={`${new Date(d).toDateString()}${on ? ", logged" : future ? "" : ", nothing logged"}`}
            >
              {new Date(d).getDate()}
            </span>
          );
        })}
      </div>

      {nextBadge && (
        <>
          <div className="sectionhead">
            <h2>Closest reward</h2>
          </div>
          <div className="card nextbadge">
            <span className="bico">
              <BadgeCoin icon={nextBadge.icon} tier={nextBadge.tier} size={56} />
            </span>
            <div className="main">
              <div className="t">{nextBadge.name}</div>
              <div className="s">{nextBadge.desc}</div>
              <div className="bar" aria-hidden="true">
                <i style={{ width: `${nextBadge.progress * 100}%`, background: "var(--accent)" }} />
              </div>
              <div className="s num">
                {nextBadge.cur} of {nextBadge.need}
              </div>
            </div>
          </div>
        </>
      )}

      <div className="sectionhead">
        <h2>Badges</h2>
        <span className="sub">
          {earned.length} of {list.length} earned
        </span>
      </div>
      {CATEGORIES.map((c) => {
        const mine = list.filter((b) => b.cat === c.id).sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
        const got = mine.filter((b) => b.earned);
        const next = mine.find((b) => !b.earned);
        const top = got[got.length - 1];
        return (
          <section className="card badgecat" key={c.id} aria-label={`${c.name} badges`}>
            <div className="bc-head">
              <span className="bico">
                <BadgeCoin icon={c.icon} tier={top?.tier ?? "bronze"} size={44} />
              </span>
              <div className="main">
                <div className="t">{c.name}</div>
                <div className="s">{top ? `${TIER_LABEL[top.tier]} · ${top.name}` : c.blurb}</div>
              </div>
              <span className="num sub">
                {got.length}/{mine.length}
              </span>
            </div>
            <div className="bc-ladder" role="list">
              {mine.map((b) => (
                <div key={b.id} role="listitem" className={`bc-step${b.earned ? " earned" : ""}`} title={`${TIER_LABEL[b.tier]}: ${b.desc}`}>
                  <span className="bico">
                    <BadgeCoin icon={b.icon} tier={b.tier} size={46} />
                  </span>
                  <b>{TIER_LABEL[b.tier]}</b>
                  <small>{b.earned ? "Earned" : b.desc.replace(/^(Reach|Log|Set|Create|Add) /, "")}</small>
                </div>
              ))}
            </div>
            {next ? (
              <div className="bc-next">
                <div className="bc-nexthead">
                  <span>
                    Next: {TIER_LABEL[next.tier]} · {next.name}
                  </span>
                  <b className="num">
                    {next.cur.toLocaleString()} / {next.need.toLocaleString()}
                  </b>
                </div>
                <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={next.need} aria-valuenow={next.cur} aria-label={`${c.name}: progress to ${TIER_LABEL[next.tier]}`}>
                  <i style={{ width: `${next.progress * 100}%`, background: "var(--accent)" }} />
                </div>
              </div>
            ) : (
              <p className="hint bc-done">All {mine.length} earned. Nicely done!</p>
            )}
          </section>
        );
      })}

      <h2>Alki’s closet</h2>
      <AlkiCloset ctx={ctx} />
    </Sheet>
  );
}
