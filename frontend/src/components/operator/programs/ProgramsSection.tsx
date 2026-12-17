"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { projects } from "@/data/projects";
import { CRT_VH, CrtOverlay, LINE_AT, clearCrt, drawCrt } from "../file/CrtCut";
import { isTouchDevice, liteFor, MOBILE_QUERY, TIER, useMediaQuery, useTier } from "../shared/device";
import { isMobileScroll, scrollLength, scrollToY, TOUCH_LENGTH, TOUCH_SNAP_FORWARD } from "../shared/smoothScroll";
import type { SceneAnim, Zone } from "../types";
import type { Progress } from "./ObjectRig";
import ProgramLog from "./ProgramLog";
import ProgramText from "./ProgramText";
import { SEGMENT_VH, entryWhiteAt, flashAt, phaseAt, snapTarget, snapTargetTouch } from "./scrollModel";

gsap.registerPlugin(ScrollTrigger);

// The Construct (three.js scene + objects) only loads once the visitor starts scrolling.
const ConstructScene = dynamic(() => import("./ConstructScene"), { ssr: false });

// --- Feel ---------------------------------------------------------------------------------
const WARP_SCROLL = 0.6; // viewport heights of scroll for the hero → Construct transition
const LOAD_AT = 0.15; // warp progress at which the Construct starts loading
// The rain itself does the whitening; a pure white layer only takes over at the very end, as a flash.
const WASH: [number, number] = [0.92, 1];
const SCRIM_FADE: [number, number] = [0.4, 0.6]; // HUD scrims fade out (text gets a shadow instead)
const WASH_REDUCED: [number, number] = [0.15, 0.6]; // reduced motion: a quick plain crossfade
const SNAP_DELAY = 0.2; // seconds the scroll must be still before settling into a hold zone
const SNAP_DURATION = 0.5; // seconds for the settle (ease-out)
const SNAP_DELAY_TOUCH = 0.45; // touch: longer, and never while a finger is down
const SNAP_DURATION_TOUCH = 0.6; // phones and tablets: the settle across a gap between projects
// Phones and tablets: every scroll length here is × TOUCH_LENGTH (shared/smoothScroll.ts).
// Scroll weight per program, hold zones, flash and entry reveal: see scrollModel.ts.
// ------------------------------------------------------------------------------------------

/** ScrollTrigger id of the pinned programs (one segment per project, then the CRT). */
export const PROGRAMS_TRIGGER = "programs";
/** Share of the pinned scroll that is the programs (the rest is the CRT transition). */
export const PROGRAMS_SHARE = (SEGMENT_VH * projects.length) / (SEGMENT_VH * projects.length + CRT_VH);

/** HUD state during the warp: idle (not started), loading (in progress), white (washed out). */
export type WarpPhase = "idle" | "loading" | "white";

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Props = {
  anim: RefObject<SceneAnim>;
  reducedMotion: boolean;
  zone: Zone;
  index: number;
  warpBar: RefObject<HTMLDivElement | null>; // HUD progress bar, scaled with the warp
  hudLayer: RefObject<HTMLDivElement | null>; // HUD wrapper: the warp sets --hud-scrim on it
  onZoneChange: (zone: Zone) => void;
  onIndexChange: (index: number) => void;
  onWarpPhase: (phase: WarpPhase) => void;
};

/**
 * Everything below the hero up to the operator file. First a short warp: the rain speeds up,
 * the name breaks into falling glyphs, streaks turn to light and the screen washes white
 * (driven by `anim.warp`; HeroRain and HeroName react to it). Then the Construct fades in from
 * the white and pins while scroll steps through the programs one at a time. Scrolling past the
 * last program powers the Construct down like a CRT (line, dot, black) and the operator file
 * boots up from the dot.
 */
