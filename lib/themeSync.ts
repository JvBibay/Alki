import { getSupabase } from "./supabase";
import { applyLook, CUSTOM_ID, isHex, PALETTES } from "./themes";
import type { Theme } from "./types";

/**
 * Keeps the chosen theme (light/dark/auto) and color palette with the account, so a new device
 * shows your choice as soon as you sign in. It isn't sensitive, so it's stored as plain account
 * metadata, which means it's available before the sync passphrase is entered.
 */

const THEMES: Theme[] = ["system", "light", "dark", "amoled"];

export interface ThemeChoice {
  theme: Theme;
  palette: string;
  custom?: string;
}

/** Reads a theme choice from account metadata, ignoring anything that isn't a known value. */
export function themeFromMetadata(meta: unknown): ThemeChoice | null {
  const m = (meta ?? {}) as { kwenta_theme?: unknown; kwenta_palette?: unknown; kwenta_custom?: unknown };
  const theme = THEMES.find((t) => t === m.kwenta_theme);
  if (m.kwenta_palette === CUSTOM_ID && isHex(m.kwenta_custom)) return theme ? { theme, palette: CUSTOM_ID, custom: m.kwenta_custom } : null;
  const palette = PALETTES.find((p) => p.id === m.kwenta_palette)?.id;
  return theme && palette ? { theme, palette } : null;
}

const PREFS_KEY = "kwenta-prefs";
/** The choice the account is known to hold: set when we read it from, or successfully wrote it to, the account. */
const SYNCED_KEY = "kwenta-theme-synced";

const sameChoice = (a: ThemeChoice | null, b: ThemeChoice | null) => !!a && !!b && a.theme === b.theme && a.palette === b.palette && (a.custom ?? "") === (b.custom ?? "");

function readChoice(key: string): ThemeChoice | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null") as { theme?: unknown; palette?: unknown; custom?: unknown } | null;
    return raw ? themeFromMetadata({ kwenta_theme: raw.theme, kwenta_palette: raw.palette, kwenta_custom: raw.custom }) : null;
  } catch {
    return null;
  }
}

/** Remembers that the account now holds this choice. */
export function markThemeSynced(t: ThemeChoice) {
  try {
    localStorage.setItem(SYNCED_KEY, JSON.stringify(t));
  } catch {
    /* ignore */
  }
}

/**
 * True when this device's theme was changed here but never reached the account (the app was closed or offline first).
 * The account's older value must not overwrite it on the next launch; the change is uploaded instead.
 */
export function localThemeUnsynced(): boolean {
  const local = readChoice(PREFS_KEY);
  const synced = readChoice(SYNCED_KEY);
  return !!local && !!synced && !sameChoice(local, synced);
}

/** Applies a theme immediately (before the app has loaded its own data) and remembers it for the next launch. */
export function applyThemeNow(t: ThemeChoice) {
  applyLook(t.theme, t.palette, t.custom);
  markThemeSynced(t);
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(t));
  } catch {
    /* ignore */
  }
}

/** Saves the choice to the signed-in account (skipped when it's already what's stored). */
export async function pushTheme(t: ThemeChoice) {
  try {
    const sb = getSupabase();
    const user = (await sb?.auth.getSession())?.data.session?.user;
    if (!sb || !user) return;
    const cur = themeFromMetadata(user.user_metadata);
    if (cur && cur.theme === t.theme && cur.palette === t.palette && cur.custom === t.custom) return markThemeSynced(t);
    const { error } = await sb.auth.updateUser({ data: { kwenta_theme: t.theme, kwenta_palette: t.palette, kwenta_custom: t.custom ?? null } });
    if (!error) markThemeSynced(t); // on failure it stays unsynced, so the next launch tries again instead of reverting
  } catch {
    /* offline or not signed in: the choice is still saved on this device */
  }
}

/** The theme saved with the signed-in account, if any. */
export async function pullTheme(): Promise<ThemeChoice | null> {
  try {
    const user = (await getSupabase()?.auth.getSession())?.data.session?.user;
    return user ? themeFromMetadata(user.user_metadata) : null;
  } catch {
    return null;
  }
}
