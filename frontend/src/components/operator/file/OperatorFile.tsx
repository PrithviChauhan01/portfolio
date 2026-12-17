"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { operatorBio, operatorFile } from "@/data/operator";

gsap.registerPlugin(ScrollTrigger);

// --- Feel ---------------------------------------------------------------------------------
const CHAR_TIME = 0.014; // seconds per typed character in the header
const LINE_PAUSE = 0.06; // between header lines
const LABEL_WIDTH = 12; // characters: the value column starts here
const PARAGRAPH_RISE = 18; // px
const PARAGRAPH_DURATION = 0.8;
const PROGRESS_SEGMENT = 0.14; // bright segment on the rule, as a fraction of the dossier height
// ------------------------------------------------------------------------------------------

const lines = operatorFile.map(([label, value]) => `${label.padEnd(LABEL_WIDTH)}${value}`.toUpperCase());

/**
 * The operator file: a terminal dossier. Visual only (aria-hidden): the same text is
 * server-rendered for screen readers and search engines in app/page.tsx. All text is in the
 * DOM from the first render; animations only reveal it.
 */
export default function OperatorFile({ reducedMotion }: { reducedMotion: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion) return;

    const ctx = gsap.context(() => {
      // Header: each line types in (width grows in whole characters), fast, one after another.
      const lineEls = gsap.utils.toArray<HTMLElement>("[data-line]", root);
      const cursors = gsap.utils.toArray<HTMLElement>("[data-cursor]", root);
      gsap.set(lineEls, { width: 0 });
      gsap.set(cursors, { opacity: 0 });
      const typing = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 75%", toggleActions: "play none none none" },
      });
      lineEls.forEach((el, i) => {
        const chars = lines[i].length;
        typing
          .set(cursors, { opacity: 0 })
          .set(cursors[i], { opacity: 1 })
          .to(el, { width: `${chars}ch`, duration: chars * CHAR_TIME, ease: `steps(${chars})` })
          .to({}, { duration: LINE_PAUSE });
      });

      // Body: paragraph by paragraph, fade and a slight rise.
      gsap.utils.toArray<HTMLElement>("[data-paragraph]", root).forEach((p) => {
        gsap.from(p, {
          opacity: 0,
          y: PARAGRAPH_RISE,
          duration: PARAGRAPH_DURATION,
          ease: "power2.out",
          scrollTrigger: { trigger: p, start: "top 82%", toggleActions: "play none none none" },
        });
      });

      // Scroll progress: a bright segment travelling down the rule.
      const segment = root.querySelector<HTMLElement>("[data-segment]");
      if (segment) {
        gsap.to(segment, {
          y: () => root.offsetHeight * (1 - PROGRESS_SEGMENT),
          ease: "none",
          scrollTrigger: { trigger: root, start: "top 70%", end: "bottom 40%", scrub: true, invalidateOnRefresh: true },
        });
      }
    }, root);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <section aria-hidden className="relative z-[7] px-6 pb-[30vh] pt-[45vh]">
      <div ref={rootRef} className="relative mx-auto max-w-[640px] pl-6 sm:pl-10">
        {/* The rule, with scroll progress as a bright segment. */}
        <div className="absolute inset-y-0 left-0 w-px bg-[#3dff7a]/20" />
        <div data-segment className="absolute left-[-1px] top-0 w-[3px] bg-[#3dff7a]" style={{ height: `${PROGRESS_SEGMENT * 100}%` }} />

        <div className="font-mono text-[12px] leading-[1.9] text-[#c9f7d6] sm:text-[14px]">
          {lines.map((line, i) => (
            <div key={i} className="flex items-center whitespace-pre">
              <span data-line className="inline-block overflow-hidden align-bottom">
                <span className="text-[#3dff7a]/55">{line.slice(0, LABEL_WIDTH)}</span>
                {line.slice(LABEL_WIDTH)}
              </span>
              <span
                data-cursor
                className="ml-px inline-block h-[1.1em] w-[0.6em] bg-[#c9f7d6] opacity-0 motion-safe:animate-[blink_1s_steps(1,end)_infinite]"
              />
            </div>
          ))}
        </div>

        <div className="mt-12 space-y-6 text-[16px] leading-[1.75] text-[#dce9df] sm:mt-16 sm:text-[17px]">
          {operatorBio.map((paragraph, i) => (
            <p key={i} data-paragraph>
              {paragraph}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
