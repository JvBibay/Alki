"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useSyncStatus } from "@/lib/sync";

type Phase = "online" | "offline" | "back" | "done";
export type ConnTone = "warn" | "sync" | "ok";
export interface Conn {
  tone: ConnTone;
  /** A word or two for a small chip. */
  short: string;
  /** The full sentence, for when it's tapped open. */
  long: string;
}

const Ctx = createContext<Conn | null>(null);

/** The connection, or null when everything is normal (online and nothing to report). Read it anywhere under the provider. */
export const useConnection = () => useContext(Ctx);

/**
 * Works out the connection state once for the whole app: offline (changes are kept on this device), back online and syncing,
 * then "synced", which clears itself after a few seconds. The phone's own "online" flag can be wrong (Wi-Fi without internet, an
 * Android web view that didn't notice data was switched off), so besides the flag it really tries to reach the server: a tiny
 * HEAD request that skips the service worker and the cache, on open, when you come back, on connection changes and every 15 s.
 */
export function ConnectionProvider({ children }: { children: ReactNode }) {
  const sync = useSyncStatus();
  const [net, setNet] = useState(true);
  const [phase, setPhase] = useState<Phase>("online");
  const was = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState === "hidden") return;
      if (!navigator.onLine) return alive && setNet(false);
      busy = true;
      const ctl = new AbortController();
      const stop = window.setTimeout(() => ctl.abort(), 5000);
      try {
        await fetch(`/manifest.webmanifest?probe=${Date.now()}`, { method: "HEAD", cache: "no-store", signal: ctl.signal });
        if (alive) setNet(true);
      } catch {
        if (alive) setNet(false);
      } finally {
        window.clearTimeout(stop);
        busy = false;
      }
    };
    void check();
    const onOffline = () => setNet(false);
    const onVis = () => void check();
    window.addEventListener("online", onVis);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVis);
    const t = window.setInterval(() => void check(), 15_000);
    return () => {
      alive = false;
      window.removeEventListener("online", onVis);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(t);
    };
  }, []);

  const offline = !net || sync.kind === "offline";
  const syncOn = sync.kind !== "off";

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (offline) {
      was.current = true;
      return setPhase("offline");
    }
    if (!was.current) return setPhase("online");
    // The connection just came back.
    if (syncOn && (sync.kind === "syncing" || sync.kind === "error" || sync.kind === "behind")) return setPhase("back");
    was.current = false;
    setPhase("done");
    timer.current = window.setTimeout(() => setPhase("online"), 3200);
    return () => window.clearTimeout(timer.current);
  }, [offline, syncOn, sync.kind]);

  let value: Conn | null = null;
  if (phase === "offline") {
    value = { tone: "warn", short: "Offline", long: syncOn ? "Changes are saved on this device and will sync when you’re back online." : "Kwenta still works. Backup, voice and sign-in will catch up when you’re back online." };
  } else if (phase === "back") {
    value = {
      tone: "sync",
      short: sync.kind === "behind" ? "Merge" : sync.kind === "error" ? "Retry" : "Syncing",
      long: sync.kind === "behind" ? "Another device saved too. Open Settings → Cloud backup to merge." : sync.kind === "error" ? "Back online. Retrying the sync." : "Back online. Syncing your changes.",
    };
  } else if (phase === "done") {
    value = { tone: "ok", short: syncOn ? "Synced" : "Online", long: syncOn ? "Back online. All your changes are synced." : "You’re connected again." };
  }
  // A fresh object only when something changed, so readers don't re-render on every probe.
  const key = value ? `${value.tone}|${value.short}|${value.long}` : "";
  const ref = useRef<{ key: string; value: Conn | null }>({ key: "", value: null });
  if (ref.current.key !== key) ref.current = { key, value };

  return <Ctx.Provider value={ref.current.value}>{children}</Ctx.Provider>;
}

/** A small chip for the Home header, to the right of the streak. Shows nothing when all is normal. */
export function ConnectionChip() {
  const conn = useConnection();
  if (!conn) return null;
  return (
    <span className={`connchip ${conn.tone}`} role="status" aria-live="polite" aria-label={conn.long} title={conn.long} key={conn.short}>
      <span className="cdot" aria-hidden="true" />
      {conn.short}
    </span>
  );
}
