"use client";

import { useRef, type RefObject } from "react";
import { Canvas } from "@react-three/fiber";
import HeroRain from "@/components/operator/hero/HeroRain";
import { TIER, useTier } from "@/components/operator/shared/device";
import { usePageVisible } from "@/components/operator/shared/hooks";
import { createSceneAnim } from "@/components/operator/types";

/** The hero rain, gone quiet while a game runs. Bursts fire a short drop down a column. */
export default function PlaygroundRain({
  cellHeight,
  bursts,
  quiet,
  reducedMotion,
}: {
  cellHeight: number;
  bursts: RefObject<number[]>;
  quiet: boolean;
  reducedMotion: boolean;
}) {
  const visible = usePageVisible();
  const quality = TIER[useTier()]; // laptops and desktops: always full quality
  const anim = useRef(createSceneAnim("hero")); // full rain, no warp/calm/flood

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0">
      <Canvas
        frameloop={!visible ? "never" : reducedMotion ? "demand" : "always"}
        dpr={[1, quality.dpr]}
        gl={{ antialias: false, powerPreference: "high-performance" }}
      >
        <HeroRain anim={anim} reducedMotion={reducedMotion} cellHeight={cellHeight} bursts={bursts} quiet={quiet} />
      </Canvas>
    </div>
  );
}
