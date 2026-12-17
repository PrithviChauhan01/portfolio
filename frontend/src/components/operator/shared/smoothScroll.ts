import Lenis from "lenis";
import "lenis/dist/lenis.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { isMobileScroll } from "./device";

gsap.registerPlugin(ScrollTrigger);

// --- Feel ---------------------------------------------------------------------------------
const LERP = 0.08; // wheel smoothing: lower = heavier, more weighted

// Phones and tablets only (touch, or narrower than 1024px). Laptops and desktops never use these.
// Tune the phone scroll speed here.
export const TOUCH_LENGTH = 1.25; // scroll-scrubbed scenes (warp, programs, CRT) are this much longer
const TOUCH_MULTIPLIER = 1.0; // Lenis touchMultiplier: finger drag → page scroll (lower = slower)
// Programs: a swipe that ends in the gap between two projects moves on to the next one once it
// is this far (0..1) across the gap; short of it, it settles back. Never more than one project.
export const TOUCH_SNAP_FORWARD = 0.25;
const TOUCH_LERP = 0.08; // glide after the finger lifts (lower = longer, softer glide)
const TOUCH_INERTIA = 1.5; // fling strength (Lenis touchInertiaExponent; its default is 1.7)
const TOUCH_MAX_FLING = 1.5; // a fling never carries further than this, in viewport heights
// ------------------------------------------------------------------------------------------

let lenis: Lenis | null = null;

export { isMobileScroll };

/** Scroll length multiplier for the scrubbed scenes: TOUCH_LENGTH on phones and tablets, else 1. */
export const scrollLength = () => (isMobileScroll() ? TOUCH_LENGTH : 1);

/**
 * Smooth (weighted) scrolling with Lenis, kept in sync with ScrollTrigger and driven by GSAP's
 * ticker. Laptops and desktops: wheel smoothing only, as always (touch stays native).
 * Phones and tablets: touch is smoothed too (syncTouch), slower, and each fling is capped, so
 * one swipe never skips a whole scene. Returns a stop function.
 */
export function startSmoothScroll() {
  const mobile = isMobileScroll();
  lenis = new Lenis(
    mobile
      ? {
          lerp: LERP,
          smoothWheel: true,
          syncTouch: true,
          syncTouchLerp: TOUCH_LERP,
          touchInertiaExponent: TOUCH_INERTIA,
          touchMultiplier: TOUCH_MULTIPLIER,
          autoRaf: false,
        }
      : { lerp: LERP, smoothWheel: true, syncTouch: false, autoRaf: false },
  );
  lenis.on("scroll", ScrollTrigger.update);
  const raf = (time: number) => lenis?.raf(time * 1000);
  gsap.ticker.add(raf);
  gsap.ticker.lagSmoothing(0);

  // Cap the fling: Lenis sets the fling's target on touchend (its listener runs before this
  // one), so pull that target in to at most TOUCH_MAX_FLING past where the finger lifted.
  // The drag itself is never held back, so scrolling never feels stuck.
  const capFling = () => {
    if (!lenis) return;
    const lifted = lenis.animatedScroll;
    const max = TOUCH_MAX_FLING * window.innerHeight;
    const travel = lenis.targetScroll - lifted;
    if (Math.abs(travel) > max) lenis.scrollTo(lifted + Math.sign(travel) * max, { lerp: TOUCH_LERP });
  };
  if (mobile) window.addEventListener("touchend", capFling, { passive: true });

  return () => {
    window.removeEventListener("touchend", capFling);
    gsap.ticker.remove(raf);
    gsap.ticker.lagSmoothing(500, 33);
    lenis?.destroy();
    lenis = null;
  };
}

/** Animate the page to a scroll position (through Lenis when it's running). */
export function scrollToY(y: number, { duration, onComplete }: { duration: number; onComplete?: () => void }) {
  if (lenis) {
    lenis.scrollTo(y, { duration, easing: (t) => 1 - Math.pow(1 - t, 3), onComplete: () => onComplete?.() });
  } else {
    window.scrollTo({ top: y, behavior: "smooth" });
    onComplete?.();
  }
}

/** Jump to the top immediately (replaying the intro, coming back from the résumé). */
export function jumpToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo(0, 0);
}
