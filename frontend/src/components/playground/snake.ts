/** Snake rules: a grid, a snake, pills, combos and levels. No rendering here. */

// --- Tuning -------------------------------------------------------------------------------
export const START_TICK_MS = 140; // time per move at level 1 (calm)
export const SPEED_STEP_MS = 10; // each level makes a move this much faster
export const PILLS_PER_LEVEL = 10; // red pills per level
export const MIN_TICK_MS = 60; // fastest it gets
export const GROWTH = 1; // segments added per red pill
export const START_LENGTH = 4;

export const BONUS_EVERY = 7; // a bonus pill appears after every this many red pills
export const BONUS_TIME = 6; // seconds it stays
export const BONUS_POINTS = 5;
export const BONUS_GROWTH = 3;

export const COMBO_WINDOW = 3; // seconds after a pill in which the next one builds the combo
export const COMBO_MAX = 5;
// ------------------------------------------------------------------------------------------

export type Point = { x: number; y: number };
export type Dir = Point;

export const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
} satisfies Record<string, Dir>;

export type Bonus = { at: Point; left: number }; // seconds left

export type Game = {
  cols: number;
  rows: number;
  snake: Point[]; // head first
  dir: Dir;
  queue: Dir[]; // turns pressed but not yet applied (lets quick double presses work)
  pill: Point;
  bonus: Bonus | null;
  pending: number; // segments still to grow
  score: number;
  pills: number; // red pills eaten
  combo: number; // current multiplier, 1 = none
  comboLeft: number; // seconds until the combo resets
  blocked: (p: Point) => boolean; // cells pills must not spawn in (under the HUD)
};

const wrap = (v: number, n: number) => ((v % n) + n) % n;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

function freeCell(game: Pick<Game, "cols" | "rows" | "snake" | "blocked">, avoid: (Point | undefined)[] = []): Point {
  for (let tries = 0; tries < 500; tries++) {
    const p = { x: Math.floor(Math.random() * game.cols), y: Math.floor(Math.random() * game.rows) };
    if (!game.blocked(p) && !game.snake.some((s) => same(s, p)) && !avoid.some((a) => a && same(a, p))) return p;
  }
  return { x: 0, y: 0 };
}

export function newGame(cols: number, rows: number, blocked: (p: Point) => boolean = () => false): Game {
  const head = { x: Math.floor(cols / 3), y: Math.floor(rows / 2) };
  const snake = Array.from({ length: START_LENGTH }, (_, i) => ({ x: wrap(head.x - i, cols), y: head.y }));
  const pill = freeCell({ cols, rows, snake, blocked });
  return {
    cols,
    rows,
    snake,
    dir: DIRS.right,
    queue: [],
    pill,
    bonus: null,
    pending: 0,
    score: 0,
    pills: 0,
    combo: 1,
    comboLeft: 0,
    blocked,
  };
}

/** The grid (or what's blocked) changed: keep everything on it, and the pills somewhere free. */
export function resize(game: Game, cols: number, rows: number) {
  game.cols = cols;
  game.rows = rows;
  game.snake = game.snake.map((p) => ({ x: wrap(p.x, cols), y: wrap(p.y, rows) }));
  game.pill = { x: wrap(game.pill.x, cols), y: wrap(game.pill.y, rows) };
  if (game.blocked(game.pill)) game.pill = freeCell(game, [game.bonus?.at]);
  const bonus = game.bonus;
  if (bonus) {
    bonus.at = { x: wrap(bonus.at.x, cols), y: wrap(bonus.at.y, rows) };
    if (game.blocked(bonus.at)) bonus.at = freeCell(game, [game.pill]);
  }
}

/**
 * Queue a turn. A turn straight back into the snake is ignored, checked against the last
 * queued direction, so a quick double press (up, left) can't reverse into the neck.
 */
export function turn(game: Game, dir: Dir) {
  const last = game.queue.at(-1) ?? game.dir;
  if ((dir.x === -last.x && dir.y === -last.y) || same(dir, last)) return;
  if (game.queue.length < 2) game.queue.push(dir);
}

/** The direction the next step will take. */
export const nextDir = (game: Game) => game.queue[0] ?? game.dir;

/** Level (1 = start) for a number of red pills, and time per move at a level. */
export const levelFor = (pills: number) => 1 + Math.floor(pills / PILLS_PER_LEVEL);
export const tickMs = (level: number) => Math.max(MIN_TICK_MS, START_TICK_MS - (level - 1) * SPEED_STEP_MS);

/** The multiplier the HUD shows: 1 once the combo window has run out. */
export const comboShown = (game: Game) => (game.comboLeft > 0 ? game.combo : 1);

/** Time passes (only while playing). Returns where a bonus pill expired, if one did. */
export function advance(game: Game, seconds: number): { bonusMissed: Point | null } {
  game.comboLeft = Math.max(0, game.comboLeft - seconds);
  if (game.comboLeft === 0) game.combo = 1;
  const bonus = game.bonus;
  if (!bonus) return { bonusMissed: null };
  bonus.left -= seconds;
  if (bonus.left > 0) return { bonusMissed: null };
  game.bonus = null;
  return { bonusMissed: bonus.at };
}

export type StepResult = { ate: "pill" | "bonus" | null; died: boolean };

/** Advance one move. Walls wrap around; only the snake's own body kills. */
export function step(game: Game): StepResult {
  game.dir = game.queue.shift() ?? game.dir;
  const head = game.snake[0];
  const next = { x: wrap(head.x + game.dir.x, game.cols), y: wrap(head.y + game.dir.y, game.rows) };

  // The tail moves out of the way this step unless the snake is growing.
  const body = game.pending > 0 ? game.snake : game.snake.slice(0, -1);
  if (body.some((p) => same(p, next))) return { ate: null, died: true };

  game.snake.unshift(next);
  let ate: StepResult["ate"] = null;
  if (same(next, game.pill)) ate = "pill";
  else if (game.bonus && same(next, game.bonus.at)) ate = "bonus";

  if (ate) {
    // Pills in quick succession build the multiplier.
    game.combo = game.comboLeft > 0 ? Math.min(COMBO_MAX, game.combo + 1) : 1;
    game.comboLeft = COMBO_WINDOW;
  }
  if (ate === "pill") {
    game.pills++; // every PILLS_PER_LEVEL of these, the snake silently speeds up
    game.score += game.combo;
    game.pending += GROWTH;
    game.pill = freeCell(game, [game.bonus?.at]);
    if (game.pills % BONUS_EVERY === 0 && !game.bonus) {
      game.bonus = { at: freeCell(game, [game.pill]), left: BONUS_TIME };
    }
  } else if (ate === "bonus") {
    game.score += BONUS_POINTS * game.combo;
    game.pending += BONUS_GROWTH;
    game.bonus = null;
  }
  if (game.pending > 0) game.pending--;
  else game.snake.pop();
  return { ate, died: false };
}
