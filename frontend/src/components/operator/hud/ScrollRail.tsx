"use client";

import { useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { projects } from "@/data/projects";
import { PROGRAMS_SHARE, PROGRAMS_TRIGGER } from "../programs/ProgramsSection";

// A scene's tick sits where the HUD switches to it (the "top 55%" zone triggers).
const ZONE_AT = 0.55;

/**
 * Touch devices: a thin line down the right edge showing how far through the site you are.
 * The bright part grows with scroll; a tick marks each project and each scene after them.
 * Visual only (aria-hidden).
 */
export default function ScrollRail({ light }: { light: boolean }) {
  const fillRef = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<number[]>([]);

  useEffect(() => {
    let frame = 0;
    const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const update = () => {
      frame = 0;
      if (fillRef.current) fillRef.current.style.transform = `scaleY(${Math.min(1, window.scrollY / maxScroll())})`;
    };
    // Tick positions change whenever the layout does: recompute on every ScrollTrigger refresh.
    const measure = () => {
      const max = maxScroll();
      const ys: number[] = [];
      const pinned = ScrollTrigger.getById(PROGRAMS_TRIGGER);
      if (pinned) {
        const span = (pinned.end - pinned.start) * PROGRAMS_SHARE;
        projects.forEach((_, k) => ys.push(pinned.start + (span * k) / projects.length));
        ys.push(pinned.end); // the CRT has run: the operator file
      }
      document.querySelectorAll<HTMLElement>("[data-scene]").forEach((el) => {
        ys.push(el.getBoundingClientRect().top + window.scrollY - window.innerHeight * ZONE_AT);
      });
      setMarks(ys.map((y) => Math.min(1, Math.max(0, y / max))));
      update();
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    measure();
    ScrollTrigger.addEventListener("refresh", measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ScrollTrigger.removeEventListener("refresh", measure);
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  // Dim phosphor on black; a darker green on the white Construct.
  const track = light ? "bg-[#1f9d4f]/25" : "bg-[#3dff7a]/20";
  const bright = light ? "bg-[#1f9d4f]" : "bg-[#3dff7a]";
  const tick = light ? "bg-[#1f9d4f]/60" : "bg-[#3dff7a]/55";

  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed bottom-28 right-[max(4px,env(safe-area-inset-right))] top-24 z-10 w-[2px] transition-colors duration-500 phone:bottom-[calc(3.75rem+env(safe-area-inset-bottom))] phone:top-[calc(3.5rem+env(safe-area-inset-top))] ${track}`}
    >
      <div ref={fillRef} className={`absolute inset-0 origin-top transition-colors duration-500 ${bright}`} style={{ transform: "scaleY(0)" }} />
      {marks.map((at, i) => (
        <div key={i} className={`absolute right-0 h-px w-[7px] ${tick}`} style={{ top: `${at * 100}%` }} />
      ))}
    </div>
  );
}
