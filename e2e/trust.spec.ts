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
  await expect(page.getByText("Never checked.")).toBeVisible();
});
