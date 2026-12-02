import type { Page } from "@playwright/test";

const DAY = 86_400_000;

/** Fills a fresh account with believable demo data (no real names, numbers or amounts). */
export async function seedDemo(page: Page) {
  await page.evaluate((DAY) => {
    const s = JSON.parse(localStorage.getItem("kwenta-v2")!);
    const now = Date.now();
    const at = (d: number, h = 12) => {
      const x = new Date(now - d * DAY);
      x.setHours(h, 0, 0, 0);
      return x.getTime();
    };
    s.accounts.push(
      { id: "gc", name: "GCash", opening: 6200, kind: "ewallet", color: "#2563eb", inst: "gcash" },
      { id: "bk", name: "Savings", opening: 48000, kind: "bank", color: "#0f766e", rate: 3.5, tax: 20 },
      { id: "cc", name: "Visa", opening: 0, kind: "credit", color: "#334155", limit: 60000, statementDay: 20, dueDay: 8 },
    );
    const tx = (id: string, type: string, amount: number, cat: string, note: string, acc: string, d: number, h = 12) => ({ id, type, amount, cat, note, acc, date: at(d, h) });
    s.txs.push(
      tx("d1", "income", 32000, "Salary", "Salary", "bk", 12, 9),
      tx("d2", "expense", 9500, "Bills", "Rent share", "bk", 11, 10),
      tx("d3", "expense", 2380, "Food", "Groceries", "cc", 10),
      tx("d4", "expense", 189, "Food", "Jollibee", "gc", 9, 13),
      tx("d5", "expense", 120, "Food", "Milk tea", "gc", 8, 15),
      tx("d6", "expense", 340, "Transport", "Grab to work", "gc", 7, 8),
      tx("d7", "expense", 1499, "Bills", "Internet", "cc", 7, 18),
      tx("d8", "expense", 560, "Fun", "Movie night", "gc", 6, 20),
      tx("d9", "expense", 215, "Food", "Starbucks", "cc", 5, 9),
      tx("d10", "expense", 780, "Health", "Vitamins", "cc", 4, 17),
      tx("d11", "expense", 98, "Transport", "Jeep and MRT", "gc", 3, 8),
      tx("d12", "expense", 465, "Food", "Dinner with friends", "gc", 2, 19),
      tx("d13", "income", 1500, "Other", "Sold old keyboard", "gc", 2, 14),
      tx("d14", "expense", 275, "Food", "Lunch", "gc", 1, 12),
      tx("d15", "expense", 150, "Transport", "Grab", "gc", 1, 18),
    );
    s.people = [
      { id: "pp1", name: "Kirby", emoji: "🐻" },
      { id: "pp2", name: "Jomar", emoji: "🦊" },
      { id: "pp3", name: "Camille", emoji: "🐼" },
      { id: "pp4", name: "Dani", emoji: "🐸" },
      { id: "pp5", name: "Migs", emoji: "🐯" },
      { id: "pp6", name: "Joan", emoji: "🐰" },
    ];
    s.budgets = { Food: 6000, Transport: 2000, Fun: 1500 };
    s.goals = [{ id: "g1", name: "Japan trip", emoji: "🏝️", target: 80000, saved: 24500, created: at(30) }];
    s.planned = [
      { id: "p1", name: "Internet", type: "expense", amount: 1499, cat: "Bills", acc: "cc", day: new Date(now + 3 * DAY).getDate(), done: [] },
      { id: "p2", name: "Netflix", type: "expense", amount: 549, cat: "Fun", acc: "cc", day: new Date(now + 6 * DAY).getDate(), done: [] },
    ];
    localStorage.setItem("kwenta-v2", JSON.stringify(s));
  }, DAY);
  await page.reload();
  await page.getByText("Quick actions").waitFor();
}
