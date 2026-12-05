"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { State } from "./types";
import { ConflictError, currentUserId, pullSnapshot, pushSnapshot, snapshotTime } from "./cloud";
import { getSupabase } from "./supabase";
import { buildManifest, mergeStates, shrinks, type Manifest } from "./merge";

/** An automatic sync would have made this device's data much smaller, so it stopped and left things as they are. */
export class ShrinkError extends Error {
  constructor() {
    super("The cloud copy has much less data than this device, so Kwenta didn’t replace anything.");
    this.name = "ShrinkError";
  }
}

/* ---------- Sync passphrase: kept for this browser session only ---------- */

const SP = "kwenta-sp";
const DEBOUNCE_MS = 5000;
const RETRY_MS = 30_000;

let passMem: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function getPassphrase(): string | null {
  if (passMem) return passMem;
  try {
    passMem = sessionStorage.getItem(SP);
  } catch {
    /* ignore */
  }
  return passMem;
}

export function setPassphrase(p: string) {
  passMem = p;
  try {
    sessionStorage.setItem(SP, p);
  } catch {
    /* ignore */
  }
  emit();
}

/** Whether the user chose "skip for now" on the setup screen this session. */
const SKIP = "kwenta-setup-skip";
let skipMem: boolean | null = null;
export function setupSkipped(): boolean {
  if (skipMem === null) {
    try {
      skipMem = sessionStorage.getItem(SKIP) === "1";
    } catch {
      skipMem = false;
    }
  }
  return skipMem;
}
function writeSkip(v: boolean) {
  skipMem = v;
  try {
    if (v) sessionStorage.setItem(SKIP, "1");
    else sessionStorage.removeItem(SKIP);
  } catch {
    /* ignore */
  }
  emit();
}
export const skipSetup = () => writeSkip(true);
export const useSetupSkipped = () => useSyncExternalStore(subscribe, setupSkipped, () => false);

/** Forgets the passphrase and the "skipped" choice (on sign-out). The setup screen shows again next sign-in. */
export function clearPassphrase() {
  passMem = null;
  try {
    sessionStorage.removeItem(SP);
  } catch {
    /* ignore */
  }
  skipMem = false;
  try {
    sessionStorage.removeItem(SKIP);
  } catch {
    /* ignore */
  }
  status = { ...status, kind: "off" };
  emit();
}

/** "Lock sync on this device": forgets the passphrase but doesn't pop the setup screen back up. */
export function lockSync() {
  clearPassphrase();
  writeSkip(true);
}

export const usePassphrase = () => useSyncExternalStore(subscribe, getPassphrase, () => null);

/* ---------- Status ---------- */

export type SyncKind = "off" | "synced" | "syncing" | "offline" | "error" | "behind";
export interface SyncStatus {
  kind: SyncKind;
  /** Cloud time of the last successful save or restore on this device. */
  at: string | null;
  message?: string;
}

let status: SyncStatus = { kind: "off", at: null };
const setStatus = (s: Partial<SyncStatus> & { kind: SyncKind }) => {
  status = { ...status, message: undefined, ...s };
  emit();
};
export const useSyncStatus = () => useSyncExternalStore(subscribe, () => status, () => status);

/** The cloud time this device last saw, per account, so we can tell when another device saved. */
const atKey = (uid: string) => `kwenta-sync-at:${uid}`;
export function getSyncAt(uid: string): string | null {
  try {
    return localStorage.getItem(atKey(uid));
  } catch {
    return null;
  }
}
export function setSyncAt(uid: string, at: string) {
  try {
    localStorage.setItem(atKey(uid), at);
  } catch {
    /* ignore */
  }
  setStatus({ kind: "synced", at });
}

/**
 * A fingerprint of the data as of the last sync, per account. It lets a fresh app start tell
 * "this device has no unsynced edits" (safe to pull) from "both sides changed" (needs a choice).
 */
