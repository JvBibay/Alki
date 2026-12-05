"use client";

import { useEffect, useRef } from "react";
import type { Ctx } from "@/lib/ui";
import type { Notice } from "@/lib/types";
import Sheet from "./Sheet";
import BadgeCoin from "./BadgeCoin";
import Icon from "./Icon";
import Emoji from "./Emoji";
import { unreadCount } from "@/lib/notices";

function when(at: number): string {
  const mins = Math.floor((Date.now() - at) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return new Date(at).toLocaleDateString("en-PH", { month: "short", day: "numeric" });
}

/** Settings → Notifications: things Kwenta told you about (new badges), newest first. */
export default function Notifications({ ctx }: { ctx: Ctx }) {
  const { k, close } = ctx;
  const list = k.state.settings.notices ?? [];
  // Remember which were unread when the page opened, so they stay highlighted while you read them.
  const wasUnread = useRef(new Set(list.filter((n) => !n.read).map((n) => n.id)));
  const { updateSettings } = k;

  useEffect(() => {
    if (unreadCount(list)) updateSettings({ notices: list.map((n) => (n.read ? n : { ...n, read: true })) });
    // Only when it opens or a new notice arrives while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  /** Opens the place a notice is about. */
  function go(n: Notice) {
    const to = n.go ?? (n.kind === "badge" ? "streak" : null);
    if (to === "budgets") ctx.goTab("plan", "budgets");
    else if (to === "upcoming") ctx.goTab("plan", "upcoming");
    else if (to === "wallet") ctx.goTab("wallet");
    else if (to === "settings") ctx.open({ kind: "settings" });
    else if (to === "streak") ctx.open({ kind: "streak" });
  }

  return (
    <Sheet title="Notifications" onClose={close}>
      {list.length === 0 ? (
        <div className="card">
          <p className="sub" style={{ padding: "14px 0" }}>
            Nothing yet. Badges, payments due, budgets, balance checks and sign-ins show up here.
          </p>
        </div>
      ) : (
        <>
          <div className="card">
            {list.map((n) => (
              <button key={n.id} className={`row rowbtn noticerow${wasUnread.current.has(n.id) ? " unread" : ""}`} onClick={() => go(n)}>
                <span className="bico">
                  {n.kind === "security" ? <Icon name="shield" size={30} /> : n.kind === "alert" ? <span style={{ fontSize: 28 }}><Emoji e={n.icon} /></span> : <BadgeCoin icon={n.icon} tier={n.tier ?? "bronze"} size={44} />}
                </span>
                <div className="main">
                  <div className="t">{n.title}</div>
                  <div className="s">{n.text}</div>
                </div>
                <span className="s">{when(n.at)}</span>
              </button>
            ))}
          </div>
          <button className="btn ghost sm" style={{ marginTop: 12 }} onClick={() => updateSettings({ notices: [] })}>
            Clear all
          </button>
        </>
      )}
      <button className="btn ghost sm" style={{ marginTop: 12 }} onClick={() => ctx.open({ kind: "streak" })}>
        See all badges
      </button>
    </Sheet>
  );
}
