"use client";

import { useEffect, useRef, useState } from "react";
import type { Ctx } from "@/lib/ui";
import type { Notice } from "@/lib/types";
import Sheet, { Modal } from "./Sheet";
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

/** The picture for a notice: the badge coin, a shield, or the reminder's emoji. */
function icon(n: Notice, size: number) {
  if (n.kind === "security") return <Icon name="shield" size={Math.round(size * 0.7)} />;
  if (n.kind === "alert") return <span style={{ fontSize: Math.round(size * 0.65) }}><Emoji e={n.icon} /></span>;
  return <BadgeCoin icon={n.icon} tier={n.tier ?? "bronze"} size={size} />;
}

const GO_LABEL: Record<NonNullable<Notice["go"]>, string> = {
  budgets: "Open budgets",
  upcoming: "Open upcoming bills",
  wallet: "Open wallet",
  account: "Open account and devices",
  plans: "See plans",
  streak: "See all badges",
};

const KIND_LABEL: Record<Notice["kind"], string> = { badge: "Badge", security: "Security", alert: "Reminder" };

/** Settings → Notifications: things Kwenta told you about (new badges), newest first. */
export default function Notifications({ ctx }: { ctx: Ctx }) {
  const { k, close } = ctx;
  const list = k.state.settings.notices ?? [];
  // Remember which were unread when the page opened, so they stay highlighted while you read them.
  const wasUnread = useRef(new Set(list.filter((n) => !n.read).map((n) => n.id)));
  const { updateSettings } = k;
  /** The notice whose details are open. */
  const [openId, setOpenId] = useState<string | null>(null);
  const open = list.find((n) => n.id === openId) ?? null;

  useEffect(() => {
    if (unreadCount(list)) updateSettings({ notices: list.map((n) => (n.read ? n : { ...n, read: true })) });
    // Only when it opens or a new notice arrives while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  const target = (n: Notice) => n.go ?? (n.kind === "badge" ? "streak" : null);

  /** Goes to the place a notice is about. */
  function go(n: Notice) {
    const to = target(n);
    if (to === "budgets") ctx.goTab("plan", "budgets");
    else if (to === "upcoming") ctx.goTab("plan", "upcoming");
    else if (to === "wallet") ctx.goTab("wallet");
    else if (to === "account") ctx.open({ kind: "settings", open: "account" });
    else if (to === "plans") ctx.open({ kind: "settings", open: "plans" });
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
              <button key={n.id} className={`row rowbtn noticerow${wasUnread.current.has(n.id) ? " unread" : ""}`} onClick={() => setOpenId(n.id)}>
                <span className="bico">{icon(n, 44)}</span>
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
      {open && (
        <Modal title={KIND_LABEL[open.kind]} onClose={() => setOpenId(null)}>
          <div className="form" style={{ padding: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span className="bico">{icon(open, 56)}</span>
              <div>
                <div style={{ fontWeight: 800, fontSize: "1.05rem" }}>{open.title}</div>
                <div className="sub">{new Date(open.at).toLocaleString("en-PH", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
              </div>
            </div>
            <p style={{ margin: "14px 0 0", lineHeight: 1.5 }}>{open.text}</p>
            {target(open) && (
              <button className="btn" style={{ marginTop: 16 }} onClick={() => go(open)}>
                {GO_LABEL[target(open)!]}
              </button>
            )}
            <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => { updateSettings({ notices: list.filter((n) => n.id !== open.id) }); setOpenId(null); }}>
              Delete this notification
            </button>
          </div>
        </Modal>
      )}
      <button className="btn ghost sm" style={{ marginTop: 12 }} onClick={() => ctx.open({ kind: "streak" })}>
        See all badges
      </button>
    </Sheet>
  );
}
