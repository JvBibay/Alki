import type { State } from "./types";
import { streak } from "./stats";

/** Coin metals, from easiest to hardest. */
export type BadgeTier = "bronze" | "silver" | "gold" | "platinum" | "diamond";
export const TIERS: BadgeTier[] = ["bronze", "silver", "gold", "platinum", "diamond"];
export const TIER_LABEL: Record<BadgeTier, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond" };

/** A group of related badges. Most are a ladder: the same thing counted higher for each metal. */
export interface BadgeCategory {
  id: string;
  name: string;
  /** What the badges in it are about. */
  blurb: string;
  icon: string;
}

export const CATEGORIES: BadgeCategory[] = [
  { id: "streak", name: "Streak", blurb: "Log something every day", icon: "🔥" },
  { id: "entries", name: "Record Keeper", blurb: "Entries you've logged", icon: "📒" },
  { id: "goals", name: "Goal Crusher", blurb: "Savings goals you've reached", icon: "flag" },
  { id: "planning", name: "Planner", blurb: "Budgets, goals and bills set up", icon: "🧭" },
];

export interface Badge {
  /** Stable id: Alki's closet and the "already announced" list refer to it, so never rename one. */
  id: string;
  cat: string;
  /** The metal its coin is struck in. */
  tier: BadgeTier;
  name: string;
  icon: string;
  desc: string;
  earned: boolean;
  progress: number; // 0..1
  /** Where you are and what it takes, e.g. 4 of 7 days. */
  cur: number;
  need: number;
}

export function badges(state: State, now = Date.now()): Badge[] {
  const st = streak(state.txs, now);
  const n = state.txs.length;
  const goalsDone = state.goals.filter((g) => g.saved >= g.target).length;
  const mk = (id: string, cat: string, tier: BadgeTier, name: string, icon: string, desc: string, cur: number, need: number): Badge => ({
    id,
    cat,
    tier,
    name,
    icon,
    desc,
    earned: cur >= need,
    progress: Math.min(1, cur / need),
    cur: Math.min(cur, need),
    need,
  });
  return [
    // Streak (best run ever)
    mk("streak3", "streak", "bronze", "Warming Up", "🔥", "Reach a 3-day streak", st.best, 3),
    mk("streak7", "streak", "silver", "Week Keeper", "📅", "Reach a 7-day streak", st.best, 7),
    mk("streak30", "streak", "gold", "Habit Hero", "🏆", "Reach a 30-day streak", st.best, 30),
    mk("streak100", "streak", "platinum", "Unstoppable", "🔥", "Reach a 100-day streak", st.best, 100),
    mk("streak365", "streak", "diamond", "Year-Round", "🔥", "Reach a 365-day streak", st.best, 365),
    // Entries logged
    mk("first", "entries", "bronze", "First Coin", "🪙", "Log your first entry", n, 1),
    mk("tx50", "entries", "silver", "Record Keeper", "📒", "Log 50 entries", n, 50),
    mk("tx250", "entries", "gold", "Ledger Pro", "📒", "Log 250 entries", n, 250),
    mk("tx1000", "entries", "platinum", "Master Scribe", "📒", "Log 1,000 entries", n, 1000),
    mk("tx5000", "entries", "diamond", "Living Archive", "📒", "Log 5,000 entries", n, 5000),
    // Goals reached
    mk("goaldone", "goals", "bronze", "Goal Getter", "flag", "Reach 1 savings goal", goalsDone, 1),
    mk("goals3", "goals", "silver", "Goal Chaser", "flag", "Reach 3 savings goals", goalsDone, 3),
    mk("goals5", "goals", "gold", "Goal Crusher", "flag", "Reach 5 savings goals", goalsDone, 5),
    mk("goals10", "goals", "platinum", "Goal Master", "flag", "Reach 10 savings goals", goalsDone, 10),
    mk("goals25", "goals", "diamond", "Goal Legend", "flag", "Reach 25 savings goals", goalsDone, 25),
    // Setting things up
    mk("budget", "planning", "bronze", "Planner", "🧭", "Set a budget", Object.keys(state.budgets).length, 1),
    mk("goal", "planning", "bronze", "Dreamer", "🎯", "Create a savings goal", state.goals.length, 1),
    mk("bills", "planning", "silver", "On Schedule", "🗓️", "Add 3 recurring items", state.planned.length, 3),
  ];
}
