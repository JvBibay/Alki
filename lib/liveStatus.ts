/**
 * The live status notification in the Kwenta Android app (Android 16 "Live Updates", a normal ongoing notification on older
 * versions). When you leave the app while something is still going on, Kwenta posts it so you can see it without opening
 * the app, and takes it down again as soon as you come back:
 *   - a sync that is waiting for a connection, or still uploading;
 *   - a payment that is due today or overdue (only if reminders are on).
 * Nothing goes through a server. The native side is android-app/.../KwentaLivePlugin.java, reached through the bridge
 * Capacitor injects into the page, like lib/nativeReminders.ts.
 */
import { useEffect, useRef } from "react";
import type { State } from "./types";
import type { SyncKind } from "./sync";
import { dueNotification, reminderPayload } from "./reminders";
import { startOfDay } from "./stats";

export const LIVE_SYNC_ID = 7001;
export const LIVE_DUE_ID = 7002;

export interface LiveNotice {
  id: number;
  title: string;
  text: string;
  /** Short text for the status bar chip. */
  chip: string;
  /** 0-100, or -1 for "working on it". */
  progress?: number;
}

/** What should be on the phone right now: one entry per notification id, null meaning "take it down". */
export function planLive(state: State, sync: SyncKind, now = Date.now()): { id: number; notice: LiveNotice | null }[] {
  let syncNotice: LiveNotice | null = null;
  if (sync === "offline") syncNotice = { id: LIVE_SYNC_ID, title: "Kwenta is offline", text: "Your changes are saved on this phone and will sync when you’re back online.", chip: "Offline" };
  else if (sync === "syncing") syncNotice = { id: LIVE_SYNC_ID, title: "Syncing your changes", text: "Uploading an encrypted copy of your data.", chip: "Syncing", progress: -1 };
  else if (sync === "error") syncNotice = { id: LIVE_SYNC_ID, title: "Sync didn’t finish", text: "Kwenta will retry. Open the app to check.", chip: "Retry" };
  else if (sync === "behind") syncNotice = { id: LIVE_SYNC_ID, title: "Merge needed", text: "Another device saved too. Open Kwenta to merge both.", chip: "Merge" };

  let dueNotice: LiveNotice | null = null;
  if (state.settings.reminders?.enabled) {
    const n = dueNotification(reminderPayload(state, now), startOfDay(now));
    if (n) {
      const count = n.body.split("\n").filter((l) => l.startsWith("•")).length;
      dueNotice = { id: LIVE_DUE_ID, title: n.title.replace(/^Kwenta: /, ""), text: n.body, chip: count > 1 ? `${count} due` : "Due" };
    }
  }
  return [
    { id: LIVE_SYNC_ID, notice: syncNotice },
    { id: LIVE_DUE_ID, notice: dueNotice },
  ];
}

// ---------- The bridge to the Android plugin ----------

type Bridge = {
  PluginHeaders?: { name: string }[];
  nativePromise?: (plugin: string, method: string, options?: unknown) => Promise<unknown>;
};
const bridge = (): Bridge | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Bridge }).Capacitor);

/** True when this build of the Android app has the live status plugin (older builds don't). */
export const liveAvailable = () => typeof bridge()?.nativePromise === "function" && !!bridge()?.PluginHeaders?.some((h) => h.name === "KwentaLive");

const call = (method: string, options: unknown) => bridge()!.nativePromise!("KwentaLive", method, options);

async function apply(plan: ReturnType<typeof planLive>) {
  for (const { id, notice } of plan) {
    try {
      if (notice) await call("show", notice);
      else await call("hide", { id });
    } catch {
      /* the next time the app is left will try again */
    }
  }
}

/** Takes every live notification down (when you come back to the app). */
export async function clearLive() {
  if (!liveAvailable()) return;
  await apply([
    { id: LIVE_SYNC_ID, notice: null },
    { id: LIVE_DUE_ID, notice: null },
  ]);
}

/**
 * While signed in and unlocked: when the app goes to the background, post what is still going on; when it comes back
 * to the front, take it all down. Does nothing outside the Android app.
 */
export function useLiveStatus(state: State, sync: SyncKind, active: boolean) {
  const latest = useRef({ state, sync });
  latest.current = { state, sync };
  useEffect(() => {
    if (!active || !liveAvailable()) return;
    void clearLive();
    const onVis = () => {
      if (document.visibilityState === "visible") void clearLive();
      else void apply(planLive(latest.current.state, latest.current.sync));
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [active]);
}
