/**
 * How the hero head moves: like a person looking around. The eyes jump to what holds their
 * attention; the head follows a moment later on springs that overshoot a little and settle.
 * Never perfectly still. No rendering here.
 */

// --- Tuning: limits (degrees; soft: resistance grows towards the limit, no hard stop) ------
export const MAX_YAW = 38;
export const MAX_PITCH = 14;
export const MAX_ROLL = 5;
const LOOK_RANGE = { yaw: 46, pitch: 22 }; // degrees asked for at the screen edges, before the soft limit
const ROLL_INTO_TURN = 4; // degrees of roll at full yaw, the top tilting towards the look
const CHIN_TUCK = { forward: 0.05, down: 0.02 }; // head units at full downward pitch
const CHIN_LIFT = { back: 0.015, up: 0.01 }; // head units at full upward pitch

// --- Tuning: eyes lead, head follows -----------------------------------------------------
const EYE_STIFFNESS = 70; // 1/s, critically damped: a saccade lands in ≈ 70ms
const EYE_RANGE = 28; // degrees the eyes can turn in the head
const HEAD_DELAY = 0.15; // seconds between the eyes moving and the head starting to follow
const DEAD_ZONE = 6; // degrees: smaller gaze shifts move only the eyes
const SETTLED = 0.8; // degrees (and degrees/s × 0.1): the head counts as settled below this
const SPRING = { yaw: 7.5, pitch: 6, roll: 4.5 }; // natural frequency (1/s) per axis: yaw fastest
const DAMPING = 0.7; // damping ratio: < 1 overshoots a little, then settles
const AWAY_BOOST = 1.15; // turning away from centre is this much quicker than settling back
const FAST_LAG = { speed: 220, amount: 0.5 }; // gaze faster than speed (°/s) slows the head by up to amount

// --- Tuning: alive -----------------------------------------------------------------------
const NOISE = { amp: [1.0, 1.2, 0.8], hz: [0.13, 0.19, 0.11] }; // pitch, yaw, roll: degrees, Hz (+ an octave at 2.3×, 35%)
const BREATH = { period: 4.6, pitch: 0.7, lift: 0.006 }; // seconds, degrees, head units
const MICRO_SACCADE = { every: [1, 3], size: 0.8 }; // seconds, degrees
const BLINK = { every: [3, 6], time: 0.12, double: 0.2, gap: 0.2 }; // seconds; share of double blinks
const IDLE_AFTER = 4; // seconds without the mouse before the gaze wanders on its own
const WANDER_EVERY: [number, number] = [2, 5]; // seconds between new points of interest
export const WANDER = { name: 0.3, hud: 0.3 }; // odds of looking at the name, a HUD corner (else a random spot)
const TAP_HOLD = 3; // seconds a tap holds the head's attention (touch)
// ------------------------------------------------------------------------------------------

const rad = Math.PI / 180;
const rand = (range: [number, number] | number[]) => range[0] + Math.random() * (range[1] - range[0]);
const softLimit = (x: number, limit: number) => limit * Math.tanh(x / limit);

/** 1D gradient (Perlin) noise, about -1..1. */
function noise1(x: number, seed: number) {
  const grad = (i: number) => {
    const h = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return (h - Math.floor(h)) * 2 - 1;
  };
  const i = Math.floor(x);
  const f = x - i;
  const a = grad(i) * f;
  const b = grad(i + 1) * (f - 1);
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return 2 * (a + (b - a) * u);
}

type Spring = { x: number; v: number };

/** Damped spring towards target, rate = natural frequency, in small steps for stability. */
function spring(s: Spring, target: number, rate: number, damping: number, dt: number) {
  const steps = Math.ceil(dt / (1 / 240));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += (rate * rate * (target - s.x) - 2 * damping * rate * s.v) * h;
    s.x += s.v * h;
  }
}

export type Point = { x: number; y: number };

/** What the head looks at this frame, in screen px, and where the head is on screen. */
export type LookInput = {
  t: number; // seconds
  dt: number;
  centre: Point; // the head, px
  viewport: { w: number; h: number };
  cursor: (Point & { at: number }) | null; // last mouse position, time it moved (seconds)
  tap: (Point & { at: number }) | null; // last tap (touch)
  wander: () => Point; // a new point of interest (the name, a HUD corner, a random spot)
};

export type Pose = {
  rot: [number, number, number]; // pitch, yaw, roll, radians
  shift: [number, number, number]; // head units
  gaze: [number, number]; // eyes in the head: yaw, pitch, radians
  open: number; // eyelids: 1 open, 0 closed
};

