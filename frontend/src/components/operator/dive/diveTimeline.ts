import gsap from "gsap";
import type { SceneAnim } from "../types";

export const DIVE_DURATION = 2.5; // seconds, red pill click to settled hero
export const DIVE_DEPTH = -46; // camera z where the dive settles

// Accelerates out of the click, peaks around a third of the way in, then a long settle.
const diveEase = (t: number) => 1 - Math.pow(1 - Math.pow(t, 1.6), 3);

export function playDive(anim: SceneAnim, onComplete: () => void) {
  return gsap
    .timeline({ onComplete })
    .to(anim, { burst: DIVE_DURATION, duration: DIVE_DURATION, ease: "none" }, 0)
    .to(anim, { blueOut: 1, duration: 0.35, ease: "power2.in" }, 0)
    .to(anim, { diveOpacity: 1, duration: 0.5, ease: "power1.out" }, 0.05)
    .to(anim, { camZ: DIVE_DEPTH, duration: DIVE_DURATION - 0.15, ease: diveEase }, 0.15)
    .to(anim, { heroMix: 1, duration: 0.9, ease: "power1.inOut" }, DIVE_DURATION - 0.9);
}
