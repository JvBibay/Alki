import { test, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { onboard } from "../../e2e/helpers";
import { seedDemo } from "./seed";

const OUT = "docs/media";
const tab = (p: Page, n: string) => p.getByRole("button", { name: n, exact: true }).click();
const keys = async (p: Page, s: string) => {
  for (const c of s) await p.getByRole("button", { name: c, exact: true }).click();
};
const more = async (p: Page, name: string) => {
  const m = p.locator(".qbtn", { hasText: "More" });
  if (await m.isVisible()) await m.click();
  await p.locator(".qbtn", { hasText: name }).click();
  await p.waitForTimeout(500);
};
const wait = (p: Page, ms = 700) => p.waitForTimeout(ms);

/** Expense → the Grab group order, split so Kirby (who pays cash) owes 71.42. Stops before saving. */
async function splitFlow(p: Page, pause: (ms?: number) => Promise<void>) {
  await p.locator(".qbtn", { hasText: "Expense" }).click();
  await pause();
  await keys(p, "165.84");
  await p.getByPlaceholder(/Note/).pressSequentially("Grab Food group order", { delay: 25 });
  await pause(500);
  await p.getByText("Split this with friends").click();
  await pause();
  await p.getByText("Split with").first().evaluate((el) => el.scrollIntoView({ block: "start" }));
  await pause(500);
  await p.getByRole("button", { name: "Kirby", exact: true }).click();
  await pause(600);
  await p.getByRole("tab", { name: "Custom amounts" }).click();
  await p.getByPlaceholder("0").last().fill("71.42");
  await pause(500);
  await p.getByText("Hide keypad for more room").click().catch(() => {});
  await pause(900);
}

/** Opens Ask Alki, asks a question and waits for the answer. */
async function askAlki(p: Page, pause: (ms?: number) => Promise<void>, text = "how much did I spend on food this month?") {
  await p.getByPlaceholder(/Log or ask anything/).pressSequentially(text, { delay: 30 });
  await pause(400);
  await p.getByRole("button", { name: /send|log it|ask/i }).last().click().catch(() => p.keyboard.press("Enter"));
  await pause(1800);
}

async function newDemo(browser: Browser, baseURL: string | undefined, extra: object = {}) {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: "dark", ...extra });
  const page = await ctx.newPage();
  await onboard(page, "2000", "Alex");
  await seedDemo(page);
  await page.waitForTimeout(7000); // let the first-use badge toast go away
  const recap = page.getByRole("button", { name: /dismiss|close/i }).first();
  if (await recap.isVisible().catch(() => false)) await recap.click().catch(() => {});
  return { ctx, page };
}

test("screenshots", async ({ browser, baseURL }) => {
  const { ctx, page } = await newDemo(browser, baseURL);
  await page.screenshot({ path: `${OUT}/home.png` });

  await page.getByPlaceholder(/Tell Alki/).fill("lunch 180 gcash");
  await page.screenshot({ path: `${OUT}/quick-log.png` });
  await page.getByPlaceholder(/Tell Alki/).fill("");

  await splitFlow(page, (ms) => wait(page, ms ?? 500));
  await page.screenshot({ path: `${OUT}/split.png` });
  await page.getByRole("button", { name: /Save & split/ }).click();
  await wait(page, 6500); // let the undo toast go

  await tab(page, "Wallet");
  await wait(page, 1200);
  await page.screenshot({ path: `${OUT}/wallet.png` });
  await tab(page, "Plan");
  await wait(page);
  await page.screenshot({ path: `${OUT}/plan.png` });
  await tab(page, "History");
  await wait(page);
  await page.screenshot({ path: `${OUT}/history.png` });
  await tab(page, "Home");
  await more(page, "Ask Alki");
  await wait(page, 800);
  await askAlki(page, (ms) => wait(page, ms ?? 500));
  await page.screenshot({ path: `${OUT}/alki.png` });
  await ctx.close();
});

test("demo video", async ({ browser, baseURL }) => {
  const dir = "test-results/docs-video";
  rmSync(dir, { recursive: true, force: true });
  // Seed in a throwaway context, then record a second one that starts from that data.
  const seeded = await newDemo(browser, baseURL);
  const storage = await seeded.ctx.storageState();
  await seeded.ctx.close();

  const ctx = await browser.newContext({ baseURL, storageState: storage, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, colorScheme: "dark", recordVideo: { dir, size: { width: 390, height: 844 } } });
  const page = await ctx.newPage();
  await onboardSkip(page);
  const pause = (ms = 700) => wait(page, ms);

  await pause(1800);
  // 1. Log by typing a sentence.
  await page.getByPlaceholder(/Tell Alki/).pressSequentially("lunch 180 gcash", { delay: 70 });
  await pause(500);
  await page.getByRole("button", { name: "Log it" }).click();
  await pause(2200);
  // 2. A shared bill: you paid the card, a friend owes you their cash share.
  await splitFlow(page, pause);
  await page.getByRole("button", { name: /Save & split/ }).click();
  await pause(2500);
  // 3. Wallet, Plan, History.
  await tab(page, "Wallet");
  await pause(2000);
  await page.mouse.wheel(0, 500);
  await pause(1200);
  await tab(page, "Plan");
  await pause(2200);
  await tab(page, "History");
  await pause(2000);
  // 4. Ask Alki.
  await tab(page, "Home");
  await pause(600);
  await more(page, "Ask Alki");
  await askAlki(page, pause);
  await pause(1500);

  const video = page.video();
  await ctx.close();
  mkdirSync(OUT, { recursive: true });
  copyFileSync(await video!.path(), `${dir}/demo.webm`);
  const run = (args: string[]) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args]);
  run(["-i", `${dir}/demo.webm`, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", "-movflags", "+faststart", `${OUT}/demo.mp4`]);
  const vf = "setpts=0.8*PTS,fps=8,scale=260:-1:flags=lanczos";
  run(["-i", `${dir}/demo.webm`, "-vf", `${vf},palettegen=max_colors=64`, `${dir}/palette.png`]);
  run(["-i", `${dir}/demo.webm`, "-i", `${dir}/palette.png`, "-lavfi", `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4`, `${OUT}/demo.gif`]);
});

/** The seeded session is already set up; just open the app and wait for Home. */
async function onboardSkip(page: Page) {
  await page.addInitScript(() => {
    const st = document.createElement("style");
    st.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(st));
  });
  await page.goto("/");
  await page.getByText("Quick actions").waitFor();
}
