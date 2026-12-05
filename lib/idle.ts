import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Sign out after 3 minutes of inactivity, with a 30 second warning first. "Inactive" means no touch, click, key press or scroll
 * while the app is open. The data stays on the device (it is a sign-out, not an erase); the PIN lock is separate.
 * This sits on top of the longer day-based limits in lib/session.ts.
 */
/** Minutes without activity before the warning. The same for everyone: it is a safety rule, not a preference. */
export const IDLE_MINUTES = 3;
/** How long the warning counts down before the sign-out happens. */
export const IDLE_WARN_SEC = 30;

export type IdleState = { phase: "active" } | { phase: "warning"; secondsLeft: number } | { phase: "expired" };

/** Where things stand after `idleMs` without activity. */
export function idleState(idleMs: number, limitMin = IDLE_MINUTES, warnSec = IDLE_WARN_SEC): IdleState {
  const limit = limitMin * 60_000;
  if (idleMs < limit) return { phase: "active" };
  const left = Math.ceil((limit + warnSec * 1000 - idleMs) / 1000);
  return left > 0 ? { phase: "warning", secondsLeft: left } : { phase: "expired" };
}

const EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll", "mousemove"] as const;

/**
 * While `active`, watches for inactivity. Returns the seconds left while the warning is showing (otherwise null) and
 * `stay`, which counts as activity. `onExpire` runs once when the countdown ends.
 */
export function useIdleSignOut(active: boolean, onExpire: () => void) {
  const last = useRef(Date.now());
  const warning = useRef(false);
  const fired = useRef(false);
  const expire = useRef(onExpire);
  expire.current = onExpire;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const stay = useCallback(() => {
    last.current = Date.now();
    warning.current = false;
    setSecondsLeft(null);
  }, []);

  useEffect(() => {
    if (!active) return;
    last.current = Date.now();
    fired.current = false;
    // Activity behind the warning doesn't cancel it: only "Stay signed in" does.
    const mark = () => {
      if (!warning.current) last.current = Date.now();
    };
    EVENTS.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    const tick = () => {
      const s = idleState(Date.now() - last.current);
      if (s.phase === "expired") {
        if (!fired.current) {
          fired.current = true;
          warning.current = false;
          setSecondsLeft(null);
          expire.current();
        }
      } else if (s.phase === "warning") {
        warning.current = true;
        setSecondsLeft(s.secondsLeft);
      } else if (warning.current) {
        warning.current = false;
        setSecondsLeft(null);
      }
    };
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      EVENTS.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
    };
  }, [active]);

  return { secondsLeft, stay };
}
