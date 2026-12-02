"use client";

import { useEffect, useRef, useState } from "react";
import { useSyncStatus } from "@/lib/sync";
import { inAndroidApp } from "@/lib/nativeReminders";
import Icon from "./Icon";
import { EmojiText } from "./Emoji";

export interface IslandToast {
  id: number;
  msg: string;
  undo?: () => void;
}

type Phase = "online" | "offline" | "back" | "done";

/**
 * A pill at the top of the screen, like the phone's "dynamic island". It shows what just happened (a saved entry with Undo)
 * and the connection: offline (changes are kept on this device), back online and syncing, then "synced". Tap it to read more.
 * A message takes the pill first; the connection status returns when the message goes away.
 * (The phone's own "online" flag can be wrong, so a failed sync counts as offline too.)
 */
export default function Island({ toast, onDismiss }: { toast?: IslandToast | null; onDismiss?: () => void }) {
  const sync = useSyncStatus();
  const [net, setNet] = useState(true);
  const [phase, setPhase] = useState<Phase>("online");
  const [open, setOpen] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => setNative(inAndroidApp()), []);
  const was = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  // The phone's "online" flag can say yes when there is no way out (Wi-Fi without internet, an Android web view that
  // didn't notice data was switched off). So besides the flag, really try to reach the server: a tiny HEAD request that
  // skips the service worker and the cache. Checked on open, when you come back to the app, on connection changes and every 15 s.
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

  // A tapped pill reads out in full for a few seconds.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setOpen(false), 4500);
    return () => window.clearTimeout(t);
  }, [open]);
  useEffect(() => setOpen(false), [phase, toast?.id]);

  if (toast) {
    return (
      <div className={`island toast${native ? " native" : ""}`} role="status" aria-live="polite" key={toast.id}>
        <span className="idot ok" aria-hidden="true">
          <Icon name="check" size={13} />
        </span>
        <span className="imsg">
          <EmojiText text={toast.msg} />
        </span>
        {toast.undo && (
          <button
            className="tundo"
            onClick={() => {
              toast.undo?.();
              onDismiss?.();
            }}
          >
            Undo
          </button>
        )}
        <button className="tclose" onClick={onDismiss} aria-label="Dismiss">
          <Icon name="close" size={13} />
        </button>
      </div>
    );
  }

  if (phase === "online") return null;

  const info =
    phase === "offline"
      ? { tone: "warn", short: "Offline", long: syncOn ? "Changes are saved on this device and will sync when you’re back online." : "Kwenta still works. Backup, voice and sign-in will catch up when you’re back online." }
      : phase === "back"
        ? {
            tone: "sync",
            short: sync.kind === "behind" ? "Merge needed" : sync.kind === "error" ? "Retrying…" : "Syncing…",
            long: sync.kind === "behind" ? "Another device saved too. Open Settings → Cloud backup to merge." : sync.kind === "error" ? "Back online. Retrying the sync." : "Back online. Syncing your changes.",
          }
        : { tone: "ok", short: syncOn ? "Synced" : "Back online", long: syncOn ? "Back online. All your changes are synced." : "You’re connected again." };

  return (
    <button type="button" className={`island status ${info.tone}${native ? " native" : ""}${open ? " open" : ""}`} role="status" aria-live="polite" aria-expanded={open} onClick={() => setOpen((o) => !o)} key={phase}>
      <span className={`idot ${info.tone}`} aria-hidden="true">
        {info.tone === "ok" ? <Icon name="check" size={13} /> : null}
      </span>
      <span className="imsg">{open ? info.long : info.short}</span>
    </button>
  );
}
