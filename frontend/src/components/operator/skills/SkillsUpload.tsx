"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { skillGroups } from "@/data/operator";
import type { Zone } from "../types";

gsap.registerPlugin(ScrollTrigger);

// --- Feel ---------------------------------------------------------------------------------
const ROW_FILL = 0.12; // seconds for a progress bar to fill
const ROW_GAP = 0.03; // pause after LOADED before the next row (≈0.15s per row in total)
const BAR_BLOCKS = 20; // bar length on desktop, in characters
const BAR_BLOCKS_MOBILE = 10;
const ROW_TRIGGER = "top 88%"; // a row queues for install when it reaches this point
const HEADER_CHAR = 0.03; // seconds per typed character of the header
// ------------------------------------------------------------------------------------------

const HEADER = "UPLOADING OPERATOR SKILLS";

/**
 * Skills upload: rows install one by one as they scroll into view, each with a block-character
 * progress bar and LOADED. Visual only (aria-hidden): the same list is server-rendered for
 * screen readers in app/page.tsx. All text is in the DOM from the first render.
 */
export default function SkillsUpload({
  reducedMotion,
  onZoneChange,
}: {
  reducedMotion: boolean;
  onZoneChange: (zone: Zone) => void;
}) {
  const rootRef = useRef<HTMLElement>(null);

  // The HUD reads "uploading" while this section fills the screen.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const trigger = ScrollTrigger.create({
      trigger: root,
      start: "top 55%",
      onEnter: () => onZoneChange("skills"),
      onLeaveBack: () => onZoneChange("file"),
    });
    return () => trigger.kill();
  }, [onZoneChange]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion) return;
    const blocks = window.matchMedia("(min-width: 640px)").matches ? BAR_BLOCKS : BAR_BLOCKS_MOBILE;

    const ctx = gsap.context(() => {
      // Header types in once.
      const header = root.querySelector<HTMLElement>("[data-header]");
      if (header) {
        gsap.fromTo(
          header,
          { width: 0 },
          {
            width: `${HEADER.length}ch`,
            duration: HEADER.length * HEADER_CHAR,
            ease: `steps(${HEADER.length})`,
            scrollTrigger: { trigger: header, start: "top 80%", toggleActions: "play none none none" },
          },
        );
      }

      const rows = gsap.utils.toArray<HTMLElement>("[data-row]", root);
      const groups = gsap.utils.toArray<HTMLElement>("[data-group-title]", root);
      const finale = gsap.utils.toArray<HTMLElement>("[data-finale]", root);
      gsap.set(rows, { opacity: 0 });
      gsap.set(groups, { opacity: 0 });
      gsap.set(finale, { opacity: 0, y: 16 });
      gsap.set(gsap.utils.toArray("[data-fill]", root), { width: "0%" });
      gsap.set(gsap.utils.toArray("[data-loaded]", root), { opacity: 0 });

      // Rows queue up as they scroll into view and install strictly one at a time,
      // so a fast scroll still gets the rhythm.
      const queue: HTMLElement[] = [];
      let busy = false;
      let installed = 0;

      const next = () => {
        const row = queue.shift();
        if (!row) {
          busy = false;
          if (installed === rows.length) {
            gsap.to(finale, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.25 });
          }
          return;
        }
        busy = true;
        const title = row.dataset.first ? row.closest("[data-group]")?.querySelector("[data-group-title]") : null;
        gsap
          .timeline({ onComplete: next })
          .set(title ? [title, row] : row, { opacity: 1 }) // the group title comes with its first row
          .to(row.querySelector("[data-fill]"), { width: "100%", duration: ROW_FILL, ease: `steps(${blocks})` })
          .set(row.querySelector("[data-loaded]"), { opacity: 1 })
          .to({}, { duration: ROW_GAP })
          .call(() => {
            installed++;
          });
      };

      rows.forEach((row) => {
        ScrollTrigger.create({
          trigger: row,
          start: ROW_TRIGGER,
          once: true,
          onEnter: () => {
            queue.push(row);
            if (!busy) next();
          },
        });
      });
    }, root);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <section ref={rootRef} data-scene aria-hidden className="relative z-[7] px-5 pb-[35vh] pt-[40vh]">
      <div className="mx-auto max-w-[680px] font-mono uppercase">
        <div className="flex items-center text-[13px] tracking-[0.12em] text-[#c9f7d6] sm:text-[15px]">
          <span data-header className="inline-block overflow-hidden whitespace-pre align-bottom">
            {HEADER}
          </span>
          <span className="ml-1 inline-block h-[1.1em] w-[0.6em] bg-[#c9f7d6] motion-safe:animate-[blink_1s_steps(1,end)_infinite]" />
        </div>

        <div className="mt-10 space-y-8 sm:mt-14">
          {skillGroups.map((group) => (
            <div key={group.name} data-group>
              <div data-group-title className="mb-3 text-[10px] tracking-[0.3em] text-[#3dff7a]/40 sm:text-[11px]">
                {`// ${group.name}`}
              </div>
              <ul className="space-y-1.5">
                {group.skills.map((skill, i) => (
                  <li
                    key={skill}
                    data-row
                    data-first={i === 0 ? "true" : undefined}
                    className="grid grid-cols-[1fr_auto_6ch] items-center gap-x-3 text-[11px] tracking-[0.06em] sm:gap-x-5 sm:text-[13px]"
                  >
                    <span className="truncate text-[#c9f7d6] mob:overflow-visible mob:whitespace-normal mob:text-clip">{skill}</span>
                    {/* Track of light blocks with a fill of solid blocks; 10 blocks on phones. */}
                    <span className="relative block w-[10ch] overflow-hidden whitespace-pre tracking-normal sm:w-[20ch]">
                      <span className="text-[#3dff7a]/20">{"░".repeat(BAR_BLOCKS)}</span>
                      <span data-fill className="absolute inset-y-0 left-0 w-full overflow-hidden text-[#3dff7a]">
                        {"█".repeat(BAR_BLOCKS)}
                      </span>
                    </span>
                    <span data-loaded className="text-right text-[#5dff94]">
                      Loaded
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Full width, so the display line can be bigger than the list column. */}
      <div className="mt-[18vh] text-center">
        <p
          data-finale
          className="font-display text-[15vw] font-extrabold uppercase leading-[0.9] tracking-[-0.02em] text-[#e6ffee] [font-variation-settings:'opsz'_72] sm:text-[8vw] phone:text-[clamp(2.75rem,15vw,6rem)] short:text-[clamp(2.75rem,10vw,5rem)]"
        >
          Upload complete.
        </p>
        <p data-finale className="mt-5 font-mono text-[11px] uppercase tracking-[0.3em] text-[#6fcf8f]/80 sm:text-[12px]">
          Scroll to open a channel
        </p>
      </div>
    </section>
  );
}
