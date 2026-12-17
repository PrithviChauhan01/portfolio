"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { links } from "@/data/links";
import { PHONE_QUERY, useMediaQuery } from "../shared/device";
import IstClock from "./IstClock";

// Phosphor on black over the rain; dark ink on white in the Construct.
const THEMES = {
  dark: {
    label: "text-[#3dff7a]/55",
    value: "text-[#c9f7d6]",
    hover: "hover:text-[#d8ffe4] focus-visible:text-[#d8ffe4] focus-visible:outline-white/30",
    // Bars and scrims fade with --hud-scrim (set during the warp, so they never sit as dark
    // blobs over bright rain); the text shadow takes over as they go.
    bar: "max-sm:border-[#3dff7a]/15 max-sm:bg-[rgba(0,0,0,calc(0.85*var(--hud-scrim,1)))]",
    bracket: "border-[#3dff7a]/45",
    // Soft pool behind a block of HUD text so the rain never runs through it.
    scrim: "before:bg-[radial-gradient(closest-side,rgba(0,0,0,0.92),rgba(0,0,0,0.75)_55%,rgba(0,0,0,0))]",
    root: "[text-shadow:0_0_8px_rgba(0,0,0,calc((1-var(--hud-scrim,1))*0.9))]",
  },
  light: {
    label: "text-black/45",
    value: "text-black/85",
    hover: "hover:text-black focus-visible:text-black focus-visible:outline-black/30",
    bar: "max-sm:border-black/10 max-sm:bg-white/85",
    bracket: "border-black/35",
    scrim: "before:bg-[radial-gradient(closest-side,rgba(255,255,255,0.92),rgba(255,255,255,0.7)_55%,rgba(255,255,255,0))]",
    root: "",
  },
};
type Theme = (typeof THEMES)["dark"];

const SCRIM_SHAPE =
  "before:absolute before:-inset-x-12 before:-inset-y-9 before:-z-10 before:opacity-[var(--hud-scrim,1)] before:content-['']";

// The way out: yellow, the one warm colour in the HUD.
const EXIT = "text-[#ffd84a] hover:text-[#ffe685] focus-visible:text-[#ffe685] focus-visible:outline-[#ffd84a]/40";

type HudLink = { label: string; href: string; exit?: boolean; keyHint?: string }; // exit: yellow

type HudProps = {
  onReplay: () => void;
  light?: boolean; // on the white Construct
  status: string; // bottom-centre line
  pulse?: boolean;
  progressBar?: RefObject<HTMLDivElement | null>; // shown under the status; scaled by its owner
  navLinks?: HudLink[]; // under REPLAY INTRO
  bottomLeft?: [label: string, value: ReactNode]; // defaults to STATUS / OPEN FOR WORK
  bottomRight?: [label: string, value: ReactNode]; // defaults to LOCAL TIME / clock
};

const DEFAULT_LINKS: HudLink[] = [
  { label: "Playground", href: links.playground },
  { label: "Résumé", href: links.resume }, // always reachable, whichever pill was chosen
];

/**
 * Operator console frame. Visual only (aria-hidden), apart from the Replay button and links:
 * the same facts are server-rendered as screen-reader text in app/page.tsx.
 */
