"use client";

import { useEffect } from "react";
import { cloudConfigured, getSupabase } from "./supabase";

/**
 * "Where you're logged in": each phone or browser adds one row to login_devices (scripts/devices.sql) with a label,
 * a rough place and the time it was last used. Supabase can't list or end a single session from the app, so
 * "Sign out" on another device removes its row and that device signs itself out the next time it connects.
 */

const ID_KEY = "kwenta-device-id";
const SEEN_KEY = "kwenta-device-seen";
const PLACE_KEY = "kwenta-device-place";
const KNOWN_KEY = "kwenta-devices-known";
const REPLACED_KEY = "kwenta-replaced-by";
const BEAT_MS = 10 * 60_000;
const WATCH_MS = 15_000;

export interface LoginDevice {
  id: string;
  name: string;
  location: string | null;
  created_at: string;
  last_active: string;
}

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};

/** A random id for this browser, made once and kept. */
export function deviceId(): string {
  let id = get(ID_KEY);
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = crypto.randomUUID();
    set(ID_KEY, id);
  }
  return id;
}

/** Forget that this device was listed, so signing in again counts as a new device rather than a removed one. */
export function forgetDeviceSeen() {
  set(SEEN_KEY, null);
}

/** "Chrome (Windows)", "Safari (iPhone)", "Kwenta app (Android)". */
export function describeDevice(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS/.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Browser";
  const installed = typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const label = installed ? "Kwenta app" : browser;
  return os ? `${label} (${os})` : label;
}

/** The rough place, asked of our own server at most once an hour. Empty when offline or unknown. */
async function place(): Promise<string | null> {
  try {
    const cached = JSON.parse(get(PLACE_KEY) || "null");
    if (cached && Date.now() - cached.at < 3_600_000) return cached.place || null;
  } catch {
    /* fall through */
  }
  try {
    const res = await fetch("/api/where", { cache: "no-store" });
    if (!res.ok) return null;
    const p = String((await res.json()).place ?? "");
    set(PLACE_KEY, JSON.stringify({ at: Date.now(), place: p }));
    return p || null;
  } catch {
    return null;
  }
}

export interface DeviceEvent {
  kind: "kicked" | "new" | "replaced";
  names: string[];
}

/** Tells the app (which owns the Notifications list) that something happened to the device list. */
export function announce(e: DeviceEvent) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<DeviceEvent>("kwenta-device-event", { detail: e }));
}

/**
 * Called by a device that was just signed out by another sign-in: who it was and when ("Chrome (Android) · Manila, 3:05 PM"),
 * read while the login still works. Remembered so it can be shown in Notifications after the next sign-in.
 */
export async function whoReplacedMe(): Promise<string> {
  let text = "";
  try {
    const { data } = await getSupabase()!.auth.getUser();
    const m = data.user?.user_metadata?.last_signin as { who?: string; at?: number } | undefined;
    if (m?.who && typeof m.at === "number") {
      const when = new Date(m.at).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      text = `${m.who}, ${when}`;
    }
  } catch {
    /* offline: say it without the details */
  }
  set(REPLACED_KEY, text || "another device");
  return text;
}

/** After signing in again: tell Notifications who replaced this device while it was away (once). */
export function announceReplaced() {
  const who = get(REPLACED_KEY);
  if (!who) return;
  set(REPLACED_KEY, null);
  announce({ kind: "replaced", names: [who] });
}

/** A cheap read-only check: false only when this device was listed before and its row is now gone. */
async function stillListed(): Promise<boolean> {
  const sb = getSupabase();
  if (!sb || !navigator.onLine || get(SEEN_KEY) !== "1") return true;
  try {
    const { data, error } = await sb.from("login_devices").select("id").eq("id", deviceId()).limit(1);
    if (error) return true;
    return (data?.length ?? 0) > 0;
  } catch {
    return true;
  }
}

/** Lists this device (or refreshes its row). Returns false when you removed it from another device. */
export async function touchDevice(): Promise<boolean> {
  const sb = getSupabase();
  if (!sb || typeof navigator === "undefined" || !navigator.onLine) return true;
  try {
    const { data, error } = await sb.rpc("touch_login_device", {
      p_id: deviceId(),
      p_name: describeDevice(),
      p_location: await place(),
      p_seen: get(SEEN_KEY) === "1",
    });
    if (error) return true; // not set up yet, or offline: never sign anyone out because of a hiccup
    if (data === "revoked") return false;
    if (get(SEEN_KEY) !== "1") {
      // One session per account: a device signing in fresh removes every other row, and those devices sign
      // themselves out the next time they connect (see "revoked" above).
      const me = deviceId();
      const { data: others } = await sb.from("login_devices").select("name,location").neq("id", me);
      await sb.from("login_devices").delete().neq("id", me);
      if (others?.length) {
        announce({ kind: "kicked", names: others.map((d) => [d.name, d.location].filter(Boolean).join(" · ")) });
        // Leave a note on the account so the device that was just signed out can say who did it.
        const label = [describeDevice(), await place()].filter(Boolean).join(" · ");
        await sb.auth.updateUser({ data: { last_signin: { who: label, at: Date.now() } } });
      }
    }
    set(SEEN_KEY, "1");
  } catch {
    /* ignore */
  }
  return true;
}

