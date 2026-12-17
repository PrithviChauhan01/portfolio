export type Stage = "boot" | "choice" | "dive" | "hero";
export type Pill = "red" | "blue";
/** Where the visitor is on the scrolling page after the intro. */
export type Zone = "hero" | "programs" | "file" | "skills" | "contact";

/** Values GSAP tweens and the 3D scene reads every frame. */
export type SceneAnim = {
  pillsIn: number; // 0..1, pills appear
  burst: number; // seconds since the red pill shattered (0 = not yet)
  blueOut: number; // 0..1, blue pill fades away
  camZ: number; // camera z during the dive
  diveOpacity: number; // 0..1, 3D rain columns
  heroMix: number; // 0..1, hero rain over everything
  warp: number; // 0..1, scroll progress of the hero → Construct transition
  calm: number; // 0..1, operator file / skills: only faint, slow rain at the screen edges
  flood: number; // 0..1, scrolling into contact: the full rain floods back over calm mode
  surge: number; // 0..1, hovering the email: the pointer lens speeds rain up instead of slowing it
};

export const CAMERA_Z = 6;
export const CAMERA_FOV = 40;

export function createSceneAnim(stage: Stage): SceneAnim {
  return {
    pillsIn: stage === "choice" ? 1 : 0,
    burst: 0,
    blueOut: 0,
    camZ: CAMERA_Z,
    diveOpacity: 0,
    heroMix: stage === "hero" ? 1 : 0,
    warp: 0,
    calm: 0,
    flood: 0,
    surge: 0,
  };
}
