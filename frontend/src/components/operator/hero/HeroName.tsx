"use client";

import { Fragment, useLayoutEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { GLYPHS } from "../shared/glyphAtlas";
import { mulberry32 } from "../shared/random";
import type { SceneAnim } from "../types";

// Lines of words. Words are separate spans with real spaces between them, so gaps never collapse.
const NAME_LINES = [["PRITHVI"], ["SINGH", "CHAUHAN"]];
export const TAGLINE = "FULL-STACK AI DEVELOPER  ·  AGENTS, LLM SYSTEMS, AUTOMATION";
const [TAGLINE_LEAD, TAGLINE_REST] = TAGLINE.split("  ·  ");
const PROMPT = "> INITIALISING OPERATOR PROFILE";

// --- Feel ---------------------------------------------------------------------------------
const DECODE_DURATION = 1.2; // first letter starts to last letter locks
const MIN_SCRAMBLE = 0.25; // every letter scrambles at least this long
const SCRAMBLE_INTERVAL = 0.05; // how often a scrambling letter changes
const TAGLINE_DELAY = 0.15; // after the name settles
const TAGLINE_CHAR = 0.022; // per typed character
const GLITCH_EVERY: [number, number] = [2.5, 5]; // seconds between single-letter glitches
const GLITCH_HOLD = 0.08; // seconds a glitched letter stays wrong

// Break-up during the warp, in warp progress (0..1). Each character starts somewhere in its
// part's range and has fallen off-screen by BREAK_END. The prompt line goes first.
const BREAK_START = { prompt: [0.2, 0.28], name: [0.25, 0.4], tagline: [0.3, 0.45] } as const;
const BREAK_END = 0.6;
const FALL_SPEED: [number, number] = [0.6, 1.5]; // per character, × screen height by BREAK_END
// The dark backdrop goes as the letters start to break, and is gone before the rain brightens.
const BACKDROP_FADE: [number, number] = [0.22, 0.42];
// ------------------------------------------------------------------------------------------

type Part = keyof typeof BREAK_START;

// Katakana and digits only (no symbols) for the scramble.
const SCRAMBLE = GLYPHS.filter((g) => !":.=*+<>|".includes(g));
const randomGlyph = () => SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The hero name over the rain, lower left. Visual only (aria-hidden): the server-rendered
 * h1 in app/page.tsx is what screen readers and search engines get.
 */
export default function HeroName({ anim, reducedMotion }: { anim: RefObject<SceneAnim>; reducedMotion: boolean }) {
  const chars = useRef(new Map<string, HTMLSpanElement>());
  const backdropRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);

  const register = (key: string) => (el: HTMLSpanElement | null) => {
    if (el) chars.current.set(key, el);
    else chars.current.delete(key);
  };

  // Layout effect: scramble before the first paint, so the real name never flashes.
  useLayoutEffect(() => {
    if (reducedMotion) return; // rendered settled: no decode, glitches or break-up
    const all = [...chars.current.values()];
    const backdrop = backdropRef.current;
    const cursor = cursorRef.current;
    const byPart = (part: Part) => all.filter((el) => el.dataset.part === part);
    const letters = byPart("name");
    const typed = byPart("tagline");
    const restore = (el: HTMLSpanElement) => (el.textContent = el.dataset.char ?? "");

    letters.forEach((el) => (el.textContent = randomGlyph()));
    typed.forEach((el) => (el.textContent = ""));

    // --- Decode the name, then type the tagline.
    let lastSwap = 0;
    const total = DECODE_DURATION + TAGLINE_DELAY + TAGLINE.length * TAGLINE_CHAR;
    const intro = gsap.timeline({ onComplete: () => scheduleGlitch() }).to(
      {},
      {
        duration: total,
        ease: "none",
        onUpdate() {
          const t = intro.time();
          const swap = t - lastSwap >= SCRAMBLE_INTERVAL;
          if (swap) lastSwap = t;
          letters.forEach((el, i) => {
            const lockAt = MIN_SCRAMBLE + (i / Math.max(letters.length - 1, 1)) * (DECODE_DURATION - MIN_SCRAMBLE);
            if (t >= lockAt) restore(el);
            else if (swap) el.textContent = randomGlyph();
          });
          const count = Math.floor((t - DECODE_DURATION - TAGLINE_DELAY) / TAGLINE_CHAR);
          typed.forEach((el, i) => (el.textContent = i < count ? (el.dataset.char ?? "") : ""));
        },
      },
    );

    // --- Idle glitch: one letter at a time flips to a glyph and snaps back. Not during the warp.
    let glitch: gsap.core.Tween | null = null;
    const scheduleGlitch = () => {
      glitch = gsap.delayedCall(gsap.utils.random(...GLITCH_EVERY), () => {
        if (anim.current.warp > 0) return scheduleGlitch();
        const el = letters[Math.floor(Math.random() * letters.length)];
        el.textContent = randomGlyph();
        glitch = gsap.delayedCall(GLITCH_HOLD, () => {
          if (anim.current.warp === 0) restore(el);
          scheduleGlitch();
        });
      });
    };

    // --- Break-up: a pure function of the warp, so scrolling back reassembles the name exactly.
    const rand = mulberry32(415);
    const pieces = all.map((el) => {
      const [from, to] = BREAK_START[el.dataset.part as Part];
      return {
        el,
        start: from + rand() * (to - from),
        fall: FALL_SPEED[0] + rand() * (FALL_SPEED[1] - FALL_SPEED[0]),
        glyph: SCRAMBLE[Math.floor(rand() * SCRAMBLE.length)],
      };
    });
    let lastWarp = 0;
    const onTick = () => {
      const w = anim.current.warp;
      if (w === lastWarp) return;
      // The visitor started scrolling: finish the intro so it can't fight the break-up.
      if (intro.progress() < 1) intro.progress(1);
      lastWarp = w;
      const vh = window.innerHeight;
      for (const p of pieces) {
        const local = Math.min(1, Math.max(0, (w - p.start) / (BREAK_END - p.start)));
        if (local <= 0) {
          restore(p.el);
          p.el.style.transform = "";
          p.el.style.opacity = "";
          p.el.style.color = "";
          continue;
        }
        p.el.textContent = p.glyph;
        p.el.style.color = "#3dff7a";
        p.el.style.transform = `translateY(${Math.pow(local, 1.7) * p.fall * vh}px)`;
        p.el.style.opacity = String(1 - smoothstep(0.7, 1, local));
      }
      const fade = String(1 - smoothstep(BACKDROP_FADE[0], BACKDROP_FADE[1], w));
      if (backdrop) backdrop.style.opacity = fade;
      // The cursor goes the moment the transition starts. (Visibility, not opacity: the blink
      // animation owns opacity.)
      if (cursor) cursor.style.visibility = w > 0 ? "hidden" : "";
    };
    gsap.ticker.add(onTick);

    return () => {
      gsap.ticker.remove(onTick);
      intro.kill();
      glitch?.kill();
      for (const { el } of pieces) {
        restore(el);
        el.style.transform = el.style.opacity = el.style.color = "";
      }
      if (backdrop) backdrop.style.opacity = "";
      if (cursor) cursor.style.visibility = "";
    };
  }, [anim, reducedMotion]);

  let n = 0;
  /** Text as word spans (so wrapping works) of character spans (so each can break away). */
  const renderText = (text: string, part: Part, charClass = "") =>
    text.split(" ").map((word, wi) => (
      <Fragment key={wi}>
        {wi > 0 && " "}
        <span className="inline-block whitespace-nowrap">
          {[...word].map((char, ci) => {
            const key = `${part}-${n++}`;
            return (
              <span key={ci} className="relative inline-block">
                {/* Invisible real character holds the width while the visible one changes. */}
                <span className="invisible">{char}</span>
                <span ref={register(key)} data-part={part} data-char={char} className={`absolute inset-0 text-center ${charClass}`}>
                  {char}
                </span>
              </span>
            );
          })}
        </span>
      </Fragment>
    ));

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[5]">
      {/* Left edge on the HUD's left text column; bottom ~22% of the screen above the bottom HUD row.
          data-hero-name: the hero head keeps clear of this block. */}
      <div
        data-hero-name
        className="absolute bottom-[calc(64px+22svh)] left-4 right-4 motion-safe:animate-[fade-in_0.8s_ease-out_both] sm:bottom-[calc(76px+22svh)] sm:left-9 sm:right-auto phone:left-[max(1rem,env(safe-area-inset-left))] short:bottom-[calc(3rem+env(safe-area-inset-bottom))] short:left-[max(2.25rem,env(safe-area-inset-left))]"
      >
        {/*
          Dark backdrop shaped to the block: solid black under the text (so no rain glyph ever
          crosses it), feathering out through a wide shadow.
        */}
        <div ref={backdropRef} className="absolute -inset-x-6 -inset-y-5 bg-black shadow-[0_0_90px_70px_#000] sm:-inset-x-10 sm:-inset-y-8" />

        <div className="pointer-events-auto relative">
          <p className="mb-4 whitespace-pre-wrap font-mono text-[11px] tracking-[0.25em] text-[#3dff7a]/50 sm:mb-5 sm:text-[12px] short:mb-2 short:text-[10px]">
            {renderText(PROMPT, "prompt")}
          </p>

          <p className="font-display text-[15vw] font-extrabold uppercase leading-[0.88] tracking-[0.01em] text-[#e6ffee] [font-variation-settings:'opsz'_72] sm:text-[clamp(3rem,9vw,11rem)] phone:text-[clamp(2.75rem,15vw,5.5rem)] short:text-[clamp(2.25rem,min(8vw,18svh),5.5rem)]">
            {NAME_LINES.map((words, li) => (
              <span key={li} className="block">
                {renderText(words.join(" "), "name")}
              </span>
            ))}
          </p>

          <p className="mt-5 max-w-[46rem] whitespace-pre-wrap font-mono text-[14px] uppercase tracking-[0.18em] text-[#5dff94] sm:mt-6 sm:text-[15px] phone:text-[clamp(12px,3.6vw,14px)] short:mt-3 short:text-[12px]">
            {/* Phones: the separator goes and the line breaks in its place, so it wraps cleanly. */}
            {renderText(TAGLINE_LEAD, "tagline")}
            <span className="phone:hidden">
              {"  "}
              {renderText("·", "tagline")}
              {"  "}
            </span>
            <span className="hidden phone:block" />
            {renderText(TAGLINE_REST, "tagline")}
            <span
              ref={cursorRef}
              className="ml-1 inline-block h-[1.05em] w-[0.6em] translate-y-[0.15em] bg-[#5dff94] motion-safe:animate-[blink_1s_steps(1,end)_infinite]"
            />
          </p>
        </div>
      </div>
    </div>
  );
}
