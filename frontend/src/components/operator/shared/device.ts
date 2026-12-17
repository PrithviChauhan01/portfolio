import { useSyncExternalStore } from "react";
import { isLiteDevice } from "./hooks";

/**
 * Phones, tablets and touch screens. Laptops and desktops (1024px and wider with a mouse or
 * trackpad) never match any of these, so everything keyed on them leaves the desktop untouched.
 * Keep in sync with the `mob`, `touch`, `phone` and `short` variants in globals.css.
 */
export const MOBILE_QUERY = "(max-width: 1023.98px), (hover: none), (pointer: coarse)";
export const TOUCH_QUERY = "(hover: none), (pointer: coarse)";
// Portrait phones, and phones on their side (short and touch).
export const PHONE_QUERY = "(max-width: 639.98px), (max-height: 540px) and (hover: none), (max-height: 540px) and (pointer: coarse)";

const matches = (query: string) => typeof window !== "undefined" && window.matchMedia(query).matches;
export const isTouchDevice = () => matches(TOUCH_QUERY);

let mobileMql: MediaQueryList | null = null;
/** Phones and tablets (touch, or narrower than 1024px). Cheap enough to call every frame. */
export const isMobileScroll = () => (mobileMql ??= window.matchMedia(MOBILE_QUERY)).matches;

/** A media query as React state (client components only). */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// --- Quality tiers: phones and tablets only -----------------------------------------------
// Laptops and desktops always get "desktop": full quality, exactly as before (including the
// existing low-end check, isLiteDevice). Touch devices start from a guess (GPU, cores, memory),
// then an FPS probe in the first 2s, then step down a tier whenever FPS stays low.
export type Tier = "desktop" | "high" | "mid" | "low";
const PROBE_TIME = 2; // seconds of the first FPS probe...
const PROBE_MIN_FPS = 45; // ...stepping down a tier if it averages below this
const LOW_FPS = 40; // later: below this...
const LOW_FOR = 3; // ...for this many seconds steps down a tier
const STEPS: Tier[] = ["high", "mid", "low"];

/** What each tier gets. "desktop" is the untouched full-quality path. */
export const TIER = {
  desktop: { dpr: 2, headPoints: 35000, bloom: true, backRain: true, lite: false, antialias: true },
  high: { dpr: 2, headPoints: 35000, bloom: true, backRain: true, lite: false, antialias: true },
  mid: { dpr: 1.5, headPoints: 25000, bloom: true, backRain: true, lite: false, antialias: false },
  low: { dpr: 1, headPoints: 15000, bloom: false, backRain: false, lite: true, antialias: false },
} as const;

function gpuName() {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = info ? gl!.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return String(name);
  } catch {
    return "";
  }
}

function guessTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4; // Safari doesn't say
  const gpu = gpuName();
  const weakGpu = /Mali-(4|T|G[1-5]\d\b)|Adreno \(TM\) [1-5]\d\d|PowerVR|SGX|Vivante|VideoCore/i.test(gpu);
  const midGpu = /Mali-G(6|7)\d|Adreno \(TM\) 6[0-4]\d/i.test(gpu);
  if (weakGpu || cores <= 4 || memory <= 2) return "low";
  if (midGpu || cores <= 6 || memory <= 4) return "mid";
  return "high";
}

let tier: Tier | null = null;
const listeners = new Set<() => void>();

function stepDown() {
  const i = STEPS.indexOf(tier as Tier);
  if (i < 0 || i >= STEPS.length - 1) return;
  tier = STEPS[i + 1];
  listeners.forEach((l) => l());
}

/** The FPS probe, then a watch for sustained low FPS (touch devices only, while visible). */
function watchFps() {
  const WINDOW = 500; // ms: FPS is averaged over windows this long
  let last = performance.now();
  let windowStart = last;
  let frames = 0;
  let lowSince: number | null = null;
  let probe: { start: number; frames: number } | null = { start: last, frames: 0 };
  const frame = (now: number) => {
    const dt = now - last;
    last = now;
    if (document.visibilityState !== "visible" || dt > 500) {
      // Hidden or stalled (tab switch, scroll lock): not a rendering problem. Start over.
      lowSince = null;
      windowStart = now;
      frames = 0;
      if (probe) probe = { start: now, frames: 0 };
      requestAnimationFrame(frame);
      return;
    }
    frames++;
    if (probe) {
      probe.frames++;
      if (now - probe.start >= PROBE_TIME * 1000) {
        if ((probe.frames * 1000) / (now - probe.start) < PROBE_MIN_FPS) stepDown();
        probe = null;
        windowStart = now;
        frames = 0;
      }
    } else if (now - windowStart >= WINDOW) {
      const fps = (frames * 1000) / (now - windowStart);
      windowStart = now;
      frames = 0;
      if (fps < LOW_FPS) {
        lowSince ??= now;
        if (now - lowSince >= LOW_FOR * 1000) {
          stepDown();
          lowSince = null;
        }
      } else {
        lowSince = null;
      }
    }
    if (tier !== "low") requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function currentTier(): Tier {
  if (tier) return tier;
  if (!isTouchDevice()) return (tier = "desktop");
  tier = guessTier();
  watchFps();
  return tier;
}

/** The device's quality tier; re-renders when it steps down. */
export function useTier(): Tier {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    currentTier,
    () => "desktop",
  );
}

/** Low-end: on laptops and desktops the existing check, unchanged; on touch devices the tier. */
export function liteFor(t: Tier) {
  return t === "desktop" ? isLiteDevice() : TIER[t].lite;
}
