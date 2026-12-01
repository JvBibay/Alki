import { test, expect, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/** Adds a credit card owing 10,000 and a 3,400 bill due on the 15th, by editing the saved data, then reloads. */
async function seed(page: Page) {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("kwenta-v2")!);
    s.accounts.push({ id: "cc1", name: "Visa", opening: 0, kind: "credit", color: "#334155", limit: 50000 });
    s.txs.push({ id: "tcc", type: "expense", amount: 10000, cat: "Shopping", note: "Gadget", acc: "cc1", date: Date.now() - 86_400_000 });
    s.planned.push({ id: "pl1", name: "Meralco", type: "expense", amount: 3400, cat: "Bills", acc: s.accounts[0].id, day: 15, done: [] });
    localStorage.setItem("kwenta-v2", JSON.stringify(s));
  });
  await page.reload();
  await expect(page.getByText("Quick actions")).toBeVisible();
}

test("Bill calendar shows a bill on its day and lists it when the day is tapped", async ({ page }) => {
  await onboard(page, "5000");
  await seed(page);
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("tab", { name: "Cash flow" }).click();
  const cal = page.getByLabel("Bill calendar");
  await expect(cal).toBeVisible();
  await cal.getByRole("button", { name: /^\w+ 15: Meralco/ }).click();
  await expect(cal.getByText("Meralco")).toBeVisible();
  await expect(cal.getByText("₱3,400", { exact: true })).toBeVisible();
  // Next month still has it, and a day with nothing says so.
  await cal.getByRole("button", { name: "Next month" }).click();
  await cal.getByRole("button", { name: /^\w+ 15: Meralco/ }).click();
  await expect(cal.getByText("Meralco")).toBeVisible();
  await cal.getByRole("button", { name: /^\w+ 2: nothing due/ }).click();
  await expect(cal.getByText(/Nothing due on/)).toBeVisible();
  await page.screenshot({ path: "e2e-shots/bill-calendar.png" });
});

test("Card payoff planner estimates months and interest, warns when the payment is too small, and fills a target payment", async ({ page }) => {
  await onboard(page, "5000");
  await seed(page);
  await page.getByRole("button", { name: "Wallet", exact: true }).click();
  await page.getByRole("button", { name: "Open Visa" }).first().click();
  await page.getByRole("button", { name: /^Pay/ }).first().click();
  await page.getByText("How long to pay it off?").click();
  const plan = page.locator("details.payoff");
  await plan.getByPlaceholder("0").fill("1000");
  await expect(plan.getByRole("status")).toContainText(/Paid off in \d+ months/);
  await plan.getByPlaceholder("0").fill("200");
  await expect(plan.getByRole("status")).toContainText("doesn’t cover the interest");
  await plan.getByRole("button", { name: /Finish in 12 months/ }).click();
  await expect(plan.getByRole("status")).toContainText("Paid off in 12 months");
  await page.screenshot({ path: "e2e-shots/payoff-planner.png" });
});
