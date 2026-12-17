"use client";

import { useLayoutEffect, useRef } from "react";
import type { Project } from "@/data/projects";
import { decodeElements } from "../shared/decode";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The current program's details. Visual only (aria-hidden): all programs are
 * server-rendered as screen-reader text in app/page.tsx. Keyed by project, so each one decodes in.
 */
export default function ProgramText({
  project,
  index,
  total,
  reducedMotion,
}: {
  project: Project;
  index: number;
  total: number;
  reducedMotion: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  // Layout effect: scramble before the first paint, so the real text never flashes.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (reducedMotion || !root) return;
    const tl = decodeElements(Array.from(root.querySelectorAll<HTMLElement>("[data-text]")));
    return () => {
      tl.kill();
    };
  }, [reducedMotion]);

  const rows: [string, string][] = [
    ["Role", project.role],
    ["Stack", project.stack.join(" / ")],
    ["Year", project.year],
    ["Status", project.status],
  ];

  return (
    <div ref={rootRef} aria-hidden className="max-w-md text-black">
      <p data-text={`Program ${pad(index + 1)} / ${pad(total)}`} className="font-mono text-[11px] uppercase tracking-[0.3em] text-black/45">
        {`Program ${pad(index + 1)} / ${pad(total)}`}
      </p>
      <h2
        data-text={project.name}
        className="mt-3 font-display text-[2.5rem] font-extrabold uppercase leading-[0.9] tracking-[-0.02em] [font-variation-settings:'opsz'_72] sm:text-[3.5rem] lg:text-[clamp(2.5rem,4.2vw,4.5rem)] phone:text-[clamp(1.75rem,8.5vw,2.5rem)]"
      >
        {project.name}
      </h2>
      {/* Phones: the program log below carries the description, so the pitch steps aside. */}
      <p data-text={project.pitch} className="mt-4 text-[15px] leading-relaxed text-black/70 max-sm:hidden sm:text-base">
        {project.pitch}
      </p>
      <dl className="mt-6 grid grid-cols-[5.5rem_1fr] gap-x-4 gap-y-2 font-mono text-[11px] uppercase tracking-[0.18em] sm:mt-8">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-black/40">{label}</dt>
            <dd data-text={value} className="text-black/85">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