export async function listDevices(): Promise<LoginDevice[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("login_devices").select("id,name,location,created_at,last_active").order("last_active", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as LoginDevice[];
}

export interface LoginRecord {
  id: number;
  device_id: string;
  name: string;
  location: string | null;
  signed_in_at: string;
}

/** The recent sign-ins the server recorded (newest first), or null when the history isn't set up (scripts/login-history.sql). */
export async function listLoginHistory(): Promise<LoginRecord[] | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.from("login_history").select("id,device_id,name,location,signed_in_at").order("signed_in_at", { ascending: false }).limit(20);
  if (error) return null;
  return (data ?? []) as LoginRecord[];
}

/** Removes a device from the list; it signs itself out the next time it connects. */
export async function removeDevice(id: string) {
  const { error } = await getSupabase()!.from("login_devices").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Clears the whole list (used with "Log out of all devices"). */
export async function removeAllDevices() {
  const sb = getSupabase();
  if (!sb) return;
  await sb.from("login_devices").delete().neq("id", "00000000-0000-0000-0000-000000000000");
}

/**
 * Devices in `list` that this one hasn't been told about yet (never itself). `known` is null the first time: the
 * current list is simply remembered, so nobody gets an alert for devices that were signed in long ago.
 */
export function unseenDevices(list: LoginDevice[], known: string[] | null, me: string): LoginDevice[] {
  if (!known) return [];
  const have = new Set(known);
  return list.filter((d) => d.id !== me && !have.has(d.id));
}

/** Compares the cloud's device list with the ones this device has seen, remembers them, and returns the new ones. */
export async function checkNewDevices(): Promise<LoginDevice[]> {
  try {
    const list = await listDevices();
    let known: string[] | null = null;
    try {
      const raw = JSON.parse(get(KNOWN_KEY) || "null");
      if (Array.isArray(raw)) known = raw.filter((x) => typeof x === "string");
    } catch {
      /* treat as first run */
    }
    const fresh = unseenDevices(list, known, deviceId());
    set(KNOWN_KEY, JSON.stringify(list.map((d) => d.id)));
    return fresh;
  } catch {
    return [];
  }
}

/**
 * While signed in: keep this device's row fresh, and sign out if it was removed from another device.
 * `onRevoked` runs once in that case. `onNewDevices` gets any device that signed in since this one last looked.
 */
export function useDeviceHeartbeat(active: boolean, onRevokedOnce: () => void, onNewDevices?: (d: LoginDevice[]) => void) {
  useEffect(() => {
    if (!active || !cloudConfigured()) return;
    let alive = true;
    // Realtime, the quick check and the heartbeat can all notice at once; react only the first time.
    let fired = false;
    const onRevoked = () => {
      if (fired) return;
      fired = true;
      onRevokedOnce();
    };
    const beat = async () => {
      if (document.visibilityState !== "visible") return;
      const ok = await touchDevice();
      if (alive && !ok) return onRevoked();
      if (!alive || !onNewDevices) return;
      const fresh = await checkNewDevices();
      if (alive && fresh.length) onNewDevices(fresh);
    };
    announceReplaced();
    void beat();
    const onVisible = () => void beat();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    const timer = window.setInterval(beat, BEAT_MS);
    // Notice quickly when another device signs in and removes this one.
    const watch = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      if (!(await stillListed()) && alive) onRevoked();
    }, WATCH_MS);
    // Instant: Supabase Realtime tells us the moment this device's row is deleted (needs scripts/devices-realtime.sql).
    // The 15-second check above stays as a fallback if the websocket is blocked or not set up.
    const sb = getSupabase();
    const channel = sb
      ?.channel("kwenta-device-" + deviceId())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "login_devices" }, (p) => {
        const gone = (p.old as { id?: string } | null)?.id;
        if (alive && gone === deviceId() && get(SEEN_KEY) === "1") onRevoked();
      })
      .subscribe();
    return () => {
      if (channel) void sb?.removeChannel(channel);
      window.clearInterval(watch);
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
