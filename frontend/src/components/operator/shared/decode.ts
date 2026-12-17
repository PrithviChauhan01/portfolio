import gsap from "gsap";
import { GLYPHS } from "./glyphAtlas";

// Katakana and digits only (no symbols) for the scramble.
const SCRAMBLE = GLYPHS.filter((g) => !":.=*+<>|".includes(g));
const SCRAMBLE_INTERVAL = 0.05; // seconds between scrambled characters changing

const randomGlyph = () => SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];

/**
 * Decode-in: every character of each element cycles through katakana and digits, then locks
 * into place left to right. Each element's final text comes from its data-text attribute.
 * Returns the timeline; killing it leaves the final text in place.
 */
export function decodeElements(
  elements: HTMLElement[],
  { duration = 0.7, stagger = 0.08, minScramble = 0.15 } = {},
) {
  const items = elements.map((el, n) => {
    const text = el.dataset.text ?? el.textContent ?? "";
    // Long text (a sentence) locks faster per character than a short name.
    const span = Math.min(duration, 0.25 + text.length * 0.012);
    return { el, text, start: n * stagger, span };
  });

  let lastSwap = -1;
  const total = Math.max(...items.map((it) => it.start + minScramble + it.span), 0);

  const render = (t: number) => {
    const swap = t - lastSwap >= SCRAMBLE_INTERVAL;
    if (swap) lastSwap = t;
    if (!swap && t < total) return;
    for (const { el, text, start, span } of items) {
      let out = "";
      for (let i = 0; i < text.length; i++) {
        const lockAt = start + minScramble + (i / Math.max(text.length - 1, 1)) * span;
        out += text[i] === " " || t >= lockAt ? text[i] : t < start ? " " : randomGlyph();
      }
      el.textContent = out;
    }
  };

  render(0);
  const tl = gsap.timeline({
    onComplete: () => items.forEach(({ el, text }) => (el.textContent = text)),
    onInterrupt: () => items.forEach(({ el, text }) => (el.textContent = text)),
  });
  tl.to({}, { duration: total, ease: "none", onUpdate: () => render(tl.time()) });
  return tl;
}