const hashKey = (uid: string) => `kwenta-sync-hash:${uid}`;
async function fingerprint(json: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** A fingerprint of every item as of the last sync: lets a merge tell "deleted there" from "added here". */
const manifestKey = (uid: string) => `kwenta-sync-manifest:${uid}`;
function readManifest(uid: string): Manifest | null {
  try {
    return JSON.parse(localStorage.getItem(manifestKey(uid)) || "null");
  } catch {
    return null;
  }
}
async function saveBaseline(uid: string, json: string) {
  try {
    localStorage.setItem(hashKey(uid), await fingerprint(json));
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(manifestKey(uid), JSON.stringify(buildManifest(JSON.parse(json) as State)));
  } catch {
    try {
      localStorage.removeItem(manifestKey(uid)); // too big or unavailable: merge will then never delete anything
    } catch {
      /* ignore */
    }
  }
}
function readBaseline(uid: string): string | null {
  try {
    return localStorage.getItem(hashKey(uid));
  } catch {
    return null;
  }
}

/** Call after restoring from the cloud, so the restored data isn't uploaded again. */
let lastPushed: string | null = null;
export function markRestored(uid: string, at: string, state: State) {
  lastPushed = JSON.stringify(state);
  void saveBaseline(uid, lastPushed);
  setSyncAt(uid, at);
}

/**
 * Both devices changed the data: download the cloud copy, combine it with this device's data, and
 * let the normal save upload the result. Nothing either device added is lost. The replaced copy
 * stays available under Settings → Undo last import.
 */
export async function mergeFromCloud(uid: string, pass: string, local: State, apply: (next: State) => Promise<void>, auto = false): Promise<{ added: number }> {
  const got = await pullSnapshot(pass);
  const merged = mergeStates(local, got.state, readManifest(uid));
  if (auto && shrinks(local, merged)) throw new ShrinkError();
  // The cloud copy is now this device's starting point; the merged data goes up as the next save.
  lastPushed = JSON.stringify(got.state);
  await saveBaseline(uid, lastPushed);
  try {
    localStorage.setItem(atKey(uid), got.updatedAt);
  } catch {
    /* ignore */
  }
  setStatus({ kind: "syncing" });
  await apply(merged);
  kick?.();
  return { added: merged.txs.length - got.state.txs.length };
}

/** Resolve a "behind" state by choosing this device's data: overwrite the cloud copy. */
let forceNext = false;
export function keepThisDevice() {
  forceNext = true;
  setStatus({ kind: "syncing" });
  emit();
  kick?.();
}

let kick: (() => void) | null = null;

/* ---------- The engine ---------- */

/**
 * Uploads an encrypted snapshot a few seconds after the data stops changing, while signed in and
 * unlocked. Offline changes wait and go up when the connection returns. If another device saved
 * first, it stops and reports "behind" instead of overwriting.
 */
export function useAutoSync(state: State, enabled: boolean, applyRemote?: (next: State) => Promise<void>) {
  const pass = usePassphrase();
  const [uid, setUid] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const applyRef = useRef(applyRemote);
  applyRef.current = applyRemote;
  const running = useRef(false);
  const pulling = useRef(false);

  // Pull: when another device saved and this one has no unsynced edits, take the newer copy by itself.
  // Checked on open, when the app comes back to the front, when the network returns, and once a minute.
  useEffect(() => {
    if (!enabled || !pass || !uid) return;
    let alive = true;
    const check = async () => {
      if (pulling.current || running.current || !applyRef.current) return;
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      pulling.current = true;
      try {
        const cloudAt = await snapshotTime();
        const seenAt = getSyncAt(uid);
        if (!alive || !cloudAt || cloudAt === seenAt) return;
        // A device that has never synced here keeps the manual choice (the setup screen handles it).
        if (!seenAt) return;
        const now = await fingerprint(JSON.stringify(stateRef.current));
        const base = readBaseline(uid);
        // With no fingerprint (synced before auto-pull existed) the data is taken as unedited; the
        // replaced copy stays available under Settings → Undo last import.
        if (base && now !== base) {
          // Both sides changed: combine them instead of asking which to throw away.
          await mergeFromCloud(uid, pass, stateRef.current, applyRef.current, true);
          return;
        }
        const got = await pullSnapshot(pass);
        if (shrinks(stateRef.current, got.state)) throw new ShrinkError();
        // Edits made while downloading must not be overwritten.
        if (!alive || (await fingerprint(JSON.stringify(stateRef.current))) !== now) return;
        markRestored(uid, got.updatedAt, got.state); // before applying, so it isn't uploaded straight back
        await applyRef.current(got.state);
      } catch (err) {
        // Much less data in the cloud: leave this device alone and let the user decide (Settings → Cloud backup).
        if (err instanceof ShrinkError) setStatus({ kind: "behind", message: err.message });
        /* otherwise offline, signed out or a wrong passphrase: try again at the next check */
      } finally {
        pulling.current = false;
      }
    };
    void check();
    const onVis = () => void check();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onVis);
    const timer = window.setInterval(() => void check(), 60_000);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onVis);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, pass, uid]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let alive = true;
    void currentUserId().then(
      (id) => alive && setUid(id),
      () => alive && setUid(null),
    );
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") clearPassphrase();
      if (alive) setUid(session?.user.id ?? null);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const retrigger = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    kick = retrigger;
    const online = () => {
      // Show the catch-up right away instead of "offline" until the save timer fires.
      if (status.kind === "offline") setStatus({ kind: "syncing" });
      retrigger();
    };
    const offline = () => {
      if (status.kind !== "off") setStatus({ kind: "offline" }); // nothing to sync when sync isn't on
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      if (kick === retrigger) kick = null;
    };
  }, [retrigger]);

  useEffect(() => {
    if (!enabled || !pass || !uid) {
      if (status.kind !== "off" && (!pass || !uid)) setStatus({ kind: "off" });
      return;
    }
    // Wait for the data to settle, and don't pile up on a "behind" state until the user decides.
    if (status.kind === "behind" && !forceNext) return;

    const run = async () => {
      if (running.current) return;
      const current = stateRef.current;
      const json = JSON.stringify(current);
      if (!forceNext && json === lastPushed) {
        if (status.kind === "syncing") setStatus({ kind: "synced" });
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) return setStatus({ kind: "offline" });
      running.current = true;
      setStatus({ kind: "syncing" });
      try {
        const expected = forceNext ? "force" : getSyncAt(uid);
        const at = await pushSnapshot(current, pass, expected);
        forceNext = false;
        lastPushed = json;
        void saveBaseline(uid, json);
        setSyncAt(uid, at);
      } catch (err) {
        forceNext = false;
        if (err instanceof ConflictError) {
          // Another device saved first: combine its data with this device's, then save the result.
          let merged = false;
          if (applyRef.current && !pulling.current) {
            pulling.current = true;
            try {
              await mergeFromCloud(uid, pass, stateRef.current, applyRef.current, true);
              merged = true;
            } catch {
              /* fall through to asking */
            } finally {
              pulling.current = false;
            }
          }
          if (!merged) setStatus({ kind: "behind" });
        } else {
          setStatus({ kind: navigator.onLine ? "error" : "offline", message: err instanceof Error ? err.message : undefined });
          // Try again later.
          window.setTimeout(retrigger, RETRY_MS);
        }
      } finally {
        running.current = false;
        // Edits made while the upload was in flight still need to go up.
        if (JSON.stringify(stateRef.current) !== lastPushed && status.kind === "synced") retrigger();
      }
    };
    const timer = window.setTimeout(run, forceNext ? 0 : DEBOUNCE_MS);
    // Leaving or closing the app right after an edit: upload now instead of waiting out the delay.
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      window.clearTimeout(timer);
      void run();
    };
    document.addEventListener("visibilitychange", onHide);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [state, enabled, pass, uid, tick, retrigger]);
}