export default function Hud({
  onReplay,
  light = false,
  status,
  pulse = false,
  progressBar,
  navLinks = DEFAULT_LINKS,
  bottomLeft = ["Status", "Open for work"],
  bottomRight = ["Local time", <IstClock key="clock" />],
}: HudProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const t = light ? THEMES.light : THEMES.dark;
  const scrim = `${SCRIM_SHAPE} ${t.scrim}`;

  // Phones (portrait, or on their side): slim bars, links behind a menu. Laptops and desktops
  // never get here, so the layout below is untouched for them.
  if (phone) {
    return <PhoneHud {...{ onReplay, light, status, pulse, progressBar, navLinks, bottomLeft, bottomRight }} />;
  }

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-10 font-mono text-[12px] uppercase tracking-[0.28em] motion-safe:animate-[fade-in_0.8s_ease-out_both] sm:text-[13px] ${t.root}`}
    >
      <Brackets theme={t} />

      {/* data-hud-bar / data-hud-zone: what the HUD covers (the playground keeps the pill out). */}
      <div
        data-hud-bar
        className={`absolute inset-x-0 top-0 flex justify-between gap-4 p-9 max-sm:border-b max-sm:px-4 max-sm:py-3 ${t.bar}`}
      >
        <HudItem label="Session" theme={t} scrim={scrim}>
          PSC-0415 · Connected
        </HudItem>
        <div data-hud-zone className={`relative isolate text-right ${scrim} max-sm:before:hidden`}>
          <div aria-hidden className={t.label}>
            Node
          </div>
          <div aria-hidden className={`mt-1.5 ${t.value}`}>
            New Delhi, IN
          </div>
          <button
            type="button"
            onClick={onReplay}
            className={`pointer-events-auto mt-3 cursor-pointer uppercase transition-colors focus-visible:outline-1 focus-visible:outline-dashed max-sm:mt-1.5 ${t.label} ${t.hover}`}
          >
            Replay intro
          </button>
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`pointer-events-auto mt-2 block uppercase transition-colors focus-visible:outline-1 focus-visible:outline-dashed max-sm:mt-1 ${link.exit ? EXIT : `${t.label} ${t.hover}`}`}
            >
              {link.label}
              {link.keyHint && (
                <span className="ml-2 inline-block border border-current px-1 text-[10px] leading-[1.4] tracking-[0.1em] opacity-70">
                  {link.keyHint}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>

      <div
        data-hud-bar
        className={`absolute inset-x-0 bottom-0 flex justify-between gap-4 p-9 max-sm:border-t max-sm:px-4 max-sm:py-3 ${t.bar}`}
      >
        <HudItem label={bottomLeft[0]} theme={t} scrim={scrim}>
          {bottomLeft[1]}
        </HudItem>
        <HudItem label={bottomRight[0]} alignRight theme={t} scrim={scrim}>
          {bottomRight[1]}
        </HudItem>
      </div>

      <div
        aria-hidden
        data-hud-zone
        className={`absolute bottom-10 left-1/2 isolate -translate-x-1/2 whitespace-nowrap text-[11px] ${t.value} ${scrim} max-sm:bottom-24`}
      >
        <span className={`inline-block tabular-nums ${pulse ? "motion-safe:animate-[pulse-soft_2.4s_ease-in-out_infinite]" : ""}`}>
          {status}
        </span>
        {progressBar && (
          <div className={`mt-2 h-px w-full ${light ? "bg-black/15" : "bg-[#3dff7a]/20"}`}>
            <div
              ref={progressBar}
              style={{ transform: "scaleX(0)" }}
              className={`h-full origin-left ${light ? "bg-black/70" : "bg-[#3dff7a]"}`}
            />
          </div>
        )}
      </div>
    </div>
  );
}

type HudItemProps = { label: string; alignRight?: boolean; theme: Theme; scrim: string; children: ReactNode };

function HudItem({ label, alignRight, theme, scrim, children }: HudItemProps) {
  return (
    <div data-hud-zone aria-hidden className={`relative isolate ${alignRight ? "text-right" : ""} ${scrim} max-sm:before:hidden`}>
      <div className={theme.label}>{label}</div>
      <div className={`mt-1.5 ${theme.value}`}>{children}</div>
    </div>
  );
}

function Brackets({ theme }: { theme: Theme }) {
  const corner = `absolute h-6 w-6 max-sm:hidden ${theme.bracket}`;
  return (
    <div aria-hidden>
      <span className={`${corner} left-3 top-3 border-l border-t`} />
      <span className={`${corner} right-3 top-3 border-r border-t`} />
      <span className={`${corner} bottom-3 left-3 border-b border-l`} />
      <span className={`${corner} bottom-3 right-3 border-b border-r`} />
    </div>
  );
}

// --- Phones -------------------------------------------------------------------------------
const PHONE_THEMES = {
  dark: {
    bar: "border-[#3dff7a]/15 bg-[rgba(0,0,0,calc(0.85*var(--hud-scrim,1)))]",
    menu: "border-[#3dff7a]/30 bg-black/95",
  },
  light: {
    bar: "border-black/10 bg-white/85",
    menu: "border-black/15 bg-white/95",
  },
};

// The default corners (status, clock) speak for themselves on a phone; others (score, best) keep their label.
const custom = (pair: [string, ReactNode], defaultLabel: string) => pair[0] !== defaultLabel;

// Safe areas: the bars clear the notch, the home indicator and rounded corners (landscape too).
const SAFE_X = "pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]";

/**
 * Phone HUD: a slim top bar (session, clock, MENU) and a slim bottom bar (status, the scene's
 * status line). Replay and the links live in the menu. data-hud-zone marks what it covers.
 */
function PhoneHud({
  onReplay,
  light,
  status,
  pulse,
  progressBar,
  navLinks,
  bottomLeft,
  bottomRight,
}: Required<Omit<HudProps, "progressBar">> & Pick<HudProps, "progressBar">) {
  const [open, setOpen] = useState(false);
  const t = light ? THEMES.light : THEMES.dark;
  const p = light ? PHONE_THEMES.light : PHONE_THEMES.dark;

  // The menu closes on the next tap anywhere else, and on scroll.
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.("[data-hud-menu]")) setOpen(false);
    };
    const onScroll = () => setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", onScroll);
    };
  }, [open]);

  const item = `pointer-events-auto block w-full px-4 py-4 text-left uppercase transition-colors focus-visible:outline-1 focus-visible:outline-dashed`;

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-10 font-mono text-[10px] uppercase tracking-[0.18em] motion-safe:animate-[fade-in_0.8s_ease-out_both] ${t.root}`}
    >
      <div
        data-hud-bar
        data-hud-zone
        className={`absolute inset-x-0 top-0 flex items-center justify-between gap-3 border-b pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] ${SAFE_X} ${p.bar}`}
      >
        <div aria-hidden className="truncate">
          <span className={t.label}>Session</span> <span className={t.value}>PSC-0415</span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span aria-hidden>
            {custom(bottomRight, "Local time") && <span className={t.label}>{bottomRight[0]} </span>}
            <span className={t.value}>{bottomRight[1]}</span>
          </span>
          <div data-hud-menu className="relative">
            <button
              type="button"
              aria-expanded={open}
              aria-controls="hud-menu"
              onClick={() => setOpen((o) => !o)}
              // Slim to look at, but a 48px+ tap target (the ::before reaches past the border).
              className={`pointer-events-auto relative cursor-pointer border px-2.5 py-1 uppercase tracking-[0.18em] before:absolute before:-inset-x-3 before:-inset-y-4 before:content-[''] ${light ? "border-black/25" : "border-[#3dff7a]/35"} ${t.value}`}
            >
              {open ? "Close" : "Menu"}
            </button>
            {open && (
              <div id="hud-menu" className={`absolute right-0 top-[calc(100%+0.75rem)] min-w-[12rem] border text-[11px] ${p.menu}`}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onReplay();
                  }}
                  className={`${item} cursor-pointer ${t.value}`}
                >
                  Replay intro
                </button>
                {navLinks.map((link) => (
                  <Link key={link.href} href={link.href} className={`${item} border-t ${light ? "border-black/10" : "border-[#3dff7a]/15"} ${link.exit ? EXIT : t.value}`}>
                    {link.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        data-hud-bar
        data-hud-zone
        aria-hidden
        className={`absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 border-t pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${SAFE_X} ${p.bar}`}
      >
        <span className="shrink-0">
          {custom(bottomLeft, "Status") && <span className={t.label}>{bottomLeft[0]} </span>}
          <span className={t.value}>{bottomLeft[1]}</span>
        </span>
        <div className="min-w-0 text-right">
          <span className={`inline-block tabular-nums ${t.value} ${pulse ? "motion-safe:animate-[pulse-soft_2.4s_ease-in-out_infinite]" : ""}`}>
            {status}
          </span>
          {progressBar && (
            <div className={`mt-1 h-px w-full ${light ? "bg-black/15" : "bg-[#3dff7a]/20"}`}>
              <div
                ref={progressBar}
                style={{ transform: "scaleX(0)" }}
                className={`h-full origin-left ${light ? "bg-black/70" : "bg-[#3dff7a]"}`}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
