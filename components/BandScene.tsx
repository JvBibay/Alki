"use client";

import { createContext, memo, useContext, useId, type ReactNode } from "react";
import { bodyArc, hourOf, phaseOf, skyGradient, useClock } from "@/lib/daylight";

/**
 * Alki's scene stretched across a whole header band, as a landscape.
 * Built from layers that work at any width: a CSS sky, strips that repeat sideways
 * (ground, skyline, flags, stars), and a few single features (sun, moon, parol) placed
 * in the open middle, away from the greeting on the left and Alki on the right.
 * A soft shade on the left keeps the white header text readable.
 */

type StripPos = "top" | "bottom" | "fill";

/** Whether the scene moves (Alki's "motion" setting, and the phone's reduced-motion setting, both turn it off). */
const Live = createContext(true);

/**
 * A repeating strip. With `drift`, the pattern slides by exactly one tile (x, y) every `dur` seconds, so
 * it loops with no visible jump: falling rain, drifting clouds, rising fireflies.
 */
function Strip({ uid, name, w, h, pos, children, opacity = 1, drift, cls }: { uid: string; name: string; w: number; h: number; pos: StripPos; children: ReactNode; opacity?: number; drift?: { x: number; y: number; dur: number }; cls?: string }) {
  const id = `${uid}${name}`;
  const live = useContext(Live);
  const moving = live && !!drift;
  // Sliding is done in CSS (a GPU transform of the whole layer), not by animating the SVG pattern, which
  // would be repainted every frame. The layer is made one tile bigger and slides exactly one tile, so it loops without a jump.
  const dx = drift?.x ?? 0;
  const dy = drift?.y ?? 0;
  const style: Record<string, string | number> = { opacity };
  if (moving) {
    style.width = `calc(100% + ${Math.abs(dx)}px)`;
    if (pos === "fill") style.height = `calc(100% + ${Math.abs(dy)}px)`;
    if (dx > 0) style.left = -dx;
    if (dy > 0 && pos === "fill") style.top = -dy;
    style["--dx"] = `${dx}px`;
    style["--dy"] = `${dy}px`;
    style["--dur"] = `${drift!.dur}s`;
  }
  return (
    <svg className={`bs-strip ${pos} bs-${name}${cls ? ` ${cls}` : ""}${moving ? " bs-slide" : ""}`} width="100%" height={pos === "fill" ? "100%" : h} style={style} aria-hidden="true">
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={w} height={h}>
          {children}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/**
 * A single sky feature. `left`/`top` place it on wide screens; on phones the header is
 * crowded, so `m` moves it into the gap in the top row (between the streak pill and the buttons).
 */
function Feature({
  left,
  top,
  bottom,
  m,
  side,
  w,
  h,
  name,
  children,
}: {
  name?: string;
  left: string;
  top?: string;
  bottom?: string;
  m?: [string, string];
  /** Where it goes on a stage, where Alki stands in the middle: the left or right side. */
  side: "l" | "r";
  w: number;
  h: number;
  children: ReactNode;
}) {
  const style: Record<string, string | undefined> = { "--l": left, "--t": top, bottom };
  if (m) {
    style["--ml"] = m[0];
    style["--mt"] = m[1];
  }
  return (
    <svg className={`bs-feat side-${side}${m ? " moves" : ""}${name ? ` bs-${name}` : ""}`} style={style} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {children}
    </svg>
  );
}

const sparkle = (x: number, y: number, s: number) => `M${x} ${y - s}l${s * 0.28} ${s * 0.72} ${s * 0.72} ${s * 0.28}-${s * 0.72} ${s * 0.28}-${s * 0.28} ${s * 0.72}-${s * 0.28}-${s * 0.72}-${s * 0.72}-${s * 0.28} ${s * 0.72}-${s * 0.28}z`;

const Stars = ({ uid, w = 90, h = 70 }: { uid: string; w?: number; h?: number }) => (
  <Strip uid={uid} name="stars" w={w} h={h} pos="fill">
    <circle cx="8" cy="10" r="1" fill="#fff" opacity=".9" />
    <circle cx="40" cy="24" r=".8" fill="#fff" opacity=".7" />
    <circle cx="70" cy="8" r="1.2" fill="#fff" opacity=".85" />
    <circle cx="24" cy="48" r=".9" fill="#fff" opacity=".6" />
    <circle cx="62" cy="56" r="1" fill="#fff" opacity=".75" />
    <path d={sparkle(52, 36, 3)} fill="#fff" opacity=".8" />
  </Strip>
);

const parol = (x: number, y: number, s: number, c: string, c2: string) => (
  <g>
    <circle cx={x} cy={y} r={s * 1.5} fill={c} opacity=".18" />
    <path
      d={`M${x} ${y - s}l${s * 0.3} ${s * 0.6} ${s * 0.65} ${s * 0.1}-${s * 0.48} ${s * 0.45} ${s * 0.12} ${s * 0.66}-${s * 0.59}-${s * 0.31}-${s * 0.59} ${s * 0.31} ${s * 0.12}-${s * 0.66}-${s * 0.48}-${s * 0.45} ${s * 0.65}-${s * 0.1}z`}
      fill={c}
      stroke={c2}
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <circle cx={x} cy={y + s * 0.15} r={s * 0.24} fill="#fff7cc" />
    <path d={`M${x - s * 0.3} ${y + s * 0.85}l-${s * 0.15} ${s * 0.9}M${x} ${y + s * 0.85}v${s}M${x + s * 0.3} ${y + s * 0.85}l${s * 0.15} ${s * 0.9}`} stroke={c} strokeWidth="1.6" strokeLinecap="round" />
  </g>
);

// ---------- helpers for the richer, layered scenes ----------

/** Small seeded random numbers, so a skyline looks the same on every render (and every tile repeats exactly). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Stop = [string, string, number?];
const Lg = ({ id, stops, x2 = "0", y2 = "1" }: { id: string; stops: Stop[]; x2?: string; y2?: string }) => (
  <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
    {stops.map(([o, c, op], i) => (
      <stop key={i} offset={o} stopColor={c} stopOpacity={op ?? 1} />
    ))}
  </linearGradient>
);
const Rg = ({ id, stops }: { id: string; stops: Stop[] }) => (
  <radialGradient id={id}>
    {stops.map(([o, c, op], i) => (
      <stop key={i} offset={o} stopColor={c} stopOpacity={op ?? 1} />
    ))}
  </radialGradient>
);

interface Block {
  x: number;
  w: number;
  top: number;
  ant: boolean;
}
/** Buildings that exactly fill one tile width, so the skyline repeats with no gap or overlap. */
const blockCache = new Map<string, Block[]>();
function blocks(w: number, h: number, seed: number, minW: number, maxW: number, minH: number, maxH: number): Block[] {
  const key = [w, h, seed, minW, maxW, minH, maxH].join();
  const hit = blockCache.get(key);
  if (hit) return hit;
  const r = rng(seed);
  const out: Block[] = [];
  let x = 0;
  while (x < w) {
    let bw = Math.round(minW + r() * (maxW - minW));
    if (w - x - bw < minW) bw = w - x;
    out.push({ x, w: bw, top: Math.round(h - (minH + r() * (maxH - minH))), ant: r() < 0.28 });
    x += bw;
  }
  blockCache.set(key, out);
  return out;
}
/** Window positions for each building, split into steady ones and two groups that blink in turn. */
const windowCache = new WeakMap<Block[], { x: number; y: number; g: "s" | 0 | 1 }[]>();
function windowsOf(bs: Block[], h: number, seed: number) {
  const hit = windowCache.get(bs);
  if (hit) return hit;
  const r = rng(seed);
  const out: { x: number; y: number; g: "s" | 0 | 1 }[] = [];
  for (const b of bs) {
    const cols = Math.floor((b.w - 3) / 5);
    const rows = Math.floor((h - b.top - 7) / 7);
    for (let ri = 0; ri < rows; ri++)
      for (let c = 0; c < cols; c++) {
        if (r() > 0.46) continue;
        const k = r();
        out.push({ x: b.x + 2.5 + c * 5, y: b.top + 5 + ri * 7, g: k < 0.45 ? "s" : k < 0.73 ? 0 : 1 });
      }
  }
  windowCache.set(bs, out);
  return out;
}

/** One skyline layer: gradient-lit buildings plus their windows (steady ones inside, blinking ones as separate layers that match exactly). */
function Skyline({
  uid, name, w, h, seed, minW, maxW, minH, maxH, top, bottom, rim, win, beacon, neon, opacity,
}: {
  uid: string; name: string; w: number; h: number; seed: number; minW: number; maxW: number; minH: number; maxH: number;
  top: string; bottom: string; rim: string; win?: string; beacon?: boolean; neon?: boolean; opacity?: number;
}) {
  const bs = blocks(w, h, seed, minW, maxW, minH, maxH);
  const wins = win ? windowsOf(bs, h, seed + 7) : [];
  const g = `${uid}${name}g`;
  const dot = (k: string, list: typeof wins, op: number) =>
    list.map((q, i) => <rect key={`${k}${i}`} x={q.x} y={q.y} width="2.6" height="3.6" rx=".4" fill={win} opacity={op} />);
  return (
    <>
      <Strip uid={uid} name={name} w={w} h={h} pos="bottom" opacity={opacity}>
        <defs>
          <Lg id={g} stops={[["0", top], ["1", bottom]]} />
        </defs>
        {bs.map((b, i) => (
          <g key={i}>
            <rect x={b.x} y={b.top} width={b.w} height={h - b.top + 1} fill={`url(#${g})`} />
            <rect x={b.x} y={b.top} width={b.w} height="1.6" fill={rim} opacity=".55" />
            <rect x={b.x} y={b.top} width="1.2" height={h - b.top} fill={rim} opacity=".18" />
            {b.ant && <path d={`M${b.x + b.w / 2} ${b.top}v-9`} stroke={bottom} strokeWidth="1.2" />}
            {neon && i % 4 === 1 && (
              <g>
                <rect x={b.x + 3} y={b.top + 8} width={Math.max(5, b.w - 8)} height="3" rx="1" fill="#ff5fb0" opacity=".28" />
                <rect x={b.x + 4} y={b.top + 8.8} width={Math.max(3, b.w - 10)} height="1.4" rx=".7" fill="#ff8fc9" opacity=".95" />
              </g>
            )}
          </g>
        ))}
        {dot("s", wins.filter((q) => q.g === "s"), 0.7)}
      </Strip>
      {win &&
        ([0, 1] as const).map((grp) => (
          <Strip key={grp} uid={uid} name={`${name}w${grp}`} cls={`bs-win${grp}`} w={w} h={h} pos="bottom" opacity={opacity}>
            {dot(`g${grp}`, wins.filter((q) => q.g === grp), 0.95)}
          </Strip>
        ))}
      {beacon && (
        <Strip uid={uid} name={`${name}b`} cls="bs-beacon" w={w} h={h} pos="bottom">
          {bs.filter((b) => b.ant).map((b, i) => (
            <g key={i}>
              <circle cx={b.x + b.w / 2} cy={b.top - 9} r="4" fill="#ff3030" opacity=".25" />
              <circle cx={b.x + b.w / 2} cy={b.top - 9} r="1.4" fill="#ff5050" />
            </g>
          ))}
        </Strip>
      )}
    </>
  );
}

/** A palm tree silhouette: a curved trunk and a crown of fronds. */
function Palm({ x, y, h, lean, c }: { x: number; y: number; h: number; lean: number; c: string }) {
  const tx = x + lean;
  const ty = y - h;
  return (
    <g>
      <path d={`M${x} ${y}Q${x + lean * 0.2} ${y - h * 0.55} ${tx} ${ty}`} stroke={c} strokeWidth="3.4" fill="none" strokeLinecap="round" />
      <g fill={c} transform={`translate(${tx} ${ty})`}>
        {[-165, -130, -95, -55, -20, 15, 195].map((a, i) => (
          <path key={i} d="M0 0q10-10 26-4-10 1-17 9z" transform={`rotate(${a})`} />
        ))}
        <circle cx="0" cy="2" r="2.4" />
      </g>
    </g>
  );
}

/** "#rrggbb" and an opacity as rgba(): plain CSS colors work on every browser and old Android web view. */
const rgba = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;
/** A full-width soft gradient (mist, haze, glow). Plain CSS, because a gradient tiled as an SVG pattern shows faint seams. */
const Fade = ({ h, color, from = 0, to, side = "bottom" }: { h: number; color: string; from?: number; to: number; side?: "top" | "bottom" }) => (
  <div className={`bs-fade ${side}`} style={{ height: h, background: `linear-gradient(180deg, ${rgba(color, from)}, ${rgba(color, to)})` }} />
);

/** Soft sunbeams: a few long, faint shafts that slant down from the top. */
const Beams = ({ uid, color, op = 0.16, dur = 90 }: { uid: string; color: string; op?: number; dur?: number }) => (
  <Strip uid={uid} name="rays" w={260} h={200} pos="fill" opacity={0.9} drift={{ x: 260, y: 0, dur }}>
    <defs>
      <Lg id={`${uid}rayg`} stops={[["0", color, op], ["1", color, 0]]} />
    </defs>
    <path d="M70 0L104 0L58 200L14 200Z" fill={`url(#${uid}rayg)`} />
    <path d="M150 0L172 0L146 200L116 200Z" fill={`url(#${uid}rayg)`} opacity=".7" />
    <path d="M208 0L238 0L214 200L176 200Z" fill={`url(#${uid}rayg)`} opacity=".85" />
  </Strip>
);

/** Out-of-focus lights: big soft discs in a few colors that twinkle. */
const Bokeh = ({ uid, name = "bokeh", colors, w = 220, h = 120, pos = "fill", opacity = 0.8, drift }: { uid: string; name?: string; colors: string[]; w?: number; h?: number; pos?: StripPos; opacity?: number; drift?: { x: number; y: number; dur: number } }) => {
  const r = rng(w + h);
  return (
    <Strip uid={uid} name={name} w={w} h={h} pos={pos} opacity={opacity} drift={drift}>
      <defs>
        {colors.map((c, i) => (
          <Rg key={i} id={`${uid}${name}${i}`} stops={[["0", c, 0.85], ["0.6", c, 0.35], ["1", c, 0]]} />
        ))}
      </defs>
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={16 + Math.round(r() * (w - 32))} cy={16 + Math.round(r() * (h - 32))} r={5 + Math.round(r() * 9)} fill={`url(#${uid}${name}${i % colors.length})`} />
      ))}
    </Strip>
  );
};

