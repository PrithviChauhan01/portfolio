"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Hud from "@/components/operator/hud/Hud";
import { CELL_ASPECT } from "@/components/operator/hero/HeroRain";
import { PHONE_QUERY } from "@/components/operator/shared/device";
import { GLYPHS } from "@/components/operator/shared/glyphAtlas";
import { usePageVisible, usePrefersReducedMotion } from "@/components/operator/shared/hooks";
import { clearIntroChoice } from "@/components/operator/shared/storage";
import {
  advance,
  BONUS_TIME,
  comboShown,
  DIRS,
  levelFor,
  newGame,
  nextDir,
  resize,
  step,
  tickMs,
  turn,
  type Dir,
  type Game,
  type Point,
} from "./snake";

const PlaygroundRain = dynamic(() => import("./PlaygroundRain"), { ssr: false });

// --- Tuning -------------------------------------------------------------------------------
const RAIN_CELL = { desktop: 20, mobile: 20 }; // rain cell height in CSS px; the snake uses the same cells
const PHONE_BARS = 44; // px (plus the safe area) the phone HUD's top and bottom bars take; the field sits between
const FIELD = 0.96; // play field: this share of the viewport, centred
const FIELD_EDGE = "rgba(61,255,122,0.15)"; // 1px line around the field
const EVEN_SPEED = true; // cells are narrower than tall: sideways moves tick faster to cover the same px/s
const HEAD = "#e8fff0";
const BODY = [61, 255, 122]; // #3dff7a, just behind the head
const TAIL = [5, 51, 18]; // dark green at the tail (the rain's own trail end)
const GLYPH_CHANGE = 0.25; // chance per tick that a body glyph changes (≈ every 4 ticks)
const HEAD_GLYPH_CHANGE = 0.7; // the head changes more often, like a rain drop's head
const PILL = "#ff3b3b"; // the only red on screen
const PILL_PULSE = 0.04; // scale swing
const RING_PERIOD = 1; // seconds between expanding rings (and one pulse)
const BONUS = "#ffffff"; // the glitch pill
const BONUS_CYCLE = 0.08; // seconds per glyph change
const BONUS_GLITCH = 0.08; // chance per frame of a sideways jitter
const HUD_PAD = 8; // px kept clear around HUD text when placing pills
const FLICKER_TIME = 0.5; // death: the snake flickers this long...
const FLICKER_RATE = 14; // ...at this many on/off changes per second...
const FALL_TIME = 1.1; // ...then its glyphs fall away for this long (a missed bonus too)
const SWIPE_MIN = 24; // px of finger travel that counts as a swipe
// ------------------------------------------------------------------------------------------

const BEST_KEY = "operator:snake-best";
const KATAKANA_COUNT = 56; // first glyphs in GLYPHS are katakana: drawn mirrored, like the rain
const EXIT_TEXT = "text-[#ffd84a]";

type Status = "start" | "playing" | "paused" | "dying" | "dead";
/** The play field: cols x rows rain cells of cellW x cellH CSS px, its top-left corner at (ox, oy). */
type Layout = {
  cellW: number;
  cellH: number;
  cols: number;
  rows: number;
  ox: number;
  oy: number;
  rainCell: number;
  narrow: boolean;
};
type Falling = { x: number; y: number; vx: number; vy: number; glyph: number; color: string; age: number };
type Result = { length: number; newRecord: boolean };

const randomGlyph = () => Math.floor(Math.random() * GLYPHS.length);

/** Body colour for a segment, t = 0 behind the head to 1 at the tail: the rain's trail fade. */
const bodyColor = (t: number) => {
  const k = t * t * (3 - 2 * t); // smoothstep
  return `rgb(${BODY.map((c, i) => Math.round(c + (TAIL[i] - c) * k)).join(",")})`;
};

/** Glyphs that drop away from a point under gravity. */
const fallFrom = (x: number, y: number, glyph: number, color: string): Falling => ({
  x,
  y,
  vx: (Math.random() - 0.5) * 60,
  vy: -40 + Math.random() * 220,
  glyph,
  color,
  age: 0,
});

