import { useEffect, useState } from "react";

/**
 * "Sky of the day": Alki's background follows the clock on the phone, so it follows the country and timezone the person
 * is in, with no location permission and no internet. The sky colors blend smoothly from sunrise through morning, noon,
 * afternoon, sunset and dusk to night, and the sun and moon travel across it. The times are typical for the tropics
 * (sunrise about 5:30 to 6, sunset about 17:45 to 18:15); they are not worked out for the exact place and season.
 */
export type Phase = "night" | "dawn" | "morning" | "noon" | "afternoon" | "golden" | "dusk";

/** Local hour as a decimal, e.g. 17:30 is 17.5. */
export const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60;

export function phaseOf(d: Date = new Date()): Phase {
  const h = hourOf(d);
  if (h >= 5 && h < 6.5) return "dawn";
  if (h >= 6.5 && h < 11) return "morning";
  if (h >= 11 && h < 14) return "noon";
  if (h >= 14 && h < 16.5) return "afternoon";
  if (h >= 16.5 && h < 18.25) return "golden";
  if (h >= 18.25 && h < 19.5) return "dusk";
  return "night";
}

export const PHASE_LABEL: Record<Phase, string> = {
  dawn: "Sunrise",
  morning: "Morning",
  noon: "Midday",
  afternoon: "Afternoon",
  golden: "Sunset",
  dusk: "Dusk",
  night: "Night",
};

type Rgb = [number, number, number];
type Sky = [Rgb, Rgb, Rgb]; // top, middle, bottom

const hex = (s: string): Rgb => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const sky = (a: string, b: string, c: string): Sky => [hex(a), hex(b), hex(c)];

/** The sky at certain hours; everything in between is blended. The last key repeats the first so midnight wraps round. */
const KEYS: [number, Sky][] = [
  [0, sky("#030818", "#0b1a4c", "#1d3a86")],
  [4.75, sky("#030818", "#0b1a4c", "#1d3a86")],
  [5.5, sky("#2b2d6e", "#b0608a", "#ffb27a")], // first light
  [6.5, sky("#4a68c0", "#f0a08a", "#ffd9a0")], // sunrise
  [8, sky("#3a8ae6", "#7cc0f5", "#cfeaff")], // morning
  [12, sky("#1e6fd8", "#3f9cf0", "#9fd8ff")], // midday
  [15, sky("#3c82d8", "#79b4ee", "#f3e2c0")], // afternoon
  [16.75, sky("#4a4a9c", "#e0705a", "#ffc070")], // golden hour
  [18, sky("#3a2f86", "#c2587a", "#ff9a5a")], // sunset
  [18.75, sky("#0f1550", "#5a3a8a", "#d0566a")], // dusk
  [19.75, sky("#030818", "#0b1a4c", "#1d3a86")],
  [24, sky("#030818", "#0b1a4c", "#1d3a86")],
];

export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as Rgb;
export const rgbCss = (c: Rgb, alpha = 1) => (alpha === 1 ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`);

/** The three sky colors (top, middle, bottom) at this hour, as numbers. */
export function skyRgb(hour: number): Sky {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && h >= KEYS[i + 1][0]) i++;
  const [h0, s0] = KEYS[i];
  const [h1, s1] = KEYS[i + 1];
  const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  return [mixRgb(s0[0], s1[0], t), mixRgb(s0[1], s1[1], t), mixRgb(s0[2], s1[2], t)];
}

/** The three sky colors (top, middle, bottom) at this hour. */
export function skyColors(hour: number): [string, string, string] {
  const [a, b, c] = skyRgb(hour);
  return [rgbCss(a), rgbCss(b), rgbCss(c)];
}

/** How much daylight there is, 0 (full night) to 1 (full day): ramps up over first light and down over dusk. */
export function lightLevel(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const ramp = (x: number) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };
  if (h < 12) return ramp((h - 5) / 2.2);
  return 1 - ramp((h - 17.6) / 2.2);
}

/**
 * The moon's phase for a date: `age` 0 = new, 0.5 = full; `k` = cos of the phase angle (1 new, -1 full), which sets how
 * far the shadow's edge curves. Worked out from the known new moon of 6 January 2000 and the 29.53 day cycle.
 */
export function moonPhase(d: Date = new Date()): { age: number; k: number; waxing: boolean } {
  const days = (d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000;
  const age = (((days / 29.530588853) % 1) + 1) % 1;
  return { age, k: Math.cos(2 * Math.PI * age), waxing: age < 0.5 };
}

export function skyGradient(hour: number): string {
  const [a, b, c] = skyColors(hour);
  return `linear-gradient(180deg, ${a} 0%, ${b} 55%, ${c} 100%)`;
}

/**
 * Where the sun (or moon) is in its arc across the sky: 0 at the left edge, 1 at the right, and how high (0 = low on
 * the horizon, 1 = highest). `null` when it is below the horizon. The sun is up 5:45 to 18:15, the moon the rest.
 */
export function bodyArc(hour: number): { body: "sun" | "moon"; x: number; high: number } {
  const h = ((hour % 24) + 24) % 24;
  const day = h >= 5.75 && h < 18.25;
  const t = day ? (h - 5.75) / 12.5 : ((h >= 18.25 ? h - 18.25 : h + 5.75) / 11.5);
  return { body: day ? "sun" : "moon", x: t, high: Math.sin(Math.PI * Math.min(1, Math.max(0, t))) };
}

/** The current time, refreshed every minute and when the app comes back to the front. */
export function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const t = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

export function usePhase(): Phase {
  return phaseOf(useClock());
}
