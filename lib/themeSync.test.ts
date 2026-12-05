import { test } from "node:test";
import assert from "node:assert/strict";

const store: Record<string, string> = {};
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => void (store[k] = v),
  removeItem: (k: string) => void delete store[k],
} as unknown as Storage;

test("a theme change that never reached the account is detected, and cleared once it did", async () => {
  const { localThemeUnsynced, markThemeSynced } = await import("./themeSync");
  assert.equal(localThemeUnsynced(), false); // nothing known yet: the account's choice may apply
  markThemeSynced({ theme: "amoled", palette: "forest" });
  store["kwenta-prefs"] = JSON.stringify({ theme: "amoled", palette: "forest" });
  assert.equal(localThemeUnsynced(), false);
  store["kwenta-prefs"] = JSON.stringify({ theme: "light", palette: "forest" }); // switched here, app closed before the upload
  assert.equal(localThemeUnsynced(), true);
  markThemeSynced({ theme: "light", palette: "forest" }); // the upload finally succeeded
  assert.equal(localThemeUnsynced(), false);
});
