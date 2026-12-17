/**
 * On-device text recognition for receipts, using Tesseract.js (open source, runs in a worker).
 * All engine files are served by Kwenta itself from /public/ocr, so nothing is sent to other
 * sites. The first scan downloads ~7 MB; after that the service worker keeps it for offline use.
 */

import { assertImage } from "./upload";

type Progress = (p: number, step: string) => void;

/**
 * Reads a receipt in up to two passes with one engine. The first pass is quick (grayscale, whole page as one block,
 * so item names stay on the same line as their prices). If that doesn't find a total and some items, a second,
 * slower pass reads a cleaned-up black-and-white copy, which suits faded or dot-matrix print. The result that
 * `score` rates higher wins; `good` says when the first pass is enough.
 */
export async function readReceiptSmart(
  file: Blob,
  rate: { score: (text: string) => number; good: (text: string) => boolean },
  onProgress?: Progress,
): Promise<string> {
  const T = await import("tesseract.js");
  onProgress?.(0, "Getting ready");
  let step = "Reading receipt";
  const worker = await T.createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/",
    langPath: "/ocr/lang",
    gzip: true,
    workerBlobURL: false, // load the worker as a normal file (keeps the security policy strict)
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(m.progress, step);
      else if (/loading|initializ/i.test(m.status)) onProgress?.(0, m.status.includes("language") ? "Loading reader (first time only)" : "Getting ready");
    },
  });
  try {
    // One block of text, columns kept apart by spaces: right-aligned prices stay on their item's line.
    await worker.setParameters({ tessedit_pageseg_mode: T.PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
    const first = (await worker.recognize(await prepareForOcr(file))).data.text ?? "";
    if (rate.good(first)) return first;
    step = "Looking closer";
    onProgress?.(0, step);
    const second = (await worker.recognize(await prepareForOcr(file, { clean: true }))).data.text ?? "";
    return rate.score(second) > rate.score(first) ? second : first;
  } finally {
    await worker.terminate();
  }
}

/**
 * A copy of the photo just for reading text (not saved). Normal: larger, grayscale, higher contrast.
 * `clean`: bigger again and turned into pure black and white using each area's own brightness, so uneven light,
 * shadows and faded ink don't wash the text out.
 */
export async function prepareForOcr(file: Blob, opts: { clean?: boolean } = {}): Promise<Blob> {
  await assertImage(file);
  const max = opts.clean ? 2600 : 1800;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Couldn’t read that image."));
      i.src = url;
    });
    const scale = Math.min(2, max / Math.max(img.width, img.height)); // small photos are enlarged a little
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const g = c.getContext("2d", { willReadFrequently: !!opts.clean })!;
    g.imageSmoothingQuality = "high";
    // Grayscale + extra contrast helps with faded thermal receipts.
    g.filter = opts.clean ? "grayscale(1)" : "grayscale(1) contrast(1.4)";
    g.drawImage(img, 0, 0, c.width, c.height);
    g.filter = "none";
    if (opts.clean) adaptiveBlackAndWhite(g, c.width, c.height);
    return await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn’t prepare the image."))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Black where a pixel is clearly darker than the average around it, white elsewhere (local mean, via a running-sum table). */
function adaptiveBlackAndWhite(g: CanvasRenderingContext2D, w: number, h: number) {
  const im = g.getImageData(0, 0, w, h);
  const d = im.data;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = d[i * 4]; // already grayscale: R = G = B
  const sum = new Uint32Array((w + 1) * (h + 1)); // max 255 * w * h stays under 2^32 for photos this size
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(12, Math.round(Math.max(w, h) / 96)); // window about 1/48 of the long side
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      const n = (x1 - x0 + 1) * (y1 - y0 + 1);
      const total = sum[(y1 + 1) * (w + 1) + x1 + 1] - sum[y0 * (w + 1) + x1 + 1] - sum[(y1 + 1) * (w + 1) + x0] + sum[y0 * (w + 1) + x0];
      const v = gray[y * w + x] < (total / n) * 0.88 ? 0 : 255;
      const k = (y * w + x) * 4;
      d[k] = d[k + 1] = d[k + 2] = v;
      d[k + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
}
