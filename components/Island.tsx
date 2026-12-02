"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";
import { EmojiText } from "./Emoji";
import { useConnection } from "./Connection";
import { inAndroidApp } from "@/lib/nativeReminders";

export interface IslandToast {
  id: number;
  msg: string;
  undo?: () => void;
}

/**
 * A pill at the top of the screen, like the phone's "dynamic island". It shows what just happened (a saved entry with Undo)
 * and, when the Home header isn't showing it, the connection: offline (changes are kept on this device), back online and
 * syncing, then "synced". Tap the connection pill to read more. A message takes the pill first; the status returns after.
 * Inside the Android app the message hangs just under the status bar, so the phone's own icons stay uncovered.
 */
export default function Island({ toast, onDismiss, hideStatus = false }: { toast?: IslandToast | null; onDismiss?: () => void; hideStatus?: boolean }) {
  const conn = useConnection();
  const [open, setOpen] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => setNative(inAndroidApp()), []);

  // A tapped pill reads out in full for a few seconds.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setOpen(false), 4500);
    return () => window.clearTimeout(t);
  }, [open]);
  useEffect(() => setOpen(false), [conn?.short, toast?.id]);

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

  if (!conn || hideStatus) return null;

  return (
    <button type="button" className={`island status ${conn.tone}${native ? " native" : ""}${open ? " open" : ""}`} role="status" aria-live="polite" aria-expanded={open} onClick={() => setOpen((o) => !o)} key={conn.short}>
      <span className={`idot ${conn.tone}`} aria-hidden="true">
        {conn.tone === "ok" ? <Icon name="check" size={13} /> : null}
      </span>
      <span className="imsg">{open ? conn.long : conn.short}</span>
    </button>
  );
}
