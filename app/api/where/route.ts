import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * A rough place (city, country) for the "Where you're logged in" list. The host works it out from the connection and
 * hands it to us in headers; the IP address itself is never read, returned or stored. Off Vercel (local work) there
 * are no such headers and the answer is empty.
 */
const names = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

function clean(v: string | null): string {
  if (!v) return "";
  try {
    return decodeURIComponent(v).replace(/[^\p{L}\p{N} .,'’()-]/gu, "").trim().slice(0, 60);
  } catch {
    return "";
  }
}

export function GET(req: Request) {
  const city = clean(req.headers.get("x-vercel-ip-city"));
  const code = (req.headers.get("x-vercel-ip-country") ?? "").toUpperCase();
  let country = "";
  if (/^[A-Z]{2}$/.test(code)) {
    try {
      country = names?.of(code) ?? code;
    } catch {
      country = code;
    }
  }
  const place = [city, country].filter(Boolean).join(", ");
  return NextResponse.json({ place }, { headers: { "Cache-Control": "no-store" } });
}
