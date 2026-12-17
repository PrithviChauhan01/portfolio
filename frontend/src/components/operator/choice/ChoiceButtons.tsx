"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Pill } from "../types";

// One short label under each pill (the aria-label says the rest).
const PILLS = {
  red: { label: "Enter", aria: "Red pill: enter the system. The full experience" },
  blue: { label: "Résumé", aria: "Blue pill: just the résumé. One page" },
} satisfies Record<Pill, { label: string; aria: string }>;

type Props = {
  hovered: Pill | null;
  onHover: (pill: Pill | null) => void;
  onChoose: (pill: Pill) => void;
};

/**
 * The real, accessible pill buttons. They're transparent and sit exactly over the 3D pills
 * (see pillLayout), so mouse, touch, keyboard (← → and Enter) and screen readers all go
 * through them.
 */
export default function ChoiceButtons({ hovered, onHover, onChoose }: Props) {
  const redRef = useRef<HTMLButtonElement>(null);
  const blueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        redRef.current?.focus();
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        blueRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div role="group" aria-label="Choose a pill" className="fixed inset-0">
      <PillButton
        ref={redRef}
        pill="red"
        hovered={hovered}
        className="left-[36%] top-1/2 narrow:left-1/2 narrow:top-[36%]"
        {...{ onHover, onChoose }}
      />
      <PillButton
        ref={blueRef}
        pill="blue"
        hovered={hovered}
        className="left-[64%] top-1/2 narrow:left-1/2 narrow:top-[64%]"
        {...{ onHover, onChoose }}
      />
    </div>
  );
}

type PillButtonProps = Omit<Props, "hovered"> & {
  ref: RefObject<HTMLButtonElement | null>;
  pill: Pill;
  hovered: Pill | null;
  className: string;
};

function PillButton({ ref, pill, hovered, className, onHover, onChoose }: PillButtonProps) {
  const { label, aria } = PILLS[pill];

  return (
    <button
      ref={ref}
      type="button"
      aria-label={aria}
      onPointerEnter={() => onHover(pill)}
      onPointerLeave={() => onHover(null)}
      onFocus={() => onHover(pill)}
      onBlur={() => onHover(null)}
      onClick={() => onChoose(pill)}
      className={`group absolute h-[30vmin] w-[30vmin] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full outline-none focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-dashed focus-visible:outline-white/30 narrow:h-[24vh] narrow:w-[46vw] ${className}`}
    >
      {/* Always shown, dim; brightens while its pill is hovered, focused or tapped. */}
      <span
        className={`pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.35em] transition-colors duration-200 motion-safe:animate-[fade-in_0.8s_ease-out_0.3s_both] narrow:mt-0 sm:text-[12px] ${hovered === pill ? "text-[#d8ffe4]" : "text-[#c9f7d6]/40"}`}
      >
        {label}
      </span>
    </button>
  );
}