function readBest() {
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(best: number) {
  try {
    window.localStorage.setItem(BEST_KEY, String(best));
  } catch {
    // Storage blocked: the best score just lasts for this visit.
  }
}

/**
 * The rain's own cells, as many as fit in FIELD of the viewport, centred. The left edge snaps
 * to a rain column so the snake runs in the same columns as the rain.
 */
function measure(): Layout {
  // Phones (portrait or on their side) get the slim phone HUD; laptops and desktops never do.
  const narrow = window.matchMedia(PHONE_QUERY).matches;
  const rainCell = narrow ? RAIN_CELL.mobile : RAIN_CELL.desktop;
  const cellH = rainCell;
  const cellW = rainCell * CELL_ASPECT;
  if (narrow) return phoneField(rainCell, cellW, cellH);
  const cols = Math.max(8, Math.floor((window.innerWidth * FIELD) / cellW));
  const rows = Math.max(8, Math.floor((window.innerHeight * FIELD) / cellH));
  return {
    cellW,
    cellH,
    cols,
    rows,
    ox: Math.round((window.innerWidth - cols * cellW) / 2 / cellW) * cellW,
    oy: Math.round((window.innerHeight - rows * cellH) / 2),
    rainCell,
    narrow,
  };
}

/** The device's safe-area insets in px (notch, home indicator), read through a probe element. */
function safeInsets() {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const inset = {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
  probe.remove();
  return inset;
}

/** Phones: the field fits between the HUD bars and inside the safe area, so nothing hides under them. */
function phoneField(rainCell: number, cellW: number, cellH: number): Layout {
  const inset = safeInsets();
  const top = PHONE_BARS + inset.top;
  const width = window.innerWidth - inset.left - inset.right;
  const height = window.innerHeight - top - PHONE_BARS - inset.bottom;
  const cols = Math.max(8, Math.floor((width * FIELD) / cellW));
  const rows = Math.max(8, Math.floor(height / cellH));
  return {
    cellW,
    cellH,
    cols,
    rows,
    ox: Math.round((inset.left + (width - cols * cellW) / 2) / cellW) * cellW,
    oy: Math.round(top + (height - rows * cellH) / 2),
    rainCell,
    narrow: true,
  };
}

/** SNAKE.EXE: a glyph snake across the whole screen, the rain gone quiet behind it. */
export default function SnakeGame() {
  const router = useRouter();
  const reducedMotion = usePrefersReducedMotion();
  const visible = usePageVisible();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layout = useRef<Layout | null>(null);
  const zones = useRef<DOMRect[]>([]); // screen areas the HUD covers
  const game = useRef<Game | null>(null);
  const glyphs = useRef<number[]>([]);
  const falling = useRef<Falling[]>([]); // the dead snake
  const debris = useRef<Falling[]>([]); // missed bonus pills
  const bursts = useRef<number[]>([]);
  const comboRef = useRef(1);
  const statusRef = useRef<Status>("start");
  const [status, setStatusState] = useState<Status>("start");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(readBest);
  const [combo, setCombo] = useState(1);
  const [result, setResult] = useState<Result>({ length: 0, newRecord: false });
  const [rainCell, setRainCell] = useState(() => measure().rainCell);
  const [announce, setAnnounce] = useState("");

  const setStatus = useCallback((next: Status) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  // Pills never spawn under HUD text (the snake may still pass beneath it).
  const blocked = useCallback((p: Point) => {
    const l = layout.current;
    if (!l) return false;
    const x0 = l.ox + p.x * l.cellW;
    const y0 = l.oy + p.y * l.cellH;
    return zones.current.some(
      (z) =>
        x0 + l.cellW > z.left - HUD_PAD &&
        x0 < z.right + HUD_PAD &&
        y0 + l.cellH > z.top - HUD_PAD &&
        y0 < z.bottom + HUD_PAD,
    );
  }, []);

  // On phones the HUD is two solid bars; on desktop only its text blocks count.
  const measureZones = useCallback(() => {
    const selector = layout.current?.narrow ? "[data-hud-bar], [data-hud-zone]" : "[data-hud-zone]";
    zones.current = Array.from(document.querySelectorAll(selector), (el) => el.getBoundingClientRect());
    const g = game.current;
    if (g) resize(g, g.cols, g.rows); // moves the pills out if they're now covered
  }, []);

  const start = useCallback(() => {
    const l = layout.current;
    if (!l) return;
    game.current = newGame(l.cols, l.rows, blocked);
    glyphs.current = game.current.snake.map(randomGlyph);
    falling.current = [];
    debris.current = [];
    comboRef.current = 1;
    setScore(0);
    setCombo(1);
    setStatus("playing");
    setAnnounce("Game started.");
  }, [blocked, setStatus]);

  const exit = useCallback(() => router.push("/"), [router]);

  // Grid: the whole viewport, recomputed on resize. The canvas covers it at device pixels.
  useEffect(() => {
    const onResize = () => {
      const l = (layout.current = measure());
      setRainCell(l.rainCell);
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(window.innerWidth * dpr);
        canvas.height = Math.round(window.innerHeight * dpr);
        canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (game.current) resize(game.current, l.cols, l.rows);
      measureZones();
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [measureZones]);

  // The HUD changes with the status: re-read what it covers.
  useEffect(measureZones, [status, measureZones]);

  // Hidden tab: pause.
  useEffect(() => {
    if (!visible && statusRef.current === "playing") setStatus("paused");
  }, [visible, setStatus]);

  // Keyboard. Arrows and WASD both work. e.key catches the letter wherever the layout puts it
  // (lowercased, so Caps Lock doesn't matter); e.code catches the physical WASD position
  // (ZQSD on AZERTY, and so on).
  useEffect(() => {
    const keyDirs: Record<string, Dir> = {
      arrowup: DIRS.up,
      arrowdown: DIRS.down,
      arrowleft: DIRS.left,
      arrowright: DIRS.right,
      w: DIRS.up,
      s: DIRS.down,
      a: DIRS.left,
      d: DIRS.right,
    };
    const codeDirs: Record<string, Dir> = {
      ArrowUp: DIRS.up,
      ArrowDown: DIRS.down,
      ArrowLeft: DIRS.left,
      ArrowRight: DIRS.right,
      KeyW: DIRS.up,
      KeyS: DIRS.down,
      KeyA: DIRS.left,
      KeyD: DIRS.right,
    };
    // Menus: directions move focus between the panel's buttons.
    const moveFocus = (dir: Dir) => {
      const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-screen-button]"));
      if (buttons.length === 0) return;
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const by = dir.x + dir.y > 0 ? 1 : -1;
      buttons[at < 0 ? 0 : (at + by + buttons.length) % buttons.length].focus();
    };
    const onKey = (e: KeyboardEvent) => {
      // Escape first, before any other check, from any state (start, playing, paused, dead).
      if (e.key === "Escape" || e.code === "Escape") {
        exit();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
      const s = statusRef.current;
      const key = (e.key ?? "").toLowerCase(); // autofill fires keydown with no key
      const dir = keyDirs[key] ?? codeDirs[e.code];
      if (dir) {
        if (key.startsWith("arrow") || e.code.startsWith("Arrow")) e.preventDefault(); // never scroll the page
        if (s === "playing" && game.current) turn(game.current, dir);
        else if (s === "paused") moveFocus(dir);
      } else if (key === " " || key === "p" || e.code === "Space" || e.code === "KeyP") {
        e.preventDefault();
        if (e.repeat) return;
        if (s === "playing") setStatus("paused");
        else if (s === "paused") setStatus("playing");
      } else if (key === "enter" || e.code === "NumpadEnter") {
        if (e.repeat) return;
        // Let a focused link or button handle its own Enter.
        if ((e.target as HTMLElement).closest("a, button")) return;
        if (s === "start" || s === "dead") start();
        else if (s === "paused") setStatus("playing");
      }
    };
    /*
     * Window, capture phase: this runs before any element or bubbling listener, so nothing in
     * the page can swallow Escape. Audit (every keydown listener in src/): ChoiceButtons
     * (arrows only), SendMessage (closes its popover, never preventDefault/stopPropagation on
     * Escape), this one. Lenis, ScrollTrigger, R3F and the HUD add none.
     * How it was checked: grep -rn "keydown|preventDefault|stopPropagation" src/ lists only those
     * three. Manual test: open /playground, press Esc on the start screen, mid-game (focus on
     * the page), paused (focus on a menu button) and on the game-over screen; each returns to /.
     * The one case it can't cover: in browser fullscreen, the browser takes Esc to leave it.
     */
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [start, exit, setStatus]);

  // Loop: rAF draws every frame; the game moves on a fixed tick. rAF stops in hidden tabs.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let deathTime = 0;

    const die = () => {
      const g = game.current!;
      const final = g.score;
      const prevBest = readBest();
      const newBest = Math.max(final, prevBest);
      saveBest(newBest);
      setBest(newBest);
      setResult({ length: g.snake.length, newRecord: final > prevBest });
      setAnnounce(`Signal lost. Score ${final}. Best ${newBest}.${final > prevBest ? " New record." : ""}`);
      if (reducedMotion) {
        setStatus("dead");
        return;
      }
      falling.current = [];
      deathTime = 0;
      setStatus("dying");
    };

    // After the flicker, the snake's glyphs fall away.
    const shatter = (l: Layout, g: Game) => {
      falling.current = g.snake.map((p, i) =>
        fallFrom(
          l.ox + (p.x + 0.5) * l.cellW,
          l.oy + (p.y + 0.5) * l.cellH,
          glyphs.current[i] ?? randomGlyph(),
          i === 0 ? HEAD : bodyColor(i / Math.max(g.snake.length - 1, 1)),
        ),
      );
    };

    const fall = (list: Falling[], dt: number) => {
      for (const f of list) {
        f.vy += 900 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.age += dt;
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(now - last, 100) / 1000;
      last = now;
      const g = game.current;
      const l = layout.current;
      const s = statusRef.current;

      if (s === "playing" && g && l) {
        // A missed bonus pill breaks into glyphs that fall away.
        const { bonusMissed } = advance(g, dt);
        if (bonusMissed) {
          setAnnounce("Bonus pill lost.");
          if (!reducedMotion) {
            const x = l.ox + (bonusMissed.x + 0.5) * l.cellW;
            const y = l.oy + (bonusMissed.y + 0.5) * l.cellH;
            for (let i = 0; i < 6; i++) debris.current.push(fallFrom(x, y, randomGlyph(), BONUS));
          }
        }

        acc += dt * 1000;
        // Cells are narrower than they are tall, so sideways moves can tick faster.
        const moveMs = () =>
          tickMs(levelFor(g.pills)) * (EVEN_SPEED && nextDir(g).x !== 0 ? l.cellW / l.cellH : 1);
        for (let tick = moveMs(); acc >= tick; tick = moveMs()) {
          acc -= tick;
          const outcome = step(g);
          if (outcome.died) {
            die();
            break;
          }
          if (outcome.ate) {
            setScore(g.score);
            setAnnounce(`Score ${g.score}.${outcome.ate === "bonus" ? " Bonus." : ""}`);
            // Fire the rain column under the eaten pill.
            if (!reducedMotion) bursts.current.push(Math.floor((l.ox + (g.snake[0].x + 0.5) * l.cellW) / l.cellW));
            if (outcome.ate === "pill" && g.bonus?.left === BONUS_TIME) setAnnounce(`Score ${g.score}. Bonus pill.`);
          }
          // One glyph per segment; a few change each tick, the head most often.
          while (glyphs.current.length < g.snake.length) glyphs.current.push(randomGlyph());
          glyphs.current.length = g.snake.length;
          if (!reducedMotion) {
            glyphs.current = glyphs.current.map((glyph, i) =>
              Math.random() < (i === 0 ? HEAD_GLYPH_CHANGE : GLYPH_CHANGE) ? randomGlyph() : glyph,
            );
          }
        }

        const shown = comboShown(g);
        if (shown !== comboRef.current) {
          comboRef.current = shown;
          setCombo(shown);
        }
      } else {
        acc = 0;
      }

      if (s !== "paused" && debris.current.length > 0) {
        fall(debris.current, dt);
        debris.current = debris.current.filter((f) => f.age < FALL_TIME);
      }

      if (s === "dying" && g && l) {
        deathTime += dt;
        if (deathTime >= FLICKER_TIME && falling.current.length === 0) shatter(l, g);
        fall(falling.current, dt);
        if (deathTime >= FLICKER_TIME + FALL_TIME) setStatus("dead");
      }

      if (l) draw(l, g, s, deathTime, now / 1000);
    };

    const draw = (l: Layout, g: Game | null, s: Status, deathTime: number, time: number) => {
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      // The field's edge: one faint line.
      ctx.strokeStyle = FIELD_EDGE;
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(l.ox) - 0.5, l.oy - 0.5, Math.round(l.cols * l.cellW) + 1, l.rows * l.cellH + 1);

      // Glyphs drawn exactly like the rain's: the shader shows 86% of each atlas slot's height
      // in a cell (font at 80% of the slot), and the slot's natural width.
      ctx.font = `bold ${((l.cellH * 0.8) / 0.86).toFixed(2)}px "MS Gothic", "Noto Sans Mono CJK JP", "Osaka-Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const glyphAt = (index: number, x: number, y: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(index < KATAKANA_COUNT ? -0.86 : 0.86, 1);
        ctx.fillText(GLYPHS[index], 0, 0);
        ctx.restore();
      };
      const cx = (p: Point) => l.ox + (p.x + 0.5) * l.cellW;
      const cy = (p: Point) => l.oy + (p.y + 0.5) * l.cellH;
      const capsule = (x: number, y: number, angle: number, length: number, thickness: number) => {
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.roundRect(-length / 2, -thickness / 2, length, thickness, thickness / 2);
      };

      // Falling glyphs: the dead snake, and missed bonus pills.
      const drawFalling = (list: Falling[]) => {
        for (const f of list) {
          ctx.globalAlpha = Math.max(0, 1 - f.age / FALL_TIME);
          ctx.fillStyle = f.color;
          glyphAt(f.glyph, f.x, f.y);
        }
        ctx.globalAlpha = 1;
      };
      drawFalling(debris.current);
      if (s === "dying") drawFalling(falling.current);
      if (!g || s === "start" || s === "dead") return;

      // The red pill: a solid capsule about a cell tall, with a white highlight.
      // It pulses gently and sends out a thin ring every second.
      const cell = l.cellH;
      const animate = !reducedMotion && s === "playing";
      const px = cx(g.pill);
      const py = cy(g.pill);
      if (animate) {
        const t = (time % RING_PERIOD) / RING_PERIOD;
        ctx.strokeStyle = `rgba(255,59,59,${0.7 * (1 - t)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, cell * (0.45 + t * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      }
      const pulse = animate ? 1 + Math.sin((time * Math.PI * 2) / RING_PERIOD) * PILL_PULSE : 1;
      const length = cell * 1.05 * pulse;
      const thickness = cell * 0.5 * pulse;
      ctx.save();
      capsule(px, py, -Math.PI / 4, length, thickness);
      ctx.fillStyle = PILL;
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.roundRect(-length / 2 + thickness * 0.4, -thickness * 0.32, length * 0.42, thickness * 0.18, thickness * 0.09);
      ctx.fill();
      ctx.restore();

      // The glitch pill: a white glyph cycling inside a shimmering capsule outline, now and
      // then jumping sideways, with a thin bar under it for the time left.
      if (g.bonus) {
        const shimmer = animate ? 0.75 + 0.25 * Math.sin(time * 14) : 1;
        const bx = cx(g.bonus.at) + (animate && Math.random() < BONUS_GLITCH ? (Math.random() - 0.5) * 4 : 0);
        const by = cy(g.bonus.at);
        ctx.save();
        capsule(bx, by, Math.PI / 4, cell * 1.3, cell * 0.66);
        ctx.strokeStyle = `rgba(255,255,255,${0.55 * shimmer})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = shimmer;
        ctx.fillStyle = BONUS;
        glyphAt(reducedMotion ? 0 : (Math.floor(time / BONUS_CYCLE) * 7919) % GLYPHS.length, bx, by);
        ctx.globalAlpha = 1;
        const barW = cell * 1.3;
        const barY = Math.round(by + cell * 0.85);
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.fillRect(cx(g.bonus.at) - barW / 2, barY, barW, 2);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillRect(cx(g.bonus.at) - barW / 2, barY, (barW * Math.max(0, g.bonus.left)) / BONUS_TIME, 2);
      }

      // Death, part one: the snake flickers.
      if (s === "dying" && (deathTime >= FLICKER_TIME || Math.floor(deathTime * FLICKER_RATE) % 2 === 1)) return;

      // The snake is a rain stream: green glyphs fading from bright behind the head to dark
      // green at the tail, led by a near-white head glyph.
      const len = g.snake.length;
      for (let i = len - 1; i > 0; i--) {
        ctx.fillStyle = bodyColor((i - 1) / Math.max(len - 2, 1));
        glyphAt(glyphs.current[i] ?? 0, cx(g.snake[i]), cy(g.snake[i]));
      }
      ctx.fillStyle = HEAD;
      glyphAt(glyphs.current[0] ?? 0, cx(g.snake[0]), cy(g.snake[0]));
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion, setStatus]);

  // Touch: swipe to turn, tap to start / resume.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const from = touchStart.current;
    touchStart.current = null;
    if (!from) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    const s = statusRef.current;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) {
      if ((e.target as HTMLElement).closest("a, button")) return;
      if (s === "start" || s === "dead") start();
      else if (s === "paused") setStatus("playing");
      return;
    }
    if (s !== "playing" || !game.current) return;
    turn(game.current, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? DIRS.right : DIRS.left) : dy > 0 ? DIRS.down : DIRS.up);
  };


  const hudStatus = {
    start: "Awaiting input",
    playing: "Running",
    paused: "Paused",
    dying: "Signal lost",
    dead: "Signal lost",
  }[status];
  const showCombo = combo > 1 && (status === "playing" || status === "paused");

  return (
    <div
      className="fixed inset-0 touch-none select-none overflow-hidden bg-black"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <PlaygroundRain cellHeight={rainCell} bursts={bursts} quiet={status === "playing"} reducedMotion={reducedMotion} />
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 h-full w-full" />

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>

      {status === "start" && (
        <Screen>
          <h2 className="font-display text-[13vw] font-extrabold leading-[0.9] tracking-[0.01em] text-[#e6ffee] [font-variation-settings:'opsz'_72] sm:text-[4.5rem] lg:text-[5.5rem]">
            SNAKE.EXE
          </h2>
          <p className="mt-5 font-mono text-[11px] uppercase tracking-[0.25em] text-[#3dff7a]/60 sm:text-[12px]">
            <span className="touch:hidden">Arrows / WASD to move · Space / P to pause</span>
            <span className="hidden touch:inline">Swipe to play</span>
          </p>
          <EscHint />
          <Prompt keyLabel="Press Enter to start" touchLabel="Tap to start" />
        </Screen>
      )}

      {status === "paused" && (
        <Screen>
          <h2 className="font-display text-[12vw] font-extrabold leading-none text-[#e6ffee] [font-variation-settings:'opsz'_72] sm:text-[4rem]">
            PAUSED
          </h2>
          <div className="mt-7 flex flex-wrap justify-center gap-4">
            <ScreenButton onClick={() => setStatus("playing")}>Resume</ScreenButton>
            <ScreenButton onClick={exit}>Exit to system</ScreenButton>
          </div>
          <p className="mt-5 hidden font-mono text-[11px] uppercase tracking-[0.25em] text-[#3dff7a]/60 touch:block">Swipe to play</p>
          <EscHint />
        </Screen>
      )}

      {status === "dead" && (
        <Screen>
          <h2 className="font-display text-[10vw] font-extrabold leading-none text-[#e6ffee] [font-variation-settings:'opsz'_72] sm:text-[3.75rem] lg:text-[4.5rem]">
            SIGNAL LOST
          </h2>
          {result.newRecord && (
            <p className={`mt-4 font-mono text-[12px] uppercase tracking-[0.3em] ${EXIT_TEXT} sm:text-[13px]`}>New record</p>
          )}
          <dl className="mt-6 flex flex-wrap justify-center gap-x-10 gap-y-4 font-mono text-[12px] uppercase tracking-[0.25em]">
            <Stat label="Score">{score}</Stat>
            <Stat label="Best">{best}</Stat>
            <Stat label="Length">{result.length}</Stat>
          </dl>
          <Prompt keyLabel="Press Enter to reconnect" touchLabel="Tap to reconnect" />
        </Screen>
      )}

      <Hud
        onReplay={() => {
          clearIntroChoice();
          router.push("/");
        }}
        navLinks={[{ label: "Exit to system", href: "/", exit: true, keyHint: "Esc" }]}
        status={hudStatus}
        pulse={status === "start"}
        bottomLeft={[
          "Score",
          <HudValue key="score">
            {score}
            {showCombo && <span className="ml-2 font-mono text-[11px] tracking-[0.15em] opacity-80">x{combo}</span>}
          </HudValue>,
        ]}
        bottomRight={["Best", <HudValue key="best">{best}</HudValue>]}
      />
    </div>
  );
}

/** Start, pause and game-over screens: a solid black panel in the middle of the screen. */
function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center px-5">
      <div className="max-w-full border border-[#3dff7a]/30 bg-black px-6 py-8 text-center sm:px-12 sm:py-10">{children}</div>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[#3dff7a]/55">{label}</dt>
      <dd className="mt-1 text-[16px] text-[#c9f7d6]">{children}</dd>
    </div>
  );
}


/** Keyboards only: touch screens have no Esc key. */
function EscHint() {
  return (
    <p className={`mt-4 font-mono text-[11px] uppercase tracking-[0.25em] sm:text-[12px] ${EXIT_TEXT} touch:hidden`}>
      Esc to exit
    </p>
  );
}

function HudValue({ children }: { children: ReactNode }) {
  return <span className="text-[16px] tabular-nums tracking-[0.12em]">{children}</span>;
}

function Prompt({ keyLabel, touchLabel }: { keyLabel: string; touchLabel: string }) {
  return (
    <p className="mt-8 font-mono text-[12px] uppercase tracking-[0.3em] text-[#d8ffe4] motion-safe:animate-[blink_1.1s_steps(1,end)_infinite] sm:text-[13px]">
      <span className="touch:hidden">{keyLabel}</span>
      <span className="hidden touch:inline">{touchLabel}</span>
    </p>
  );
}

const SCREEN_BUTTON =
  "cursor-pointer border border-[#3dff7a]/45 px-5 py-2.5 font-mono text-[12px] uppercase tracking-[0.25em] text-[#c9f7d6] transition-colors hover:border-[#3dff7a] hover:text-[#d8ffe4] focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-dashed focus-visible:outline-white/30";

function ScreenButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" data-screen-button onClick={onClick} className={SCREEN_BUTTON}>
      {children}
    </button>
  );
}
