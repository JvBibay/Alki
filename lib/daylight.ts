import { useEffect, useState } from "react";

/**
 * "Sky of the day": Alki's background follows the clock on the phone, so it follows the country and timezone the person
 * is in, with no location permission and no internet. The hours are typical for the tropics (sunrise about 5:30 to 6,
 * sunset about 17:45 to 18:15); they are not worked out for the exact place and season.
 */
export type Phase = "night" | "dawn" | "day" | "golden" | "dusk";

/** Local hour as a decimal, e.g. 17:30 is 17.5. */
export const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60;

export function phaseOf(d: Date = new Date()): Phase {
  const h = hourOf(d);
  if (h >= 5 && h < 6.75) return "dawn";
  if (h >= 6.75 && h < 16.5) return "day";
  if (h >= 16.5 && h < 18.25) return "golden";
  if (h >= 18.25 && h < 19.5) return "dusk";
  return "night";
}

export const SKY_GRADIENT: Record<Phase, string> = {
  dawn: "linear-gradient(180deg, #2b2d6e 0%, #8a5aa0 35%, #f08a7a 70%, #ffd08a 100%)",
  day: "linear-gradient(180deg, #1e7fe0 0%, #4fa8f0 55%, #a8dcff 100%)",
  golden: "linear-gradient(180deg, #3a3d96 0%, #c2587a 35%, #ff8a4c 70%, #ffc86a 100%)",
  dusk: "linear-gradient(180deg, #0f1550 0%, #3a2a80 45%, #9a3f86 80%, #e0605a 100%)",
  night: "linear-gradient(180deg, #030818 0%, #0b1a4c 55%, #1d3a86 100%)",
};

export const PHASE_LABEL: Record<Phase, string> = { dawn: "Sunrise", day: "Daytime", golden: "Sunset", dusk: "Dusk", night: "Night" };

/** The current phase, re-checked every minute and when the app comes back to the front. */
export function usePhase(): Phase {
  const [phase, setPhase] = useState<Phase>(() => phaseOf());
  useEffect(() => {
    const tick = () => setPhase(phaseOf());
    tick();
    const t = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return phase;
}
