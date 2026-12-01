import { test, expect, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/** A Visa owing 12,000 from a 12-month, 1%/month plan whose next bill is due today, and a GCash with 5,000. */
async function seed(page: Page) {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("kwenta-v2")!);
    s.accounts.push({ id: "cc1", name: "Visa", opening: 0, kind: "credit", color: "#334155", limit: 50000 });
    s.accounts.push({ id: "g1", name: "GCash", opening: 5000, kind: "ewallet", color: "#2563eb" });
    s.txs.push({ id: "tcc", type: "expense", amount: 12000, cat: "Shopping", note: "Phone", acc: "cc1", date: Date.now() - 30 * 86_400_000 });
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    s.installments = [{ id: "i1", acc: "cc1", name: "Phone", kind: "purchase", principal: 12000, rate: 1, months: 12, fee: 0, start: d.getTime(), paid: 0, cat: "Shopping", program: "custom", created: Date.now(), txIds: { principal: "tcc", interest: [] } }];
    localStorage.setItem("kwenta-v2", JSON.stringify(s));
  });
  await page.reload();
  await expect(page.getByText("Quick actions")).toBeVisible();
}

test("Post bill records the payment: the card owes less and the paying account goes down", async ({ page }) => {
  await onboard(page, "100");
  await seed(page);
  await page.getByRole("button", { name: "Post bill" }).first().click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("heading", { name: "Post bill 1/12" })).toBeVisible();
  await dlg.getByRole("radio", { name: "GCash" }).click();
  const box = dlg.getByRole("status", { name: "What this will change" });
  await expect(box).toContainText("From GCash");
  await expect(box).toContainText("₱5,000");
  await expect(box).toContainText("₱3,880"); // 5,000 - 1,120
  await expect(box).toContainText("Visa");
  await expect(box).toContainText("₱11,000"); // 12,000 + 120 interest - 1,120 payment
  await page.screenshot({ path: "e2e-shots/post-bill.png" });
  await dlg.getByRole("button", { name: /Post bill and pay ₱1,120/ }).click();
  await expect(page.getByText(/Bill 1\/12 posted · paid ₱1,120/)).toBeVisible();

  await page.getByRole("button", { name: "Wallet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open GCash" }).first()).toContainText("₱3,880");
  await expect(page.getByRole("button", { name: "Open Visa" }).first()).toContainText("₱11,000");
});

test("Post without recording a payment only adds the interest", async ({ page }) => {
  await onboard(page, "100");
  await seed(page);
  await page.getByRole("button", { name: "Post bill" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Post without recording a payment" }).click();
  await expect(page.getByText(/No payment recorded/)).toBeVisible();
  await page.getByRole("button", { name: "Wallet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open GCash" }).first()).toContainText("₱5,000");
  await expect(page.getByRole("button", { name: "Open Visa" }).first()).toContainText("₱12,120");
});

test("Pay a peso card's bill from a dollar account: you enter what the wallet took, and each side moves in its own currency", async ({ page }) => {
  await onboard(page, "100");
  await seed(page);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("kwenta-v2")!);
    s.accounts.push({ id: "u1", name: "Dollar wallet", opening: 100, kind: "ewallet", color: "#16a34a", currency: "USD" });
    localStorage.setItem("kwenta-v2", JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole("button", { name: "Post bill" }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("radio", { name: "Dollar wallet" }).click();
  await dlg.getByLabel("Amount taken from Dollar wallet in USD").fill("20");
  const box = dlg.getByRole("status", { name: "What this will change" });
  await expect(box).toContainText("Dollar wallet");
  await expect(box).toContainText("80"); // 100 - 20 USD
  await expect(box).toContainText("₱11,000"); // the card still falls by the peso bill
  await dlg.getByRole("button", { name: /Post bill and pay ₱1,120/ }).click();
  await page.getByRole("button", { name: "Wallet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open Dollar wallet" }).first()).toContainText("80");
  await expect(page.getByRole("button", { name: "Open Visa" }).first()).toContainText("₱11,000");
});

test("Pay a bill with another credit card: that card owes more, this one owes less, and going over its limit is flagged", async ({ page }) => {
  await onboard(page, "100");
  await seed(page);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("kwenta-v2")!);
    s.accounts.push({ id: "cc2", name: "Mastercard", opening: 0, kind: "credit", color: "#b91c1c", limit: 5000, statementDay: 24, dueDay: 4 });
    s.txs.push({ id: "t2", type: "expense", amount: 3000, cat: "Food", note: "Groceries", acc: "cc2", date: Date.now() - 86_400_000 });
    localStorage.setItem("kwenta-v2", JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole("button", { name: "Post bill" }).first().click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("radio", { name: /^Visa/ })).toHaveCount(0); // the card being paid isn't offered
  await dlg.getByRole("radio", { name: "Mastercard (card)" }).click();
  const box = dlg.getByRole("status", { name: "What this will change" });
  await expect(box).toContainText("Charged to Mastercard");
  await expect(box).toContainText("₱3,000");
  await expect(box).toContainText("₱4,120"); // owes 1,120 more
  await expect(box).toContainText("₱11,000"); // Visa owes 1,120 less (+120 interest)
  await expect(box).not.toContainText("limit");
  // The offset: it goes on the card's next statement and nothing leaves your accounts until that is due.
  await expect(box).toContainText(/On Mastercard.s [A-Za-z]+ [0-9]+ statement, due [A-Za-z]+ [0-9]+/);
  await expect(box).toContainText("Nothing leaves your accounts until then");
  await expect(dlg.getByLabel("Date paid")).toBeVisible();
  await dlg.getByPlaceholder("0").first().fill("3000"); // more than the 2,000 left on the limit
  await expect(box).toContainText("more than Mastercard has left on its limit");
  await dlg.getByPlaceholder("0").first().fill("1120");
  await expect(box).not.toContainText("limit");
  await page.screenshot({ path: "e2e-shots/post-bill-card.png" });
  await dlg.getByRole("button", { name: /Post bill and pay ₱1,120/ }).click();
  await page.getByRole("button", { name: "Wallet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open Mastercard" }).first()).toContainText("₱4,120");
  await expect(page.getByRole("button", { name: "Open Visa" }).first()).toContainText("₱11,000");
});
