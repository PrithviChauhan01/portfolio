import * as THREE from "three";
import type { HeadPoints } from "./headModel";

/**
 * The fallback hero head (low-end devices, or if the 3D model fails), from
 * public/operator-head.png (a head on pure black): processed once into small maps, then into a
 * relief of glyph points. The photo itself is never drawn.
 */

// --- Tuning -------------------------------------------------------------------------------
const HEAD_SRC = "/operator-head.png";
const DEPTH_SRC = "/operator-head-depth.png"; // optional, white = near, same framing as the head
const WORK_HEIGHT = 480; // px the photo is processed at
const MASK_THRESHOLD = 0.05; // darker than this, and connected to the border = background
const CROP_PAD = 0.03; // space kept around the figure, of its height
const LOCAL_CONTRAST = 1.8; // > 1 boosts detail against its neighbourhood (inside the mask)
const LEVELS_CLIP = 0.02; // auto-levels inside the mask ignore the darkest / brightest 2%
const CURVE = 0.4; // S-curve after levels, 0 = none
const RELIEF_DEPTH = 0.55; // relief depth, in head units (the head is 2 tall)
const RELIEF_EDGE = 0.35; // outline, jaw, nose and eyes brighten this much
const RELIEF_PIVOT = 0.1; // the pivot, of the height from the bottom
const RELIEF_TURN = 0.45; // a flat relief only takes this share of the full turn
// ------------------------------------------------------------------------------------------

/** Maps of the cropped figure, w x h, row 0 = top. Everything is 0..1. */
export type HeadMaps = {
  w: number;
  h: number;
  lum: Float32Array; // contrast-boosted brightness, 0 outside the figure
  mask: Uint8Array; // 1 inside the figure
  depth: Float32Array; // 1 = nearest
  edge: Float32Array; // outline and feature edges
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = src;
  return img.decode().then(
    () => img,
    () => null,
  );
}

function readGrey(img: HTMLImageElement, w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) {
    out[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
  }
  return out;
}

/** Separable box blur, repeated: close to a gaussian. */
function blur(src: Float32Array, w: number, h: number, radius: number, passes = 2) {
  const r = Math.max(1, Math.round(radius));
  const a = Float32Array.from(src);
  const b = new Float32Array(src.length);
  const run = (from: Float32Array, to: Float32Array, n: number, stride: number, lines: number, lineStride: number) => {
    for (let l = 0; l < lines; l++) {
      const base = l * lineStride;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += from[base + Math.min(n - 1, Math.max(0, k)) * stride];
      for (let i = 0; i < n; i++) {
        to[base + i * stride] = sum / (2 * r + 1);
        sum += from[base + Math.min(n - 1, i + r + 1) * stride] - from[base + Math.max(0, i - r) * stride];
      }
    }
  };
  for (let p = 0; p < passes; p++) {
    run(a, b, w, 1, h, w); // rows
    run(b, a, h, w, w, 1); // columns
  }
  return a;
}

function percentile(values: number[], p: number) {
  if (values.length === 0) return 0;
  const sorted = values.sort((x, y) => x - y);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
}

function sobel(src: Float32Array, w: number, h: number) {
  const out = new Float32Array(w * h);
  const at = (x: number, y: number) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      out[y * w + x] = Math.hypot(gx, gy);
    }
  }
  return out;
}

function crop<T extends Float32Array | Uint8Array>(src: T, w: number, x0: number, y0: number, cw: number, ch: number): T {
  const out = new (src.constructor as { new (n: number): T })(cw * ch);
  for (let y = 0; y < ch; y++) out.set(src.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + cw), y * cw);
  return out;
}

