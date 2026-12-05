/**
 * Textures for the live sky, drawn once in the browser and reused. Clouds and film grain used to be SVG noise filters,
 * which are slow on cheap phones and unreliable in Safari. Drawing the noise once into a small picture, then using it as
 * a mask (clouds) or a tiled background (grain), costs almost nothing afterwards and looks the same on every device.
 */

/** A number between 0 and 1 that is always the same for the same cell and seed. */
function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise: random values on a grid, blended between the grid points. */
function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Layers of noise at finer and finer detail, which is what makes clouds look fluffy instead of blobby. */
function fbm(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < 5; i++) {
    sum += amp * noise(x * f, y * f, seed + i * 17);
    f *= 2.05;
    amp *= 0.5;
  }
  return sum;
}

/** Cloud cover as an alpha picture (0 clear, 255 solid cloud), faded at the top and bottom edges. */
export function cloudAlpha(w: number, h: number, seed = 4): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Clouds thin out toward the top of the picture and the horizon at the bottom.
    const edge = Math.min(1, v / 0.22) * Math.min(1, (1 - v) / 0.38);
    for (let x = 0; x < w; x++) {
      const n = fbm((x / w) * 5.5, (y / h) * 2.6, seed);
      const t = Math.min(1, Math.max(0, (n - 0.5) / 0.26));
      out[y * w + x] = Math.round(smooth(t) * edge * 255);
    }
  }
  return out;
}

let cloudUrl: string | null | undefined;
let grainUrl: string | null | undefined;

function toUrl(w: number, h: number, paint: (px: Uint8ClampedArray) => void): string | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const img = ctx.createImageData(w, h);
    paint(img.data);
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

/** The cloud picture as a data URL for CSS `mask-image` (only its alpha matters). Made once. */
export function cloudMask(): string | null {
  if (cloudUrl !== undefined) return cloudUrl;
  const W = 640;
  const H = 160;
  const alpha = cloudAlpha(W, H);
  cloudUrl = toUrl(W, H, (px) => {
    for (let i = 0; i < alpha.length; i++) {
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255;
      px[i * 4 + 3] = alpha[i];
    }
  });
  return cloudUrl;
}

/** A small tile of fine speckle, used faintly so smooth gradients don't look flat and digital. Made once. */
export function grainTile(): string | null {
  if (grainUrl !== undefined) return grainUrl;
  const S = 96;
  grainUrl = toUrl(S, S, (px) => {
    for (let i = 0; i < S * S; i++) {
      const v = hash(i % S, Math.floor(i / S), 9) > 0.5 ? 255 : 0;
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
      px[i * 4 + 3] = Math.round(hash(i, 3, 5) * 255);
    }
  });
  return grainUrl;
}
