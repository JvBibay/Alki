import type { Notice, State } from "./types";
import type { Access } from "./plans";
import { trialEndingSoon, daysLeft } from "./plans";
import { budgetList } from "./budgets";
import { dueNotification, reminderPayload } from "./reminders";
import { staleAccounts } from "./reconcile";
import { startOfDay } from "./stats";
import { fmt } from "./format";

const DAY = 86_400_000;
export const MAX_ALERTS_SEEN = 200;
/** Never post more than this many at once, so a first run on old data doesn't bury the list. */
const MAX_PER_RUN = 6;

/**
 * Things worth telling you about that aren't badges: payments due or overdue, a budget that is nearly used or used up,
 * balances that haven't been checked in a while, a free trial about to end. Each has a stable id (including the day or
 * budget period it belongs to) so it is announced once, and again only when it comes round again.
 */
export function alertNotices(state: State, access: Access | null, now = Date.now()): Notice[] {
  const out: Notice[] = [];
  const mk = (id: string, icon: string, title: string, text: string, go: Notice["go"]): Notice => ({ id, kind: "alert", icon, title, text, at: now, read: false, go });
  const today = startOfDay(now);

  if (state.settings.reminders?.enabled) {
    const due = dueNotification(reminderPayload(state, now), today);
    if (due) out.push(mk(`due-${today}`, due.title.includes("overdue") ? "⚠️" : "🗓️", due.title.replace(/^Kwenta: /, "").replace(/ ⚠️$/, ""), due.body, "upcoming"));
  }

  for (const b of budgetList(state, now)) {
    if (b.limit <= 0) continue;
    if (b.pct >= 100) out.push(mk(`budget-over-${b.cat}-${b.from}`, "🚨", `${b.cat} budget used up`, `You’ve spent ${fmt(b.spent)} of ${fmt(b.limit)}.`, "budgets"));
    else if (b.pct >= 80) out.push(mk(`budget-near-${b.cat}-${b.from}`, "💸", `${b.cat} budget almost used`, `${fmt(b.left)} left of ${fmt(b.limit)}.`, "budgets"));
  }

  const stale = staleAccounts(state, 30, now);
  if (stale.length) {
    out.push(mk(`stale-${Math.floor(now / (14 * DAY))}`, "🧾", "Check your balances", `${stale.slice(0, 3).map((a) => a.name).join(", ")}${stale.length > 3 ? ` and ${stale.length - 3} more` : ""} haven’t been checked against the real balance in a while.`, "wallet"));
  }

  if (access && access.until && trialEndingSoon(access, now)) {
    out.push(mk(`trial-${access.until}`, "⏳", "Free trial ending", `Your trial ends in ${daysLeft(access.until, now)}. Choose a plan to keep everything open.`, "settings"));
  }

  return out.slice(0, MAX_PER_RUN);
}

/** The alerts not announced before, plus the updated list of announced ids (oldest dropped past the cap). */
export function freshAlerts(state: State, access: Access | null, now = Date.now()): { notices: Notice[]; seen: string[] } | null {
  const seen = state.settings.alertsSeen ?? [];
  const have = new Set(seen);
  const notices = alertNotices(state, access, now).filter((n) => !have.has(n.id));
  if (!notices.length) return null;
  return { notices, seen: [...seen, ...notices.map((n) => n.id)].slice(-MAX_ALERTS_SEEN) };
}