export async function loadHead(): Promise<HeadMaps | null> {
  const img = await loadImage(HEAD_SRC);
  if (!img || !img.naturalWidth) return null;
  const H0 = WORK_HEIGHT;
  const W0 = Math.round((H0 * img.naturalWidth) / img.naturalHeight);
  const grey = readGrey(img, W0, H0);

  // Mask: the background is the dark area connected to the border, so dark hair or shadows
  // inside the head never punch holes in it.
  const soft = blur(grey, W0, H0, 1, 1);
  const outside = new Uint8Array(W0 * H0);
  const stack: number[] = [];
  const push = (i: number) => {
    if (!outside[i] && soft[i] < MASK_THRESHOLD) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < W0; x++) {
    push(x);
    push((H0 - 1) * W0 + x);
  }
  for (let y = 0; y < H0; y++) {
    push(y * W0);
    push(y * W0 + W0 - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % W0;
    if (x > 0) push(i - 1);
    if (x < W0 - 1) push(i + 1);
    if (i >= W0) push(i - W0);
    if (i < (H0 - 1) * W0) push(i + W0);
  }

  // Crop to the figure.
  let minX = W0, minY = H0, maxX = -1, maxY = -1;
  for (let y = 0; y < H0; y++) {
    for (let x = 0; x < W0; x++) {
      if (outside[y * W0 + x]) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < 0) return null; // all black
  const pad = Math.round((maxY - minY) * CROP_PAD);
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const w = Math.min(W0, maxX + pad + 1) - x0;
  const h = Math.min(H0, maxY + pad + 1) - y0;

  const mask = crop(outside, W0, x0, y0, w, h).map((v) => 1 - v);
  const maskF = Float32Array.from(mask);
  const raw = crop(grey, W0, x0, y0, w, h);
  const inside = (fn: (i: number) => number) => {
    const values: number[] = [];
    for (let i = 0; i < mask.length; i++) if (mask[i]) values.push(fn(i));
    return values;
  };

  // Local contrast: push each pixel away from its neighbourhood mean, then auto-levels and a
  // gentle S-curve over the figure only.
  const mean = blur(raw, w, h, h * 0.03);
  const boosted = raw.map((v, i) => mean[i] + (v - mean[i]) * LOCAL_CONTRAST);
  const lo = percentile(inside((i) => boosted[i]), LEVELS_CLIP);
  const hi = percentile(inside((i) => boosted[i]), 1 - LEVELS_CLIP);
  const lum = boosted.map((v, i) => {
    if (!mask[i]) return 0;
    const t = Math.min(1, Math.max(0, (v - lo) / Math.max(hi - lo, 1e-3)));
    return t + (t * t * (3 - 2 * t) - t) * CURVE;
  });

  // Depth: the depth map if there is one, otherwise a rounded silhouette plus blurred brightness.
  const depthImg = await loadImage(DEPTH_SRC);
  let depth: Float32Array;
  if (depthImg && depthImg.naturalWidth) {
    depth = crop(readGrey(depthImg, W0, H0), W0, x0, y0, w, h);
  } else {
    const round = blur(maskF, w, h, h * 0.08, 3);
    const shade = blur(raw.map((v, i) => v * mask[i]), w, h, h * 0.05, 2);
    depth = round.map((v, i) => 0.65 * Math.sqrt(v) + 0.35 * shade[i]);
  }
  const dLo = percentile(inside((i) => depth[i]), 0.01);
  const dHi = percentile(inside((i) => depth[i]), 0.99);
  depth = depth.map((v, i) => (mask[i] ? Math.min(1, Math.max(0, (v - dLo) / Math.max(dHi - dLo, 1e-3))) : 0));

  // Edges: features (eyes, nose, jaw) from the boosted brightness, and the outline from the mask.
  const features = sobel(lum, w, h);
  const outline = sobel(blur(maskF, w, h, 1, 1), w, h);
  const combined = features.map((v, i) => Math.max(v, outline[i] * 1.2));
  const eHi = percentile(inside((i) => combined[i]), 0.95);
  const edge = combined.map((v) => Math.min(1, v / Math.max(eHi, 1e-3)));

  return { w, h, lum, mask, depth, edge };
}

/**
 * The fallback head: a relief, one glyph point per cell of a rows-high grid (cell width =
 * height x cellAspect), with normals from the depth.
 */
export function reliefPoints(maps: HeadMaps, rows: number, cellAspect: number): HeadPoints {
  const aspect = maps.w / maps.h;
  const cols = Math.max(1, Math.round((rows * aspect) / cellAspect));
  const pos: number[] = [];
  const normal: number[] = [];
  const shade: number[] = [];
  const pivotY = -1 + 2 * RELIEF_PIVOT;
  const depthAt = (x: number, y: number) =>
    maps.depth[Math.min(maps.h - 1, Math.max(0, y)) * maps.w + Math.min(maps.w - 1, Math.max(0, x))] * RELIEF_DEPTH;
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * maps.h) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * maps.h) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * maps.w) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * maps.w) / cols));
      let n = 0, inside = 0, lum = 0, depth = 0, edge = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * maps.w + x;
          n++;
          edge = Math.max(edge, maps.edge[i]);
          if (!maps.mask[i]) continue;
          inside++;
          lum += maps.lum[i];
          depth += maps.depth[i];
        }
      }
      if (inside < n * 0.5) continue;
      // Slope of the relief (head units: the photo is 2 tall), for the lighting.
      const mx = (x0 + x1) >> 1;
      const my = (y0 + y1) >> 1;
      const step = Math.max(2, x1 - x0);
      const dx = ((depthAt(mx + step, my) - depthAt(mx - step, my)) * maps.h) / (4 * step);
      const dy = -((depthAt(mx, my + step) - depthAt(mx, my - step)) * maps.h) / (4 * step);
      const len = Math.hypot(dx, dy, 1);
      const x = (((c + 0.5) / cols) * 2 - 1) * aspect;
      const y = 1 - ((r + 0.5) / rows) * 2;
      pos.push(x, y, (depth / inside - 0.5) * RELIEF_DEPTH);
      normal.push(-dx / len, -dy / len, 1 / len);
      shade.push(Math.min(1, lum / inside + edge * RELIEF_EDGE), 1);
    }
  }
  return {
    count: shade.length / 2,
    pos: new Float32Array(pos),
    normal: new Float32Array(normal),
    shade: new Float32Array(shade),
    pivot: new THREE.Vector3(0, pivotY, 0),
    neck: [-3, -2], // no neck: it all turns
    eyes: null,
    aspect,
    turn: RELIEF_TURN,
    depthGeometry: null,
  };
}
