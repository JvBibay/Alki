"use client";

import { type CSSProperties } from "react";
import { bodyArc, hourOf, lightLevel, mixRgb, moonPhase, rgbCss, skyGradient, skyRgb, useClock } from "@/lib/daylight";

/**
 * The live sky behind Alki, drawn to look like a real sky rather than a cartoon: haze toward the horizon, a sun that
 * blooms instead of being a flat disc, clouds made from noise and lit by the color of the sky, a night sky with
 * twinkling stars and a moon that has craters and today's real phase, and hills that fade into the haze with
 * distance. Everything follows the phone's clock (lib/daylight.ts). Nothing is downloaded: it is all drawn here.
 */

/** Small seeded random numbers, so the stars are in the same place on every render. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STARS = (() => {
  const r = rng(11);
  return Array.from({ length: 120 }, (_, i) => ({ x: r() * 100, y: r() * 80, r: 0.3 + r() * r() * 1.25, o: 0.3 + r() * 0.7, tw: i % 4 === 0, d: r() * 5 }));
})();

const abs: CSSProperties = { position: "absolute", left: 0, right: 0, pointerEvents: "none" };

/** The moon at the right phase: a lit shape on a faint dark disc, with soft craters. */
function Moon({ uid, now, light }: { uid: string; now: Date; light: number }) {
  const R = 15;
  const { k, waxing } = moonPhase(now);
  const rx = Math.abs(k) * R;
  // Lit part: one limb is a half circle, the other edge (the terminator) is half an ellipse.
  const outer = waxing ? 1 : 0;
  const inner = waxing ? (k > 0 ? 0 : 1) : k > 0 ? 1 : 0;
  const lit = `M 0 ${-R} A ${R} ${R} 0 0 ${outer} 0 ${R} A ${rx} ${R} 0 0 ${inner} 0 ${-R} Z`;
  return (
    <g transform="translate(60 60)" opacity={1 - light * 0.85}>
      <defs>
        <radialGradient id={`${uid}mg`}>
          <stop offset="0" stopColor="#dfe8ff" stopOpacity=".5" />
          <stop offset=".3" stopColor="#bcd0ff" stopOpacity=".18" />
          <stop offset="1" stopColor="#bcd0ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}md`} cx=".38" cy=".36" r=".8">
          <stop offset="0" stopColor="#fffdf2" />
          <stop offset=".7" stopColor="#e8e3cf" />
          <stop offset="1" stopColor="#bdb8a2" />
        </radialGradient>
        <filter id={`${uid}mb`}>
          <feGaussianBlur stdDeviation=".7" />
        </filter>
        <clipPath id={`${uid}ml`}>
          <path d={lit} />
        </clipPath>
        <clipPath id={`${uid}mc`}>
          <circle r={R} />
        </clipPath>
      </defs>
      <circle r="60" fill={`url(#${uid}mg)`} />
      <circle r={R} fill="#1a2246" opacity=".55" />
      <g clipPath={`url(#${uid}ml)`}>
        <circle r={R} fill={`url(#${uid}md)`} />
        <g filter={`url(#${uid}mb)`} fill="#8f8a78" opacity=".3">
          <ellipse cx="-4" cy="-4" rx="5" ry="4" />
          <ellipse cx="4" cy="3" rx="4.5" ry="3.4" />
          <ellipse cx="-2" cy="7" rx="3" ry="2.2" />
          <ellipse cx="6" cy="-6" rx="2.4" ry="2" />
        </g>
      </g>
      <g clipPath={`url(#${uid}mc)`}>
        <circle r={R} fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="1" />
      </g>
    </g>
  );
}

