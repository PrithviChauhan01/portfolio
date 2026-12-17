"use client";

import { useEffect, useState } from "react";
import { hasSwiped, saveSwiped } from "../shared/storage";

// --- Feel ---------------------------------------------------------------------------------
const SHOW_AFTER = 1.6; // seconds in the hero before it appears (after the name has decoded)
const SCROLLED_PX = 4; // this much scroll counts as the first swipe
// ------------------------------------------------------------------------------------------

/**
 * Touch devices, first visit: a small pulsing SWIPE UP above the bottom HUD bar in the hero.
 * It fades out on the first scroll and doesn't come back. Visual only (aria-hidden): the HUD's
 * status line already says to scroll.
 */
export default function SwipeHint() {
  const [seenBefore] = useState(hasSwiped);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (seenBefore || done) return;
    const timer = window.setTimeout(() => setShown(true), SHOW_AFTER * 1000);
    const onScroll = () => {
      if (window.scrollY < SCROLLED_PX) return;
      saveSwiped();
      setDone(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [seenBefore, done]);

  if (seenBefore) return null;
  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed inset-x-0 bottom-32 z-10 flex justify-center transition-opacity duration-700 phone:bottom-[calc(3.75rem+env(safe-area-inset-bottom))] ${
        shown && !done ? "opacity-100" : "opacity-0"
      }`}
    >
      <div className="flex flex-col items-center gap-1 bg-black/55 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.3em] text-[#c9f7d6] motion-safe:animate-[pulse-soft_1.8s_ease-in-out_infinite]">
        <span className="text-[#3dff7a]">↑</span>
        Swipe up
      </div>
    </div>
  );
}
