/**
 * How scroll maps onto the programs. The pinned Construct is split into one segment per
 * project; within a segment (local progress 0..1):
 *   0 – IN_END        object assembles, title decodes in
 *   IN_END – HOLD_END hold: the project stays, rotates with scroll, log lines reveal
 *   HOLD_END – 1      transition out to the next project
 */

// --- Scroll weight ------------------------------------------------------------------------
export const SEGMENT_VH = 2.5; // viewport heights of scroll per project
export const IN_END = 0.12;
export const HOLD_END = 0.85;
export const HOLD_CENTRE = (IN_END + HOLD_END) / 2; // snap target within each segment
// Log lines reveal over this share of the hold, so all are up by the hold centre (= snap target).
export const LOG_SPAN = 0.5;
export const SPIN_PER_SEGMENT = 1.1; // radians the object turns across one segment of scroll
export const FLASH_WIDTH = 0.035; // segments either side of a project change the white flash spans
export const FLASH_PEAK = 0.92; // flash opacity at the change itself
export const ENTRY_REVEAL = 0.05; // segments of scroll for the Construct to fade in from the white
// ------------------------------------------------------------------------------------------

export type ProgramPhase = {
  index: number; // current project
  local: number; // 0..1 within its segment
  load: number; // 0..1 assembled
  alpha: number; // 0..1 text / log / leader visibility (fades in the out-phase)
  logCount: number; // log lines revealed
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Segment position (0..count) for a pin progress (0..1). */
export const positionAt = (progress: number, count: number) => progress * count;

export function phaseAt(progress: number, logLengths: number[]): ProgramPhase {
  const count = logLengths.length;
  const position = positionAt(progress, count);
  const index = Math.min(count - 1, Math.max(0, Math.floor(position)));
  const local = clamp01(position - index);
  const isFirst = index === 0;
  const isLast = index === count - 1;

  // The first project is already assembled when the transition hands over to it.
  const loadIn = isFirst ? 1 : smoothstep(0, IN_END, local);
  // The last one doesn't transition out here: leaving it powers down (CRT) to the operator file.
  const loadOut = isLast ? 1 : 1 - smoothstep(HOLD_END, 1, local);
  const load = Math.min(loadIn, loadOut);
  const alpha = isLast ? 1 : 1 - smoothstep(HOLD_END, HOLD_END + (1 - HOLD_END) * 0.6, local);

  // Line k appears at IN_END + k/len of the first LOG_SPAN of the hold.
  const lines = logLengths[index];
  const holdT = (local - IN_END) / ((HOLD_END - IN_END) * LOG_SPAN);
  const logCount = local < IN_END ? 0 : Math.min(lines, Math.floor(holdT * lines) + 1);

  return { index, local, load, alpha, logCount };
}

/** White flash between projects, as a function of position: peaks at each change, zero elsewhere. */
export function flashAt(position: number, count: number) {
  const nearest = Math.min(count - 1, Math.max(1, Math.round(position)));
  return FLASH_PEAK * (1 - smoothstep(0, FLASH_WIDTH, Math.abs(position - nearest)));
}

/** The white the warp ends on, clearing over the first few percent of the first segment. */
export const entryWhiteAt = (position: number) => 1 - smoothstep(0, ENTRY_REVEAL, position);

/**
 * Where to settle after scrolling stops (segment position), or null to leave it alone.
 * Targets are only hold-zone centres. Resting inside a hold zone settles to its centre; resting
 * in a transition settles in the direction of travel (just past a hold zone going down → the
 * next project). Before the first / after the last hold zone, scrolling on out is left alone.
 */
export function snapTarget(position: number, direction: number, count: number): number | null {
  const index = Math.min(count - 1, Math.max(0, Math.floor(position)));
  const local = position - index;
  let target: number;
  if (local >= IN_END && local <= HOLD_END) target = index;
  else if (local > HOLD_END) target = direction > 0 ? index + 1 : index;
  else target = direction < 0 ? index - 1 : index;
  if (target < 0 || target > count - 1) return null;
  return target + HOLD_CENTRE;
}

const EDGE = 0.002; // land just inside a hold zone, never on its boundary

/**
 * Phones and tablets: where to settle after a swipe (segment position), or null to stay.
 * Inside a hold zone a swipe always stays where it ended, so every swipe moves the project on
 * (rotation, log lines). In the gap between two hold zones it moves on to the next hold zone in
 * its direction once it is `forward` (0..1) of the way across the gap, and otherwise settles
 * back to the edge of the one it came from. It lands on the near edge of the hold zone, not its
 * centre, so the next swipe still has the whole project to move through. Never more than one.
 */
export function snapTargetTouch(position: number, direction: number, count: number, forward: number): number | null {
  const index = Math.min(count - 1, Math.max(0, Math.floor(position)));
  const local = position - index;
  if (local >= IN_END && local <= HOLD_END) return null;
  const before = local > HOLD_END ? index : index - 1; // the hold zone above the gap...
  const after = before + 1; // ...and the one below it
  const gapStart = before + HOLD_END;
  const across = (position - gapStart) / (1 - HOLD_END + IN_END); // 0..1 down through the gap
  const moved = direction > 0 ? across : 1 - across;
  const toAfter = direction > 0 ? moved >= forward : moved < forward;
  if (toAfter) return after > count - 1 ? null : after + IN_END + EDGE;
  return before < 0 ? null : before + HOLD_END - EDGE;
}