const SKY: Record<string, string> = {
  classic: "linear-gradient(160deg, #0f5a35 0%, #1f9a55 45%, #6fe0a0 100%)",
  grove: "linear-gradient(180deg, #0f3a24 0%, #1f6a3c 45%, #6fae5a 100%)",
  beach: "linear-gradient(180deg, #2a1c58 0%, #7d3a86 30%, #e0605a 62%, #ffb064 88%, #ffd88a 100%)",
  rain: "linear-gradient(180deg, #1c2431 0%, #35435a 55%, #4b5b74 100%)",
  fiesta: "linear-gradient(180deg, #1347b8 0%, #2f7fe0 55%, #62b2f0 100%)",
  city: "linear-gradient(180deg, #0c0a30 0%, #231768 38%, #6a2788 70%, #d24f8c 100%)",
  night: "linear-gradient(180deg, #030818 0%, #0b1a4c 55%, #1d3a86 100%)",
  pasko: "linear-gradient(180deg, #060b30 0%, #14246a 60%, #2a2f86 100%)",
  // Placeholder: "Sky of the day" picks its real sky from the clock (TodayScene).
  today: "linear-gradient(180deg, #1e7fe0 0%, #4fa8f0 55%, #a8dcff 100%)",
};

function Layers({ id, uid }: { id: string; uid: string }) {
  switch (id) {
    case "classic":
      return (
        <>
          <Beams uid={uid} color="#eafff0" op={0.2} dur={70} />
          <Bokeh uid={uid} colors={["#c8ffd9", "#fff8c4", "#9dffc4"]} w={240} h={150} opacity={0.55} drift={{ x: 0, y: -150, dur: 26 }} />
          <Strip uid={uid} name="spark" w={120} h={80} pos="fill" opacity={0.6} drift={{ x: 0, y: -80, dur: 22 }}>
            <path d={sparkle(20, 20, 5)} fill="#fff" />
            <path d={sparkle(84, 54, 3.5)} fill="#fff" />
            <circle cx="60" cy="14" r="1.2" fill="#fff" />
            <circle cx="104" cy="28" r="1" fill="#fff" />
          </Strip>
          <Fade h={70} color="#d8ffe6" to={0.38} />
        </>
      );
    case "grove": {
      const stalk = (x: number, y: number, w: number, hh: number, nodes: number[], leaves: number[], dark: string, mid: string, light: string) => (
        <g>
          <rect x={x} y={y} width={w} height={hh} rx={w / 2.4} fill={`url(#${uid}bam)`} />
          <rect x={x + w * 0.18} y={y} width={w * 0.2} height={hh} fill={light} opacity=".45" />
          {nodes.map((n, i) => (
            <g key={i}>
              <rect x={x - 1.6} y={y + n} width={w + 3.2} height="3.6" rx="1.8" fill={dark} />
              <rect x={x - 1} y={y + n} width={w + 2} height="1.1" rx=".5" fill={light} opacity=".55" />
            </g>
          ))}
          {leaves.map((n, i) => {
            const dir = i % 2 ? -1 : 1;
            return <path key={i} d={`M${x + w / 2} ${y + n}c${dir * 12}-9 ${dir * 26}-9 ${dir * 34}-3-${dir * 10} 7-${dir * 22} 9-${dir * 34} 3z`} fill={mid} opacity=".92" />;
          })}
        </g>
      );
      return (
        <>
          <Strip uid={uid} name="far" w={110} h={200} pos="bottom" opacity={0.42}>
            <defs>
              <Lg id={`${uid}bamf`} x2="1" y2="0" stops={[["0", "#b6e29a"], ["1", "#6fa05a"]]} />
            </defs>
            <rect x="14" y="0" width="7" height="200" rx="3" fill={`url(#${uid}bamf)`} />
            <path d="M14 52h7M14 104h7M14 156h7" stroke="#4d7a3a" strokeWidth="1.6" />
            <rect x="62" y="30" width="6" height="170" rx="3" fill={`url(#${uid}bamf)`} />
            <path d="M62 80h6M62 130h6" stroke="#4d7a3a" strokeWidth="1.6" />
            <rect x="92" y="60" width="5" height="140" rx="2.5" fill={`url(#${uid}bamf)`} />
          </Strip>
          <Beams uid={uid} color="#fff6c8" op={0.22} dur={80} />
          <Strip uid={uid} name="near" w={150} h={190} pos="bottom">
            <defs>
              <Lg id={`${uid}bam`} x2="1" y2="0" stops={[["0", "#9ad24a"], ["0.35", "#4f9a22"], ["1", "#245c10"]]} />
            </defs>
            {stalk(10, 0, 13, 190, [38, 86, 134, 176], [38, 134], "#1f4a0c", "#3f9a2c", "#d6f58a")}
            {stalk(70, 24, 10, 166, [30, 78, 126], [78], "#1f4a0c", "#3f9a2c", "#d6f58a")}
            {stalk(112, 8, 12, 182, [44, 92, 140], [44, 140], "#1f4a0c", "#3f9a2c", "#d6f58a")}
          </Strip>
          <Strip uid={uid} name="flies" w={110} h={90} pos="fill" opacity={0.9} drift={{ x: 110, y: -90, dur: 16 }}>
            <defs>
              <Rg id={`${uid}fly`} stops={[["0", "#fff7a8", 1], ["0.4", "#fde047", 0.5], ["1", "#fde047", 0]]} />
            </defs>
            <circle cx="30" cy="30" r="5" fill={`url(#${uid}fly)`} />
            <circle cx="86" cy="62" r="4" fill={`url(#${uid}fly)`} />
            <circle cx="64" cy="18" r="3" fill={`url(#${uid}fly)`} />
          </Strip>
          <Fade h={60} color="#e8ffd6" to={0.34} />
        </>
      );
    }
    case "beach":
      return (
        <>
          <Strip uid={uid} name="bclouds" w={360} h={90} pos="top" opacity={0.85} drift={{ x: 360, y: 0, dur: 140 }}>
            <defs>
              <Lg id={`${uid}cl`} x2="1" y2="0" stops={[["0", "#ffb084", 0], ["0.5", "#ffd0a0", 0.85], ["1", "#ff8a78", 0]]} />
            </defs>
            <ellipse cx="70" cy="38" rx="62" ry="6" fill={`url(#${uid}cl)`} />
            <ellipse cx="96" cy="50" rx="40" ry="4" fill={`url(#${uid}cl)`} opacity=".7" />
            <ellipse cx="250" cy="22" rx="70" ry="5" fill={`url(#${uid}cl)`} />
            <ellipse cx="280" cy="64" rx="48" ry="5" fill={`url(#${uid}cl)`} opacity=".8" />
            <ellipse cx="170" cy="76" rx="30" ry="3.4" fill={`url(#${uid}cl)`} opacity=".6" />
          </Strip>
          <Feature name="sun" left="52%" bottom="48px" side="l" w={150} h={100}>
            <defs>
              <Rg id={`${uid}sg`} stops={[["0", "#fff2b0", 0.95], ["0.25", "#ffc766", 0.55], ["1", "#ff8a4c", 0]]} />
            </defs>
            <circle cx="75" cy="64" r="62" fill={`url(#${uid}sg)`} />
            <circle cx="75" cy="64" r="21" fill="#fff0b8" />
            <circle cx="75" cy="64" r="21" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.4" />
          </Feature>
          <Feature name="birds" left="34%" top="24%" m={["30%", "14px"]} side="r" w={70} h={26}>
            <path d="M6 14c4-5 8-5 11 0M24 8c3-4 7-4 10 0M46 17c3-4 6-4 9 0M56 7c2-3 5-3 7 0" stroke="#3b1d3f" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity=".75" />
          </Feature>
          <Strip uid={uid} name="sea" w={320} h={84} pos="bottom">
            <defs>
              <Lg id={`${uid}seag`} stops={[["0", "#e48a64"], ["0.12", "#4f6fae"], ["0.55", "#244c88"], ["1", "#173764"]]} />
              <Lg id={`${uid}sand`} stops={[["0", "#d9a06a"], ["1", "#8a5a3c"]]} />
            </defs>
            <path d="M190 14c12-9 26-10 36-4l10 4z" fill="#5a2f6e" opacity=".85" />
            <rect y="12" width="320" height="46" fill={`url(#${uid}seag)`} />
            <path d="M12 22h30M96 28h38M170 20h26M236 30h34M60 40h26M150 44h34M264 46h30" stroke="#cfe6ff" strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
            <path d="M0 58c26-7 52 5 80-1s56-8 80-2 56 6 80 0 54-6 80 3v28H0z" fill={`url(#${uid}sand)`} />
            <path d="M0 58c26-7 52 5 80-1s56-8 80-2 56 6 80 0 54-6 80 3" stroke="#fff" strokeWidth="2.2" fill="none" opacity=".75" />
            <path d="M0 63c26-6 52 4 80-1s56-7 80-2 56 5 80 0 54-5 80 2" stroke="#fff" strokeWidth="1" fill="none" opacity=".35" />
          </Strip>
          <Feature name="glint" left="52%" bottom="36px" side="l" w={150} h={36}>
            <defs>
              <Lg id={`${uid}gl`} x2="1" y2="0" stops={[["0", "#ffd98a", 0], ["0.5", "#fff0b8", 0.95], ["1", "#ffd98a", 0]]} />
            </defs>
            {[[75, 3, 40], [75, 10, 54], [75, 17, 36], [75, 24, 60], [75, 31, 30]].map(([cx, y, w], i) => (
              <rect key={i} x={cx - w / 2} y={y} width={w} height="2.2" rx="1.1" fill={`url(#${uid}gl)`} />
            ))}
          </Feature>
        </>
      );
    case "rain":
      return (
        <>
          <Fade h={60} color="#0c1018" from={0.95} to={0} side="top" />
          <Strip uid={uid} name="rclouds" w={300} h={84} pos="top" drift={{ x: 300, y: 0, dur: 90 }}>
            <defs>
              <Rg id={`${uid}rcb`} stops={[["0", "#566379", 0.95], ["1", "#566379", 0]]} />
            </defs>
            {[[38, 24, 34], [86, 14, 40], [134, 28, 32], [186, 12, 44], [232, 26, 36], [268, 16, 30]].map(([cx, cy, r], i) => (
              <circle key={i} cx={cx} cy={cy} r={r} fill={`url(#${uid}rcb)`} />
            ))}
          </Strip>
          <Skyline uid={uid} name="rcity" w={280} h={88} seed={61} minW={16} maxW={34} minH={26} maxH={78} top="#4c5b74" bottom="#2c384c" rim="#9fb4d4" win="#ffd58a" opacity={0.7} />
          <Strip uid={uid} name="drops" w={46} h={46} pos="fill" opacity={0.55} drift={{ x: 0, y: 46, dur: 0.8 }}>
            <path d="M10 4l-1.6 7M32 20l-1.6 7M18 34l-1.6 7M42 2l-1.6 7" stroke="#b9d8ff" strokeWidth="1.2" strokeLinecap="round" />
          </Strip>
          <Strip uid={uid} name="drops2" w={70} h={70} pos="fill" opacity={0.75} drift={{ x: 0, y: 70, dur: 0.6 }}>
            <path d="M14 8l-2.6 11M50 30l-2.6 11M30 52l-2.6 11M62 4l-2.6 11" stroke="#d6e8ff" strokeWidth="1.8" strokeLinecap="round" />
          </Strip>
          <Strip uid={uid} name="street" w={200} h={46} pos="bottom">
            <defs>
              <Lg id={`${uid}st`} stops={[["0", "#222c3b"], ["1", "#0d121b"]]} />
              <Lg id={`${uid}rf1`} stops={[["0", "#ff6fb5", 0.7], ["1", "#ff6fb5", 0]]} />
              <Lg id={`${uid}rf2`} stops={[["0", "#5fd0ff", 0.7], ["1", "#5fd0ff", 0]]} />
              <Lg id={`${uid}rf3`} stops={[["0", "#ffc860", 0.7], ["1", "#ffc860", 0]]} />
            </defs>
            <rect y="6" width="200" height="40" fill={`url(#${uid}st)`} />
            <rect y="6" width="200" height="1.6" fill="#7e93b4" opacity=".35" />
            <rect x="24" y="8" width="6" height="34" fill={`url(#${uid}rf1)`} />
            <rect x="78" y="8" width="5" height="30" fill={`url(#${uid}rf2)`} />
            <rect x="132" y="8" width="7" height="36" fill={`url(#${uid}rf3)`} />
            <rect x="168" y="8" width="4" height="26" fill={`url(#${uid}rf1)`} />
          </Strip>
          <Strip uid={uid} name="puddle" w={140} h={22} pos="bottom">
            <ellipse cx="40" cy="12" rx="24" ry="3.4" fill="#8cbcf0" opacity=".4" />
            <ellipse cx="40" cy="12" rx="12" ry="1.6" fill="none" stroke="#dbeaff" strokeOpacity=".6" />
            <ellipse cx="110" cy="15" rx="16" ry="2.6" fill="#8cbcf0" opacity=".32" />
            <ellipse cx="110" cy="15" rx="8" ry="1.2" fill="none" stroke="#dbeaff" strokeOpacity=".5" />
          </Strip>
          <div className="bs-flash" />
        </>
      );
    case "fiesta": {
      const colors = ["#ef4444", "#facc15", "#22c55e", "#ec4899", "#f97316", "#a855f7", "#38bdf8"];
      const row = (n: number, dip: number, y0: number, shift: number) =>
        Array.from({ length: n }, (_, i) => {
          const t = (i + 0.5 + shift) / n;
          const x = t * 140;
          const y = y0 + 4 * dip * t * (1 - t);
          return { x, y, c: colors[(i + Math.round(shift * 7)) % colors.length] };
        });
      return (
        <>
          <Feature name="sun" left="44%" top="10%" m={["46%", "0px"]} side="r" w={90} h={90}>
            <defs>
              <Rg id={`${uid}fs`} stops={[["0", "#fffbe0", 1], ["0.3", "#fff0a0", 0.7], ["1", "#fff0a0", 0]]} />
            </defs>
            <circle cx="45" cy="45" r="44" fill={`url(#${uid}fs)`} />
            <circle cx="45" cy="45" r="15" fill="#fffbe6" />
          </Feature>
          <Strip uid={uid} name="fclouds" w={340} h={90} pos="top" opacity={0.95} drift={{ x: 340, y: 0, dur: 110 }}>
            <defs>
              <Rg id={`${uid}fc`} stops={[["0", "#fff", 1], ["0.7", "#fff", 0.85], ["1", "#fff", 0]]} />
            </defs>
            {[[50, 40, 20], [72, 34, 24], [96, 42, 18], [220, 56, 18], [244, 50, 22], [268, 58, 16], [150, 70, 12]].map(([cx, cy, r], i) => (
              <circle key={i} cx={cx} cy={cy} r={r} fill={`url(#${uid}fc)`} />
            ))}
          </Strip>
          <Strip uid={uid} name="fmount" w={400} h={90} pos="bottom" opacity={0.9}>
            <defs>
              <Lg id={`${uid}fm`} stops={[["0", "#7fa8c8"], ["1", "#9fc4d8"]]} />
            </defs>
            <path d="M0 90V56c30-22 52-26 80-6 28-22 56-30 92-4 34-18 66-16 96 4 30-16 60-14 132 6V90z" fill={`url(#${uid}fm)`} />
          </Strip>
          <Strip uid={uid} name="fhills" w={260} h={70} pos="bottom">
            <defs>
              <Lg id={`${uid}fh`} stops={[["0", "#5bb552"], ["1", "#2e7d34"]]} />
            </defs>
            <path d="M0 40c40-20 70-20 130 0s90 18 130 0v30H0z" fill={`url(#${uid}fh)`} />
            <path d="M0 54c50-12 80-12 130 0s80 10 130 0v16H0z" fill="#276c2d" />
            {/* bahay kubo on stilts, with a thatched roof */}
            <g transform="translate(176 22)">
              <path d="M6 22v10M22 22v10M14 22v10" stroke="#5a3a1c" strokeWidth="2" />
              <rect x="3" y="14" width="22" height="9" fill="#c79a5a" />
              <rect x="11" y="16" width="6" height="7" fill="#6b4420" />
              <path d="M-2 15 14 0 30 15z" fill="#d9b25a" stroke="#a37c34" strokeWidth="1.2" strokeLinejoin="round" />
            </g>
            <Palm x={52} y={44} h={34} lean={8} c="#1f5a26" />
            <Palm x={232} y={46} h={28} lean={-6} c="#1f5a26" />
          </Strip>
          <Strip uid={uid} name="confetti" w={96} h={64} pos="fill" opacity={0.75} drift={{ x: 0, y: 64, dur: 7 }}>
            <rect x="10" y="12" width="5" height="3" rx="1" fill="#facc15" transform="rotate(25 10 12)" />
            <rect x="60" y="34" width="5" height="3" rx="1" fill="#f472b6" transform="rotate(-20 60 34)" />
            <rect x="34" y="50" width="5" height="3" rx="1" fill="#4ade80" transform="rotate(40 34 50)" />
            <rect x="80" y="8" width="4" height="3" rx="1" fill="#fb923c" transform="rotate(-35 80 8)" />
            <circle cx="84" cy="44" r="1.6" fill="#fff" />
          </Strip>
          <Strip uid={uid} name="flags" w={140} h={44} pos="top">
            <path d="M0 4Q70 30 140 4" stroke="#fff" strokeWidth="1" fill="none" opacity=".85" />
            <path d="M0 14Q70 40 140 14" stroke="#fff" strokeWidth="1" fill="none" opacity=".7" />
            {row(7, 26, 4, 0).map((f, i) => (
              <path key={`a${i}`} d={`M${f.x - 6} ${f.y}h12l-6 12z`} fill={f.c} />
            ))}
            {row(7, 26, 14, 0.5).map((f, i) => (
              <path key={`b${i}`} d={`M${f.x - 6} ${f.y}h12l-6 12z`} fill={f.c} opacity=".9" />
            ))}
          </Strip>
        </>
      );
    }
    case "city":
      return (
        <>
          <Stars uid={uid} w={110} h={60} />
          <Feature name="moon" left="56%" top="14%" m={["44%", "6px"]} side="r" w={60} h={60}>
            <defs>
              <Rg id={`${uid}mg`} stops={[["0", "#fff3c0", 0.5], ["1", "#fff3c0", 0]]} />
            </defs>
            <circle cx="30" cy="30" r="29" fill={`url(#${uid}mg)`} />
            <circle cx="30" cy="30" r="10" fill="#fff3c8" />
            <circle cx="27" cy="27" r="2.2" fill="#e9d79a" opacity=".6" />
            <circle cx="33" cy="33" r="1.6" fill="#e9d79a" opacity=".5" />
          </Feature>
          <Skyline uid={uid} name="cfar" w={260} h={96} seed={11} minW={14} maxW={30} minH={38} maxH={94} top="#5a3aa0" bottom="#33217a" rim="#c4a8ff" win="#ffe9a8" beacon opacity={0.95} />
          <Skyline uid={uid} name="cmid" w={280} h={78} seed={23} minW={16} maxW={34} minH={28} maxH={72} top="#2c1f78" bottom="#150e48" rim="#8d7aff" win="#ffd86a" />
          <Fade h={64} color="#ff7ab8" to={0.4} />
          <Skyline uid={uid} name="cnear" w={300} h={52} seed={37} minW={22} maxW={46} minH={22} maxH={50} top="#150c3c" bottom="#07041c" rim="#6d5cff" win="#ffb84a" neon />
          <Strip uid={uid} name="trails" w={180} h={12} pos="bottom" drift={{ x: 180, y: 0, dur: 9 }}>
            <defs>
              <Lg id={`${uid}tr`} x2="1" y2="0" stops={[["0", "#ff3b3b", 0], ["1", "#ff5a5a", 1]]} />
            </defs>
            <rect x="8" y="4" width="26" height="1.8" rx=".9" fill={`url(#${uid}tr)`} />
            <rect x="72" y="3" width="34" height="1.8" rx=".9" fill={`url(#${uid}tr)`} />
            <rect x="130" y="5" width="22" height="1.8" rx=".9" fill={`url(#${uid}tr)`} />
          </Strip>
          <Strip uid={uid} name="trails2" w={150} h={12} pos="bottom" drift={{ x: -150, y: 0, dur: 6.5 }}>
            <defs>
              <Lg id={`${uid}tw`} x2="1" y2="0" stops={[["0", "#fff6c0", 1], ["1", "#fff6c0", 0]]} />
            </defs>
            <rect x="20" y="7" width="22" height="1.8" rx=".9" fill={`url(#${uid}tw)`} />
            <rect x="96" y="8" width="30" height="1.8" rx=".9" fill={`url(#${uid}tw)`} />
          </Strip>
        </>
      );
    case "night":
      return (
        <>
          <div className="bs-milky" />
          <Stars uid={uid} />
          <Stars uid={`${uid}b`} w={140} h={110} />
          <Feature name="moon" left="58%" top="12%" m={["44%", "4px"]} side="r" w={64} h={64}>
            <defs>
              <Rg id={`${uid}nm`} stops={[["0", "#fff6d0", 0.4], ["1", "#fff6d0", 0]]} />
            </defs>
            <circle cx="32" cy="32" r="31" fill={`url(#${uid}nm)`} />
            <circle cx="32" cy="32" r="13" fill="#fff6d8" />
            <circle cx="28" cy="29" r="2.6" fill="#e6d9a8" opacity=".6" />
            <circle cx="36" cy="36" r="2" fill="#e6d9a8" opacity=".5" />
            <circle cx="35" cy="26" r="1.4" fill="#e6d9a8" opacity=".5" />
          </Feature>
          <Feature name="shoot" left="20%" top="10%" m={["22%", "6px"]} side="l" w={54} h={30}>
            <path d="M2 2L50 26" stroke="url(#shootfade)" strokeWidth="1.6" strokeLinecap="round" />
            <defs>
              <linearGradient id="shootfade" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity="0" />
                <stop offset="1" stopColor="#fff" stopOpacity=".95" />
              </linearGradient>
            </defs>
          </Feature>
          <Strip uid={uid} name="peaks" w={520} h={128} pos="bottom">
            <defs>
              <Lg id={`${uid}pk`} stops={[["0", "#2a4596"], ["1", "#142a68"]]} />
              <Lg id={`${uid}pk2`} stops={[["0", "#1a2f78"], ["1", "#0c1a4a"]]} />
            </defs>
            {/* a Mayon-like perfect cone with a faint plume, between softer ridges */}
            <path d="M0 128V96C40 84 80 84 120 92S190 100 215 84C236 72 250 50 262 30C274 50 288 72 312 88S360 100 400 92S470 82 520 96V128Z" fill={`url(#${uid}pk)`} />
            <path d="M262 30C250 50 236 72 215 84" stroke="#8fa8f0" strokeWidth="1.4" fill="none" opacity=".4" />
            <path d="M0 128V108C60 94 110 98 170 112S290 114 350 104S470 100 520 108V128Z" fill={`url(#${uid}pk2)`} />
          </Strip>
          <Strip uid={uid} name="hills" w={300} h={64} pos="bottom">
            <path d="M0 42c40-16 80-14 120-2s100 14 180 2v22H0z" fill="#081233" />
            <path d="M0 52c60-8 110-4 150 2s100 4 150-2v12H0z" fill="#040a22" />
            <Palm x={40} y={56} h={44} lean={9} c="#030818" />
            <Palm x={86} y={58} h={30} lean={-7} c="#030818" />
            <Palm x={236} y={58} h={40} lean={-8} c="#030818" />
          </Strip>
          <Strip uid={uid} name="flies" w={120} h={80} pos="fill" opacity={0.65} drift={{ x: 120, y: -80, dur: 20 }}>
            <circle cx="30" cy="60" r="1.3" fill="#d9f99d" />
            <circle cx="90" cy="30" r="1.1" fill="#d9f99d" />
          </Strip>
        </>
      );
    case "pasko":
      return (
        <>
          <Stars uid={uid} w={100} h={70} />
          <Bokeh uid={uid} colors={["#ff5a5a", "#ffd34a", "#6cf08a", "#6aa8ff", "#ff8fd0"]} w={230} h={140} opacity={0.7} />
          <Feature name="parol1" left="46%" top="14%" m={["30%", "0px"]} side="l" w={80} h={96}>
            <defs>
              <Rg id={`${uid}p1`} stops={[["0", "#ffe27a", 0.7], ["1", "#ffe27a", 0]]} />
            </defs>
            <circle cx="40" cy="34" r="36" fill={`url(#${uid}p1)`} />
            {parol(40, 32, 20, "#facc15", "#b45309")}
            <path d="M40 4V12" stroke="#8a6a20" strokeWidth="1.2" />
          </Feature>
          <Feature name="parol2" left="66%" top="28%" m={["50%", "8px"]} side="r" w={56} h={70}>
            <defs>
              <Rg id={`${uid}p2`} stops={[["0", "#ff6a6a", 0.65], ["1", "#ff6a6a", 0]]} />
            </defs>
            <circle cx="28" cy="24" r="26" fill={`url(#${uid}p2)`} />
            {parol(28, 22, 13, "#ef4444", "#7f1d1d")}
          </Feature>
          <Strip uid={uid} name="lights" w={110} h={28} pos="top">
            <defs>
              {["#ef4444", "#22c55e", "#facc15", "#3b82f6", "#ec4899"].map((c, i) => (
                <Rg key={i} id={`${uid}bl${i}`} stops={[["0", c, 0.9], ["1", c, 0]]} />
              ))}
            </defs>
            <path d="M0 4Q55 22 110 4" stroke="#475569" strokeWidth="1" fill="none" />
            {[0.1, 0.3, 0.5, 0.7, 0.9].map((t, i) => {
              const y = 4 + 4 * 9 * t * (1 - t) + 3;
              return (
                <g key={i}>
                  <circle cx={t * 110} cy={y} r="8" fill={`url(#${uid}bl${i})`} />
                  <circle cx={t * 110} cy={y} r="2.8" fill={["#ef4444", "#22c55e", "#facc15", "#3b82f6", "#ec4899"][i]} />
                </g>
              );
            })}
          </Strip>
          <Skyline uid={uid} name="roofs" w={300} h={64} seed={73} minW={26} maxW={52} minH={22} maxH={58} top="#101a52" bottom="#070c2c" rim="#5a6cff" win="#ffcf6a" />
          <Fade h={44} color="#ffb84a" to={0.22} />
        </>
      );
    default:
      return null;
  }
}

