"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

const LINES = ["Someone is looking for a developer.", "You found one.", "Choose."];

// Timing in seconds. Total lands around 4s.
const FIRST_DELAY = 0.4; // cursor blinks alone before typing
const KEY_MIN = 0.022; // fastest keystroke
const KEY_JITTER = 0.04; // random extra per keystroke
const LINE_PAUSE = 0.3; // between lines (+ up to 0.15 random)
const HOLD = 0.5; // after the last line, before clearing

export default function BootSequence({ onDone }: { onDone: () => void }) {
  const lineRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [activeLine, setActiveLine] = useState(0);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    const tl = gsap.timeline({ onComplete: onDone });
    let at = FIRST_DELAY;

    LINES.forEach((line, li) => {
      if (li > 0) {
        at += LINE_PAUSE + Math.random() * 0.15;
        tl.call(() => setActiveLine(li), [], at);
      }
      for (let i = 0; i < line.length; i++) {
        // Uneven, human rhythm: occasional hesitation before a new word.
        const hesitate = line[i] === " " && Math.random() < 0.3 ? 0.09 : 0;
        at += KEY_MIN + Math.random() * KEY_JITTER + hesitate;
        tl.call(
          () => {
            const el = lineRefs.current[li];
            if (el) el.textContent = line.slice(0, i + 1);
          },
          [],
          at,
        );
      }
    });

    at += HOLD;
    tl.call(() => setCleared(true), [], at);
    tl.to({}, { duration: 0.2 }, at); // brief black beat before the choice

    return () => {
      tl.kill();
    };
  }, [onDone]);

  return (
    <>
      <div
        aria-hidden
        className="fixed left-0 top-0 p-6 font-mono text-sm leading-relaxed text-[#c9f7d6] sm:p-10 sm:text-base"
      >
        {!cleared &&
          LINES.map((_, i) => (
            <div key={i} className="whitespace-pre">
              <span
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
              />
              {i === activeLine && (
                <span className="ml-px inline-block h-[1.15em] w-[0.6em] translate-y-[0.2em] animate-[blink_1s_steps(1,end)_infinite] bg-current" />
              )}
            </div>
          ))}
      </div>
      <p className="sr-only">{LINES.join(" ")}</p>
    </>
  );
}