export default function ProgramsSection({
  anim,
  reducedMotion,
  zone,
  index,
  warpBar,
  hudLayer,
  onZoneChange,
  onIndexChange,
  onWarpPhase,
}: Props) {
  const warpRoomRef = useRef<HTMLDivElement>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null); // the Construct's picture: the CRT squeezes it
  const crtRef = useRef<HTMLDivElement>(null);
  const load = useRef<Progress>({ value: 1 }); // scroll-driven assembly of the current object
  const spin = useRef<Progress>({ value: 0 }); // segment progress, turned into rotation
  const leaderLine = useRef<SVGLineElement>(null);
  const leaderDot = useRef<SVGCircleElement>(null);
  const leaderFrom = useRef<HTMLSpanElement>(null);
  const leaderShow = useRef<Progress>({ value: 0 });
  const lastIndex = useRef(0);
  const shown = zone === "programs";
  const [loadScene, setLoadScene] = useState(false);
  const [logCount, setLogCount] = useState(0);
  // Laptops and desktops: as before. Phones and tablets: from the quality tier.
  const tier = useTier();
  const touch = tier !== "desktop";
  const lite = liteFor(tier);
  const dpr = touch ? TIER[tier].dpr : lite ? 1.5 : 2;
  const antialias = touch ? TIER[tier].antialias : true;
  // Phones and tablets (touch or < 1024px): the scrubbed scenes are TOUCH_LENGTH × longer.
  const mobileScroll = useMediaQuery(MOBILE_QUERY);
  const warpScroll = WARP_SCROLL * (mobileScroll ? TOUCH_LENGTH : 1);
  const project = projects[index];

  // A layout effect, so its cleanup (which unpins the section) runs before React removes the
  // section on unmount: once pinned, the section sits inside ScrollTrigger's pin-spacer, and
  // removing it from its original parent would throw (Replay intro, leaving the hero stage).
  useLayoutEffect(() => {
    const count = projects.length;
    const logLengths = projects.map((p) => p.log.length);
    const section = sectionRef.current;
    const wash = washRef.current;
    const flash = flashRef.current;
    let lastLogCount = -1;
    const [washFrom, washTo] = reducedMotion ? WASH_REDUCED : WASH;
    const washAt = (w: number) => smoothstep(washFrom, washTo, w);
    let inConstruct = false;
    let phase: WarpPhase = "idle";
    let snapTimer: number | undefined;
    let direction = 1;
    let sceneRequested = false;
    // Touch: a finger on the screen means the visitor is scrolling; the snap waits for them.
    const touchInput = isTouchDevice();
    let touching = false;
    let snapNow: (() => void) | null = null;
    let cut = false; // the CRT line has formed: the HUD and zone are the operator file's
    const crtOverlay = crtRef.current;
    const screen = screenRef.current;
    // The pin holds the programs, then CRT_VH more for the CRT transition.
    const programsVh = SEGMENT_VH * count;
    const totalVh = programsVh + CRT_VH;
    const split = (progress: number) => ({
      programs: Math.min(1, (progress * totalVh) / programsVh),
      crt: Math.min(1, Math.max(0, (progress * totalVh - programsVh) / CRT_VH)),
    });
    const setScrims = (w: number | null) => {
      const hud = hudLayer.current;
      if (!hud) return;
      if (w === null) hud.style.removeProperty("--hud-scrim");
      else hud.style.setProperty("--hud-scrim", String(1 - smoothstep(SCRIM_FADE[0], SCRIM_FADE[1], w)));
    };

    const ctx = gsap.context(() => {
      // 1. The warp: scroll progress drives the rain, the name break-up, the wash and the HUD bar.
      ScrollTrigger.create({
        trigger: warpRoomRef.current,
        start: "top top",
        end: "bottom top",
        onUpdate: (self) => {
          const w = self.progress;
          anim.current.warp = w;
          if (w > LOAD_AT && !sceneRequested) {
            sceneRequested = true;
            setLoadScene(true);
          }
          if (warpBar.current) warpBar.current.style.transform = `scaleX(${w})`;
          if (!inConstruct) {
            if (wash) wash.style.opacity = String(washAt(w));
            setScrims(w);
          }
          const next: WarpPhase = w < 0.001 ? "idle" : washAt(w) > 0.5 ? "white" : "loading";
          if (next !== phase) {
            phase = next;
            onWarpPhase(next);
          }
        },
      });

      // 2. The Construct: starts exactly where the warp ends (the pin's start is the end of the warp
      // room), with the first program already assembled. One segment of scroll per program.
      const programs = ScrollTrigger.create({
        id: PROGRAMS_TRIGGER, // the touch scroll rail reads the project positions from it
        trigger: section,
        start: "top top",
        end: () => `+=${window.innerHeight * totalVh * scrollLength()}`,
        pin: true,
        invalidateOnRefresh: true,
        onEnter: () => {
          setLoadScene(true);
          onZoneChange("programs");
          inConstruct = true;
          setScrims(null); // the Construct's white-theme scrims are back to normal
        },
        // Back up into the warp: full white again, then the warp's scrub takes over in reverse.
        onLeaveBack: () => {
          onZoneChange("hero");
          inConstruct = false;
          cut = false;
          clearCrt(crtOverlay, screen, section);
          window.clearTimeout(snapTimer);
          if (wash) wash.style.opacity = String(washAt(anim.current.warp));
          setScrims(anim.current.warp);
        },
        // Past the end (the CRT has run its course): the operator file, even after a fast fling.
        onLeave: () => {
          if (crtOverlay) drawCrt(crtOverlay, screen, section, 1, reducedMotion);
          cut = true;
          onZoneChange("file");
        },
        // Everything here is a pure function of scroll position (scrubbed), so nothing can be
        // left half-way and scrolling back reverses it exactly.
        onUpdate: (self) => {
          const { programs: progress, crt } = split(self.progress);
          const position = progress * count;
          if (self.direction) direction = self.direction;

          // The CRT power-down / power-up, and the switch to the operator file as the line forms.
          if (crtOverlay) {
            if (crt > 0) drawCrt(crtOverlay, screen, section, crt, reducedMotion);
            else clearCrt(crtOverlay, screen, section);
          }
          if ((crt >= LINE_AT) !== cut) {
            cut = crt >= LINE_AT;
            onZoneChange(cut ? "file" : "programs");
          }

          const phase = phaseAt(progress, logLengths);
          load.current.value = reducedMotion ? 1 : phase.load;
          spin.current.value = phase.local;
          leaderShow.current.value = phase.logCount > 0 && phase.load > 0.9 ? phase.alpha : 0;
          section?.style.setProperty("--program-alpha", String(phase.alpha));
          if (wash) wash.style.opacity = String(entryWhiteAt(position));
          if (flash) flash.style.opacity = reducedMotion ? "0" : String(flashAt(position, count));
          if (phase.logCount !== lastLogCount) {
            lastLogCount = phase.logCount;
            setLogCount(phase.logCount);
          }
          if (phase.index !== lastIndex.current) {
            lastIndex.current = phase.index;
            onIndexChange(phase.index);
          }

          // Gentle snap: only once scrolling has been still for SNAP_DELAY, to a hold-zone centre,
          // in the direction of travel. Every scroll update (the visitor's or the snap's own)
          // restarts the wait, so it never fights an active scroll.
          window.clearTimeout(snapTimer);
          if (reducedMotion || crt > 0 || touching) return; // no snapping inside the CRT transition
          snapNow = () => {
            if (!programs.isActive) return;
            const now = split(programs.progress);
            if (now.crt > 0) return;
            // Phones and tablets: see snapTargetTouch (never pulls a swipe back inside a project,
            // moves on past TOUCH_SNAP_FORWARD of a gap, never more than one project).
            const mobile = isMobileScroll();
            const position = now.programs * count;
            const target = mobile
              ? snapTargetTouch(position, direction, count, TOUCH_SNAP_FORWARD)
              : snapTarget(position, direction, count);
            if (target === null) return;
            const y = programs.start + (target / count) * (programs.end - programs.start) * (programsVh / totalVh);
            if (Math.abs(y - window.scrollY) > 2) scrollToY(y, { duration: mobile ? SNAP_DURATION_TOUCH : SNAP_DURATION });
          };
          snapTimer = window.setTimeout(snapNow, (touchInput ? SNAP_DELAY_TOUCH : SNAP_DELAY) * 1000);
        },
      });
    });
    // Sections below (operator file, skills) created their triggers before this pin existed:
    // re-sort by page position and recalculate so they account for the pinned scroll.
    ScrollTrigger.sort();
    ScrollTrigger.refresh();

    // Touch: hold the snap while a finger is down; check again once it lifts (momentum scrolling
    // keeps sending updates, which restart the wait as usual).
    const onTouchStart = () => {
      touching = true;
      window.clearTimeout(snapTimer);
    };
    const onTouchEnd = () => {
      touching = false;
      window.clearTimeout(snapTimer);
      if (snapNow) snapTimer = window.setTimeout(snapNow, SNAP_DELAY_TOUCH * 1000);
    };
    if (touchInput) {
      window.addEventListener("touchstart", onTouchStart, { passive: true });
      window.addEventListener("touchend", onTouchEnd, { passive: true });
      window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    }

    return () => {
      window.clearTimeout(snapTimer);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      clearCrt(crtOverlay, screen, section);
      setScrims(null);
      ctx.revert();
    };
  }, [anim, reducedMotion, warpBar, hudLayer, onZoneChange, onIndexChange, onWarpPhase]);

  return (
    <>
      {/*
        The warp's scroll room. The hero (rain, name) is fixed, so the screen stays put while this
        scrolls by: effectively pinned for WARP_SCROLL viewports, with no empty space after it.
      */}
      <div ref={warpRoomRef} style={{ height: `${warpScroll * 100}svh` }} />

      {/* The white wash over the end of the warp, faded off once the Construct is in. */}
      <div ref={washRef} aria-hidden className="pointer-events-none fixed inset-0 z-[8] bg-white opacity-0" />

      <section
        ref={sectionRef}
        aria-hidden
        className={`relative z-[7] h-svh w-full overflow-hidden bg-white ${shown ? "" : "invisible"}`}
      >
        {/* The picture: the CRT transition squeezes this into a line. */}
        <div ref={screenRef} className="absolute inset-0 origin-center bg-white">
          {/* Narrow: object on top, details and log below. Wide (lg): details | object | log. */}
          {/* Phones: the object takes the top 40%; on their side, the left half. */}
          <div className="absolute inset-x-0 top-0 h-[34%] lg:inset-0 lg:h-auto phone:h-[40%] short:inset-y-0 short:right-1/2 short:h-auto">
            {loadScene && (
              <ConstructScene
                index={index}
                load={load}
                spin={spin}
                leaderLineRef={leaderLine}
                leaderDotRef={leaderDot}
                leaderFromRef={leaderFrom}
                leaderShowRef={leaderShow}
                active={shown}
                lite={lite}
                dpr={dpr}
                antialias={antialias}
                reducedMotion={reducedMotion}
                eventSource={sectionRef}
              />
            )}
          </div>

          {/* Leader line: a technical callout from the first log line to the object (wide only). */}
          <svg className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block">
            <line ref={leaderLine} stroke="#111214" strokeWidth={1} style={{ opacity: 0 }} />
            <circle ref={leaderDot} r={3} fill="#111214" style={{ opacity: 0 }} />
          </svg>

          {/* Below 1024px the text and log scroll inside their panel if they don't fit. */}
          <div className="absolute inset-x-0 bottom-0 top-[34%] flex flex-col gap-7 overflow-hidden px-6 pb-28 lg:contents max-lg:overflow-y-auto phone:top-[40%] phone:gap-5 phone:pb-[calc(3.5rem+env(safe-area-inset-bottom))] phone:pl-[max(1.5rem,env(safe-area-inset-left))] phone:pr-[max(1.5rem,env(safe-area-inset-right))] short:left-1/2 short:top-0 short:pt-[calc(3.25rem+env(safe-area-inset-top))]">
            <div className="opacity-[var(--program-alpha,1)] lg:absolute lg:inset-y-0 lg:left-0 lg:flex lg:w-[30%] lg:items-center lg:pl-[6vw] lg:pr-4">
              <ProgramText key={index} project={project} index={index} total={projects.length} reducedMotion={reducedMotion} />
            </div>
            <div className="opacity-[var(--program-alpha,1)] lg:absolute lg:right-[5.5rem] lg:top-1/2 lg:w-[340px] lg:-translate-y-1/2">
              <ProgramLog key={index} project={project} count={logCount} reducedMotion={reducedMotion} anchorRef={leaderFrom} />
            </div>
          </div>

          {/* Along the far right edge, reading bottom to top (wide only). */}
          <p className="absolute right-7 top-1/2 hidden -translate-y-1/2 rotate-180 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.3em] text-black/40 opacity-[var(--program-alpha,1)] [writing-mode:vertical-rl] lg:block">
            Program {String(index + 1).padStart(2, "0")} / {project.name} / {project.status}
          </p>

          <div ref={flashRef} className="pointer-events-none absolute inset-0 z-20 bg-white opacity-0" />
        </div>
      </section>
      <CrtOverlay ref={crtRef} />
    </>
  );
}