export class HeadMotion {
  private eyes = { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 } };
  private head = { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, roll: { x: 0, v: 0 } };
  private goal = { yaw: 0, pitch: 0 }; // where the head is heading (degrees)
  private engaged = false;
  private history: { t: number; yaw: number; pitch: number }[] = [];
  private gazeSpeed = 0;
  private wanderAt = 0;
  private wanderTo: Point | null = null;
  private microAt = 0;
  private micro = { yaw: 0, pitch: 0 };
  private blinkAt = rand(BLINK.every);
  private blinks: number[] = []; // start times of blinks under way

  update(input: LookInput): Pose {
    const { t, dt, centre, viewport } = input;

    // Attention: the cursor while it moves, a tap for a while, else wandering.
    let target: Point;
    const cursorLive = input.cursor && t - input.cursor.at < IDLE_AFTER;
    const tapLive = input.tap && t - input.tap.at < TAP_HOLD;
    if (cursorLive) {
      target = input.cursor!;
      this.wanderTo = null;
    } else if (tapLive) {
      target = input.tap!;
      this.wanderTo = null;
    } else {
      if (!this.wanderTo || t >= this.wanderAt) {
        this.wanderTo = input.wander();
        this.wanderAt = t + rand(WANDER_EVERY);
      }
      target = this.wanderTo;
    }

    // Micro-saccades: the eyes shift slightly every 1-3s.
    if (t >= this.microAt) {
      this.microAt = t + rand(MICRO_SACCADE.every);
      this.micro = { yaw: rand([-1, 1]) * MICRO_SACCADE.size, pitch: rand([-1, 1]) * MICRO_SACCADE.size * 0.6 };
    }

    // The gaze, in degrees: the eyes jump there, fast and critically damped.
    const gazeYaw = LOOK_RANGE.yaw * Math.max(-1.3, Math.min(1.3, (target.x - centre.x) / (viewport.w / 2)));
    const gazePitch = LOOK_RANGE.pitch * Math.max(-1.3, Math.min(1.3, (target.y - centre.y) / (viewport.h / 2)));
    spring(this.eyes.yaw, gazeYaw + this.micro.yaw, EYE_STIFFNESS, 1, dt);
    spring(this.eyes.pitch, gazePitch + this.micro.pitch, EYE_STIFFNESS, 1, dt);

    // The head reads the gaze HEAD_DELAY late.
    this.history.push({ t, yaw: gazeYaw, pitch: gazePitch });
    while (this.history.length > 2 && this.history[1].t <= t - HEAD_DELAY) this.history.shift();
    const late = this.history[0];
    const prev = this.goal;
    const off = Math.hypot(late.yaw - prev.yaw, late.pitch - prev.pitch);

    // Small shifts stay with the eyes; past the dead zone the head follows until it settles.
    if (off > DEAD_ZONE) this.engaged = true;
    if (this.engaged) {
      const speed = dt > 0 ? off / dt : 0;
      this.gazeSpeed += (Math.min(speed, 2000) - this.gazeSpeed) * (1 - Math.exp(-dt / 0.1));
      this.goal = { yaw: late.yaw, pitch: late.pitch };
    } else {
      this.gazeSpeed *= Math.exp(-dt / 0.1);
    }
    const h = this.head;
    const still =
      Math.abs(h.yaw.x - this.goal.yaw) < SETTLED &&
      Math.abs(h.pitch.x - this.goal.pitch) < SETTLED &&
      Math.abs(h.yaw.v) + Math.abs(h.pitch.v) < SETTLED * 10;
    if (still && off < SETTLED) this.engaged = false;

    // Springs per axis, each its own pace; turning away is quicker than settling back; a fast
    // gaze leaves the head lagging, then it catches up with a soft overshoot.
    const slow = 1 / (1 + (this.gazeSpeed / FAST_LAG.speed) * FAST_LAG.amount);
    const pace = (s: Spring, to: number, rate: number) =>
      spring(s, to, rate * slow * (Math.abs(to) > Math.abs(s.x) ? AWAY_BOOST : 1), DAMPING, dt);
    pace(h.yaw, this.goal.yaw, SPRING.yaw);
    pace(h.pitch, this.goal.pitch, SPRING.pitch);
    pace(h.roll, (-ROLL_INTO_TURN * h.yaw.x) / MAX_YAW, SPRING.roll);

    // Never perfectly still: smooth noise on all three axes, and breathing.
    const wobble = (axis: number) =>
      NOISE.amp[axis] * (noise1(t * NOISE.hz[axis], axis) + 0.35 * noise1(t * NOISE.hz[axis] * 2.3, axis + 7)) / 1.35;
    const breath = Math.sin((t / BREATH.period) * Math.PI * 2);
    const pitch = softLimit(h.pitch.x + wobble(0) + breath * BREATH.pitch, MAX_PITCH);
    const yaw = softLimit(h.yaw.x + wobble(1), MAX_YAW);
    const roll = softLimit(h.roll.x + wobble(2), MAX_ROLL);

    // Looking down tucks the chin with a small forward shift; looking up lifts it.
    const down = Math.max(0, pitch) / MAX_PITCH;
    const up = Math.max(0, -pitch) / MAX_PITCH;
    const shift: [number, number, number] = [
      0,
      -CHIN_TUCK.down * down + CHIN_LIFT.up * up + breath * BREATH.lift,
      CHIN_TUCK.forward * down - CHIN_LIFT.back * up,
    ];

    // Blinks every 3-6s, sometimes twice.
    if (t >= this.blinkAt) {
      this.blinks.push(t);
      if (Math.random() < BLINK.double) this.blinks.push(t + BLINK.time + BLINK.gap);
      this.blinkAt = t + rand(BLINK.every);
    }
    this.blinks = this.blinks.filter((b) => t - b < BLINK.time);
    let open = 1;
    for (const b of this.blinks) {
      if (t < b) continue;
      open = Math.min(open, Math.abs((t - b) / BLINK.time - 0.5) * 2);
    }

    const eyeYaw = softLimit(this.eyes.yaw.x - yaw, EYE_RANGE);
    const eyePitch = softLimit(this.eyes.pitch.x - pitch, EYE_RANGE * 0.7);
    return {
      rot: [pitch * rad, yaw * rad, roll * rad],
      shift,
      gaze: [eyeYaw * rad, eyePitch * rad],
      open,
    };
  }
}
