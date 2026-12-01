import { test, expect } from "@playwright/test";
import { onboard } from "./helpers";

test("Marking a bill paid shows the account before and after, and warns when it goes below zero", async ({ page }) => {
  await onboard(page, "1000");
  const tomorrow = new Date(Date.now() + 86_400_000).getDate();
  await page.getByRole("button", { name: "Add recurring item" }).click();
  await page.getByRole("button", { name: "Add a bill" }).click();
  await page.getByPlaceholder("Internet").fill("Meralco");
  await page.getByPlaceholder("0").first().fill("3400");
  await page.locator('input[type="number"][max="31"]').fill(String(tomorrow));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Mark paid: Meralco" }).click();
  const box = page.getByRole("status", { name: "What this will change" });
  await expect(box).toContainText("From Cash");
  await expect(box).toContainText("₱1,000");
  await expect(box).toContainText("→");
  await expect(box).toContainText("below zero");
  // Paying less keeps it above zero, and the warning goes away.
  await page.getByPlaceholder("0").first().fill("400");
  await expect(box).not.toContainText("below zero");
  await expect(box).toContainText("₱600");
  await page.screenshot({ path: "e2e-shots/billpay-preview.png" });
});

test("Wallet nudges you to check an account against the bank, and opens it", async ({ page }) => {
  await onboard(page, "500");
  await page.getByPlaceholder(/Tell Alki/).fill("lunch 100");
  await page.getByRole("button", { name: "Log it" }).click();
  await page.getByRole("button", { name: "Wallet", exact: true }).click();
  const nudge = page.getByRole("button", { name: /Check Cash against your bank/ });
  await expect(nudge).toBeVisible();
  await expect(nudge).toContainText("Never checked");
  await nudge.click();
  await expect(page.getByRole("heading", { name: "Check your accounts" })).toBeVisible();
});

test("Check several accounts in one go: blank rows are skipped, matches are marked, differences become adjustments", async ({ page }) => {
  await onboard(page, "1000");
  await page.getByPlaceholder(/Tell Alki/).fill("lunch 100");
  await page.getByRole("button", { name: "Log it" }).click();
  // A second account with an entry, added by editing the saved data.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("kwenta-v2")!);
    s.accounts.push({ id: "b2", name: "MariBank", opening: 500, kind: "bank", color: "#7c3aed" });
    s.accounts.push({ id: "b3", name: "Maya", opening: 200, kind: "ewallet", color: "#16a34a" });
    s.txs.push({ id: "tb2", type: "expense", amount: 50, cat: "Food", note: "snack", acc: "b2", date: Date.now() - 86_400_000 });
    s.txs.push({ id: "tb3", type: "expense", amount: 20, cat: "Food", note: "snack", acc: "b3", date: Date.now() - 86_400_000 });
    localStorage.setItem("kwenta-v2", JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole("button", { name: "Wallet", exact: true }).click();
  await page.getByRole("button", { name: /Check 3 accounts against your bank/ }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("button", { name: "Enter at least one balance" })).toBeDisabled();
  // Cash: Kwenta says 900. MariBank: Kwenta says 450. Maya: left blank.
  await dlg.getByLabel("What Cash really has").fill("900");
  await dlg.getByLabel("What MariBank really has").fill("480");
  await expect(dlg.getByText("Matches")).toBeVisible();
  await expect(dlg.getByText("Will adjust by +₱30.00")).toBeVisible();
  await dlg.screenshot({ path: "e2e-shots/check-all.png" });
  await dlg.getByRole("button", { name: "Save 2 accounts (1 adjusted)" }).click();
  await expect(page.getByText(/Checked 2 accounts · 1 adjusted/)).toBeVisible();
  // Maya was skipped, so it is the only one still asking to be checked.
  await expect(page.getByRole("button", { name: /Check Maya against your bank/ })).toBeVisible();
  await page.getByRole("button", { name: "Open MariBank" }).first().click();
  await expect(page.getByText("Checked today.")).toBeVisible();
  await expect(page.getByText("Balance adjustment").first()).toBeVisible();
});
