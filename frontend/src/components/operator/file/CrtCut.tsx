"use client";

import type { RefObject } from "react";
import { isMobileScroll } from "../shared/device";

// --- Feel (all in CRT progress, 0..1, scrubbed by scroll) ---------------------------------
export const CRT_VH = 1.2; // viewport heights of scroll for the whole power-down / power-up
const SQUEEZE: [number, number] = [0, 0.35]; // the Construct squeezes into a horizontal line...
export const LINE_AT = SQUEEZE[1]; // ...which is where the HUD turns green-on-black
const MIN_SCALE_Y = 0.003;
const SHRINK: [number, number] = [0.35, 0.55]; // the line shrinks into a dot
const DOT_PX = 7; // the dot's size
const FLICKER: [number, number] = [0.55, 0.7]; // the dot flickers and fades on black
const BOOT: [number, number] = [0.7, 1]; // green scanlines burst from the centre, then clear
const BLOOM_PX = 26; // glow around the line and dot
const REDUCED: [number, number] = [0, 0.3]; // reduced motion: a plain white → black crossfade
// ------------------------------------------------------------------------------------------

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeIn = (t: number) => t * t * t;

/** Overlay above the Construct: black, the glowing line / dot, and the scanline burst. */
export function CrtOverlay({ ref }: { ref: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[9] hidden overflow-hidden">
      <div data-crt-black className="absolute inset-0 bg-black" />
      <div
        data-crt-beam
        className="absolute left-1/2 top-1/2 rounded-full bg-white"
        style={{ boxShadow: `0 0 ${BLOOM_PX}px ${BLOOM_PX / 4}px rgba(216,255,228,0.75), 0 0 ${BLOOM_PX * 3}px rgba(61,255,122,0.35)` }}
      />
      <div
        data-crt-scan
        className="absolute inset-x-0 top-1/2 h-full origin-center bg-[repeating-linear-gradient(0deg,rgba(61,255,122,0.45)_0px,rgba(61,255,122,0.45)_1px,transparent_1px,transparent_3px)]"
      />
    </div>
  );
}

/**
 * Draws the CRT transition at progress t (0..1). A pure function of t, so scrolling back plays
 * it in reverse exactly. screen: the Construct's content (squeezed with a transform);
 * section: its pinned section (turns black behind the squeeze).
 */
export function drawCrt(overlay: HTMLDivElement, screen: HTMLElement | null, section: HTMLElement | null, t: number, reduced: boolean) {
  const black = overlay.querySelector<HTMLElement>("[data-crt-black]");
  const beam = overlay.querySelector<HTMLElement>("[data-crt-beam]");
  const scan = overlay.querySelector<HTMLElement>("[data-crt-scan]");
  if (!black || !beam || !scan) return;
  overlay.style.display = t > 0 && t < 1 ? "block" : "none";
  if (section) section.style.backgroundColor = t > 0 ? "#000" : "";

  if (reduced) {
    if (screen) screen.style.transform = "";
    black.style.opacity = String(smoothstep(REDUCED[0], REDUCED[1], t) * (1 - smoothstep(BOOT[0] + 0.15, BOOT[1], t)));
    beam.style.opacity = "0";
    scan.style.opacity = "0";
    return;
  }

  // 1. Squeeze: the picture collapses vertically, brightening into a line. Phones and tablets:
  // linear, so the very first pixels of a swipe already squeeze it (no dead start).
  const squeezeT = clamp01((t - SQUEEZE[0]) / (SQUEEZE[1] - SQUEEZE[0]));
  const squeeze = isMobileScroll() ? squeezeT : easeIn(squeezeT);
  const scaleY = 1 - (1 - MIN_SCALE_Y) * squeeze;
  if (screen) {
    screen.style.transform = t > 0 ? `scaleY(${scaleY})` : "";
    screen.style.filter = t > 0 ? `brightness(${1 + squeeze * 0.6}) contrast(${1 - squeeze * 0.5})` : "";
    screen.style.opacity = t < LINE_AT ? "1" : "0";
  }

  // 2. The line shrinks into a dot; 3. the dot flickers out.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const shrink = smoothstep(SHRINK[0], SHRINK[1], t);
  const width = Math.max(DOT_PX, vw * (1 - shrink));
  const height = Math.max(vh * MIN_SCALE_Y, 2) + (DOT_PX - Math.max(vh * MIN_SCALE_Y, 2)) * shrink;
  beam.style.width = `${width}px`;
  beam.style.height = `${height}px`;
  beam.style.transform = "translate(-50%, -50%)";
  const fade = clamp01((t - FLICKER[0]) / (FLICKER[1] - FLICKER[0]));
  const flicker = fade > 0 ? (Math.sin(fade * 47) > -0.2 ? 1 : 0.25) * (1 - fade) : 1;
  const beamIn = smoothstep(LINE_AT * 0.92, LINE_AT, t);
  beam.style.opacity = String(t < FLICKER[1] ? beamIn * flicker : 0);

  // Black: behind the squeezed picture (the section), then over everything until the boot.
  black.style.opacity = String(t < LINE_AT ? 0 : 1 - smoothstep(BOOT[0] + 0.15, BOOT[1], t));

  // 4. Boot: a short burst of green scanlines opening out from the centre, then clearing.
  const boot = clamp01((t - BOOT[0]) / (BOOT[1] - BOOT[0]));
  scan.style.transform = `translateY(-50%) scaleY(${smoothstep(0, 0.45, boot)})`;
  scan.style.opacity = String(boot > 0 ? Math.sin(Math.PI * Math.min(1, boot * 1.1)) * (0.75 + 0.25 * Math.sin(boot * 60)) : 0);
}

/** Back to normal (leaving the transition either way, or unmounting). */
export function clearCrt(overlay: HTMLDivElement | null, screen: HTMLElement | null, section: HTMLElement | null) {
  if (overlay) overlay.style.display = "none";
  if (section) section.style.backgroundColor = "";
  if (screen) {
    screen.style.transform = "";
    screen.style.filter = "";
    screen.style.opacity = "";
  }
}
