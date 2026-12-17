import type { RefObject } from "react";
import type { Progress } from "../ObjectRig";

export type ProgramObjectProps = {
  load: RefObject<Progress>; // 0..1, tweened on arrival
  arrive: RefObject<Progress>; // 0..1, how centred this program is in the scroll
  lite: boolean; // low-end device: fewer pieces
  reducedMotion: boolean;
};

// Shared materials: black/graphite so objects pop on white.
export const GRAPHITE = { color: "#1b1c1f", roughness: 0.32, metalness: 0.55 } as const;
export const MATTE = { color: "#111214", roughness: 0.75, metalness: 0.1 } as const;
export const SOFT_GREY = { color: "#3a3d44", roughness: 0.55, metalness: 0.2 } as const;