/**
 * The live sky behind Alki: sunrise, morning, midday, afternoon, sunset, dusk and night, from the phone's clock
 * (see lib/daylight.ts). The sky colors blend smoothly, the sun climbs and sets, the moon crosses the night, and it
 * all updates by itself while the app is open.
 */
function TodayScene({ uid }: { uid: string }) {
  const now = useClock();
  const hour = hourOf(now);
  const phase = phaseOf(now);
  const { body, x, high } = bodyArc(hour);
  const stars = phase === "night" || phase === "dusk";
  const warm = body === "sun" && (phase === "dawn" || phase === "golden" || high < 0.22);
  const cloud = { dawn: "#ffd5cc", morning: "#ffffff", noon: "#ffffff", afternoon: "#fff4e0", golden: "#ffd2b0", dusk: "#8a6ab0", night: "#34437a" }[phase];
  const hill = { dawn: ["#6a4a7e", "#4a3466"], morning: ["#6fd47f", "#3f9f52"], noon: ["#5fcf6f", "#3f9f52"], afternoon: ["#58c068", "#3a8f4c"], golden: ["#7a3f6a", "#4e2a58"], dusk: ["#2a1f5e", "#170f3a"], night: ["#14245e", "#0a1440"] }[phase];
  // Wide screens: it travels across the sky. Phones: it stays in the gap in the header and only rises and sets.
  const left = `${Math.round(12 + x * 64)}%`;
  const top = `${Math.round(8 + (1 - high) * 34)}%`;
  const mt = `${Math.round((1 - high) * 16)}px`;
  return (
    <>
      <div className="bs-sky" style={{ background: skyGradient(hour), transition: "background 2s ease" }} />
      {stars && <Stars uid={uid} />}
      {body === "moon" ? (
        <Feature name="moon" left={left} top={top} m={["44%", mt]} side="r" w={64} h={64}>
          <defs>
            <Rg id={`${uid}tm`} stops={[["0", "#fff6d0", 0.4], ["1", "#fff6d0", 0]]} />
          </defs>
          <circle cx="32" cy="32" r="31" fill={`url(#${uid}tm)`} />
          <circle cx="32" cy="32" r="13" fill="#fff6d8" />
          <circle cx="28" cy="29" r="2.6" fill="#e6d9a8" opacity=".6" />
          <circle cx="36" cy="36" r="2" fill="#e6d9a8" opacity=".5" />
        </Feature>
      ) : (
        <Feature name="sun" left={left} top={top} m={["46%", mt]} side="r" w={90} h={90}>
          <defs>
            <Rg id={`${uid}ts`} stops={warm ? [["0", "#fff3c4", 1], ["0.3", "#ffb15a", 0.75], ["1", "#ff8a4c", 0]] : [["0", "#fffbe0", 1], ["0.3", "#fff0a0", 0.7], ["1", "#fff0a0", 0]]} />
          </defs>
          <circle cx="45" cy="45" r="44" fill={`url(#${uid}ts)`} />
          <circle cx="45" cy="45" r={warm ? 17 : 15} fill={warm ? "#fff0c0" : "#fffbe6"} />
        </Feature>
      )}
      <Strip uid={uid} name="tclouds" w={340} h={90} pos="top" opacity={phase === "night" ? 0.45 : 0.9} drift={{ x: 340, y: 0, dur: 120 }}>
        {[[50, 40, 20], [72, 34, 24], [96, 42, 18], [220, 56, 18], [244, 50, 22], [268, 58, 16]].map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill={cloud} opacity=".85" />
        ))}
      </Strip>
      <Strip uid={uid} name="thills" w={400} h={80} pos="bottom">
        <defs>
          <Lg id={`${uid}th1`} stops={[["0", hill[0]], ["1", hill[1]]]} />
        </defs>
        <path d="M0 80V48c40-22 80-26 120-8s80 18 120-4 100-20 160 6V80z" fill={`url(#${uid}th1)`} />
      </Strip>
    </>
  );
}

export const hasBandScene = (id?: string) => !!id && id in SKY;

/**
 * `band`: behind a header (shaded on the left for the white text, Alki on the right).
 * `stage`: behind a centered Alki, like the closet preview: no shade, features moved to the sides.
 */
function BandSceneImpl({ id, variant = "band", motion = true }: { id: string; variant?: "band" | "stage"; motion?: boolean }) {
  const uid = `bs${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  if (!hasBandScene(id)) return null;
  // Moving is on by default; it stops with Alki's "motion" setting or the phone's reduced-motion setting.
  const live = motion && !(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  return (
    <Live.Provider value={live}>
      <div className={`bandscene bs-${id} ${variant}${live ? " live" : ""}`} aria-hidden="true">
        {id === "today" ? (
          <TodayScene uid={uid} />
        ) : (
          <>
            <div className="bs-sky" style={{ background: SKY[id] }} />
            <Layers id={id} uid={uid} />
          </>
        )}
        {variant === "band" && <div className="bs-scrim" />}
      </div>
    </Live.Provider>
  );
}

export default memo(BandSceneImpl);