/** The sun: a bright core with a soft bloom that turns orange and grows as it gets low. */
function Sun({ uid, high }: { uid: string; high: number }) {
  const low = Math.pow(1 - high, 1.4);
  const color = mixRgb([255, 246, 220], [255, 140, 55], low);
  const core = 8 + low * 6;
  return (
    <g transform="translate(110 110)">
      <defs>
        <radialGradient id={`${uid}sb`}>
          <stop offset="0" stopColor={rgbCss(color)} stopOpacity={0.95} />
          <stop offset=".22" stopColor={rgbCss(color)} stopOpacity={0.5} />
          <stop offset=".55" stopColor={rgbCss(color)} stopOpacity={0.14} />
          <stop offset="1" stopColor={rgbCss(color)} stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${uid}sh`}>
          <stop offset="0" stopColor="#fff" stopOpacity="1" />
          <stop offset=".3" stopColor="#fff" stopOpacity=".85" />
          <stop offset=".6" stopColor={rgbCss(color)} stopOpacity=".4" />
          <stop offset="1" stopColor={rgbCss(color)} stopOpacity="0" />
        </radialGradient>
        <filter id={`${uid}sf`}>
          <feGaussianBlur stdDeviation="1" />
        </filter>
      </defs>
      <circle r={110} fill={`url(#${uid}sb)`} />
      <circle r={44 + low * 16} fill={`url(#${uid}sh)`} />
      <circle r={core + 3} fill="#ffffff" filter={`url(#${uid}sf)`} />
    </g>
  );
}

/** Cloud cover made from noise. A slightly lower, darker copy underneath gives each cloud a shaded belly. */
function Clouds({ uid, lit, shade, live, opacity }: { uid: string; lit: [number, number, number]; shade: [number, number, number]; live: boolean; opacity: number }) {
  const layer = (id: string, c: [number, number, number], dy: number) => (
    <svg width="100%" height="100%" style={{ ...abs, top: dy, height: "100%" }} preserveAspectRatio="none" aria-hidden="true">
      <filter id={`${uid}${id}`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.005 0.02" numOctaves="5" seed="4" result="n" />
        <feColorMatrix in="n" type="matrix" values={`0 0 0 0 ${c[0] / 255}  0 0 0 0 ${c[1] / 255}  0 0 0 0 ${c[2] / 255}  4.2 0 0 0 -2.15`} />
        <feGaussianBlur stdDeviation="1.1" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#${uid}${id})`} />
    </svg>
  );
  return (
    <div
      className={live ? "ls-drift" : undefined}
      style={{ position: "absolute", top: 0, bottom: "34%", left: "-8%", right: "-8%", pointerEvents: "none", opacity, WebkitMaskImage: "linear-gradient(to bottom, transparent 0, #000 22%, #000 62%, transparent 100%)", maskImage: "linear-gradient(to bottom, transparent 0, #000 22%, #000 62%, transparent 100%)" }}
    >
      {layer("cs", shade, 3)}
      {layer("cl", lit, 0)}
    </div>
  );
}

export default function LiveSky({ uid, live }: { uid: string; live: boolean }) {
  const now = useClock();
  const hour = hourOf(now);
  const light = lightLevel(hour);
  const [top, mid, bottom] = skyRgb(hour);
  const { body, x, high } = bodyArc(hour);
  const sunUp = body === "sun";

  // Atmosphere: the horizon is hazier and brighter than the sky above it.
  const haze = rgbCss(mixRgb(bottom, [255, 255, 255], 0.15 + 0.2 * light), 0.7);
  const glowA = sunUp ? Math.pow(1 - high, 2) * 0.55 : 0;

  // Clouds are lit by the color of the sky near the horizon, and go dim and blue at night.
  const dayLit = mixRgb([255, 255, 255], bottom, 0.3);
  const litCloud = mixRgb([52, 66, 112], dayLit, light);
  const shadeCloud = mixRgb(litCloud, mixRgb([30, 38, 78], mid, 0.3), 0.45);

  // Hills: the farther, the closer to the horizon's color (aerial perspective); the nearer, the darker.
  const tint = mixRgb([6, 10, 24], [24, 52, 40], light);
  const far = rgbCss(mixRgb(bottom, tint, 0.28));
  const midHill = rgbCss(mixRgb(bottom, tint, 0.55));
  const near = rgbCss(mixRgb(bottom, tint, 0.82));

  // Sun and moon: wide screens see them travel across the sky; on phones they stay in the gap in the header and only rise and set.
  const cxWide = `${Math.round(12 + x * 64)}%`;
  const cy = `${Math.round(14 + (1 - high) * 50)}%`;
  const size = sunUp ? 220 : 120;
  const half = size / 2;
  const bodyStyle = { "--l": `calc(${cxWide} - ${half}px)`, "--t": `calc(${cy} - ${half}px)`, "--ml": `calc(46% - ${half * 0.75}px)`, "--mt": `calc(${cy} - ${half * 0.75}px)`, overflow: "visible", mixBlendMode: sunUp ? "screen" : "normal" } as CSSProperties;

  const starOpacity = Math.max(0, 1 - light * 1.4);

  return (
    <>
      <div style={{ ...abs, top: 0, bottom: 0, background: skyGradient(hour), transition: "background 2s ease" }} />
      {glowA > 0.01 && <div style={{ ...abs, top: 0, bottom: 0, background: `radial-gradient(ellipse 60% 48% at ${cxWide} 64%, rgba(255, 150, 70, ${glowA.toFixed(3)}), rgba(255, 120, 60, 0) 72%)` }} />}
      {starOpacity > 0.01 && (
        <svg width="100%" height="100%" style={{ ...abs, top: 0, bottom: 0, opacity: starOpacity }} aria-hidden="true">
          {STARS.map((s, i) => (
            <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill="#fff" opacity={s.o} className={live && s.tw ? "ls-tw" : undefined} style={s.tw ? { animationDelay: `${s.d}s` } : undefined} />
          ))}
        </svg>
      )}
      <Clouds uid={uid} lit={litCloud} shade={shadeCloud} live={live} opacity={0.3 + 0.7 * light} />
      {/* drawn over the clouds: the sun is brighter than they are, and shines through them */}
      <svg className="bs-feat side-r moves" style={bodyStyle} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {sunUp ? <Sun uid={uid} high={high} /> : <Moon uid={uid} now={now} light={light} />}
      </svg>
      <div style={{ ...abs, top: "38%", bottom: 0, background: `linear-gradient(to top, ${haze}, rgba(255, 255, 255, 0))` }} />
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" style={{ ...abs, bottom: 0, height: "46%", width: "100%" }} aria-hidden="true">
        <path d="M0 100V58C30 48 55 52 85 46C115 40 140 50 170 44C205 37 235 48 270 42C305 36 340 46 370 41C385 39 395 42 400 44V100Z" fill={far} />
      </svg>
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" style={{ ...abs, bottom: 0, height: "34%", width: "100%" }} aria-hidden="true">
        <path d="M0 100V70C40 58 70 66 110 60C150 54 180 68 215 62C250 56 285 66 320 60C350 56 380 62 400 60V100Z" fill={midHill} />
      </svg>
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" style={{ ...abs, bottom: 0, height: "22%", width: "100%" }} aria-hidden="true">
        <path d="M0 100V84C50 74 90 82 140 77C190 72 230 82 280 78C330 74 370 80 400 77V100Z" fill={near} />
      </svg>
      {/* a little film grain keeps the gradients from looking flat and digital */}
      <svg width="100%" height="100%" style={{ ...abs, top: 0, bottom: 0, opacity: 0.07, mixBlendMode: "overlay" }} aria-hidden="true">
        <filter id={`${uid}gr`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="9" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${uid}gr)`} />
      </svg>
    </>
  );
}
