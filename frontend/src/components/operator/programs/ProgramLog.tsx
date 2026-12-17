"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import type { Project } from "@/data/projects";

// --- Feel ---------------------------------------------------------------------------------
const TYPE_CHAR = 0.006; // seconds per character as a log line types in
// ------------------------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The program log: numbered description lines that type in as the scroll moves through the
 * hold zone. All text is in the DOM from the first render (characters are only hidden, never
 * removed). Visual only (aria-hidden): the same lines are server-rendered in app/page.tsx.
 * Keyed by project, so each one starts empty.
 */
export default function ProgramLog({
  project,
  count,
  reducedMotion,
  anchorRef,
}: {
  project: Project;
  count: number; // lines revealed
  reducedMotion: boolean;
  anchorRef: RefObject<HTMLSpanElement | null>; // where the leader line starts (first line)
}) {
  const rootRef = useRef<HTMLOListElement>(null);
  const shown = useRef(0);

  // Start hidden (before first paint), unless reduced motion shows everything settled.
  // (Must run before the reveal effect below.)
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion) return;
    gsap.set(root.querySelectorAll("[data-line], [data-c]"), { visibility: "hidden" });
    shown.current = 0;
  }, [reducedMotion]);

  // Reveal newly counted lines (typing), hide lines scrolled back past.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion) return;
    const lines = Array.from(root.querySelectorAll<HTMLElement>("[data-line]"));
    lines.forEach((line, i) => {
      const chars = line.querySelectorAll<HTMLElement>("[data-c]");
      if (i >= count) {
        gsap.killTweensOf(chars);
        gsap.set(line, { visibility: "hidden" });
        gsap.set(chars, { visibility: "hidden" });
      } else if (i >= shown.current) {
        gsap.set(line, { visibility: "visible" });
        gsap.to(chars, { visibility: "visible", duration: 0, stagger: TYPE_CHAR });
      }
    });
    shown.current = count;
  }, [count, reducedMotion]);

  return (
    <div aria-hidden className="font-mono text-[12px] leading-[1.6] text-black/80 lg:text-[13px]">
      <p className="mb-4 text-[11px] uppercase tracking-[0.25em] text-black/40">
        Program log / {project.name}
      </p>
      <ol ref={rootRef} className="space-y-2.5">
        {project.log.map((line, i) => (
          <li key={i} data-line className="grid grid-cols-[2.2em_1fr] gap-x-2">
            <span ref={i === 0 ? anchorRef : undefined} className="text-black/35">
              {pad(i + 1)}
            </span>
            <span>
              {[...line].map((c, ci) => (
                <span key={ci} data-c>
                  {c}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
