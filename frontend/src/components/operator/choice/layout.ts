import { CAMERA_FOV, CAMERA_Z } from "../types";

/** Below this width/height ratio the pills stack. Keep in sync with `narrow` in globals.css. */
export const NARROW_ASPECT = 0.8;

export const PILL_RADIUS = 0.32;
export const PILL_LENGTH = 0.7; // straight part between the caps
export const PILL_TILT = 0.85; // radians

/** Pill centres sit this far from the screen centre, as a fraction of the screen (36% / 64%). */
const PILL_OFFSET = 0.14;

export type Vec3 = [number, number, number];

export type PillLayout = {
  red: Vec3;
  blue: Vec3;
  scale: number;
  world: { width: number; height: number }; // visible size at z = 0
};

/**
 * Where the pills sit in world space at z = 0, seen from the resting camera.
 * Mirrors the DOM buttons in ChoiceButtons, so hover areas line up with the 3D pills.
 */
export function pillLayout(width: number, height: number): PillLayout {
  const aspect = width / height;
  const worldH = 2 * CAMERA_Z * Math.tan((CAMERA_FOV * Math.PI) / 360);
  const worldW = worldH * aspect;
  const narrow = aspect < NARROW_ASPECT;

  // Matches the button boxes: 30vmin wide screens, 42vw stacked.
  const length = narrow ? worldW * 0.42 : Math.min(worldW, worldH) * 0.3;
  const scale = length / (PILL_LENGTH + 2 * PILL_RADIUS);

  return narrow
    ? { red: [0, worldH * PILL_OFFSET, 0], blue: [0, -worldH * PILL_OFFSET, 0], scale, world: { width: worldW, height: worldH } }
    : { red: [-worldW * PILL_OFFSET, 0, 0], blue: [worldW * PILL_OFFSET, 0, 0], scale, world: { width: worldW, height: worldH } };
}
