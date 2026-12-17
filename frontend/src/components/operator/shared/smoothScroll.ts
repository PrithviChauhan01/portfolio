import Lenis from "lenis";
import "lenis/dist/lenis.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

// --- Feel ---------------------------------------------------------------------------------
const LERP = 0.08; // wheel smoothing: lower = heavier, more weighted
// ------------------------------------------------------------------------------------------

let lenis: Lenis | null = null;

/**
 * Smooth (weighted) wheel scrolling with Lenis, kept in sync with ScrollTrigger and driven by
 * GSAP's ticker. Touch keeps native scrolling. Returns a stop function.
 */
export function startSmoothScroll() {
  lenis = new Lenis({ lerp: LERP, smoothWheel: true, syncTouch: false, autoRaf: false });
  lenis.on("scroll", ScrollTrigger.update);
  const raf = (time: number) => lenis?.raf(time * 1000);
  gsap.ticker.add(raf);
  gsap.ticker.lagSmoothing(0);

  return () => {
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

/** Jump to the top immediately (replaying the intro). */
export function jumpToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo(0, 0);
}
