"use client";

import { useEffect, useMemo, type RefObject } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import Pills from "./choice/Pills";
import { pillLayout } from "./choice/layout";
import CameraRig from "./dive/CameraRig";
import DiveColumns from "./dive/DiveColumns";
import Shatter from "./dive/Shatter";
import HeroRain from "./hero/HeroRain";
import { TIER, useTier } from "./shared/device";
import { usePageVisible } from "./shared/hooks";
import { CAMERA_FOV, CAMERA_Z, type Pill, type SceneAnim, type Stage, type Zone } from "./types";

type SceneProps = {
  stage: Stage;
  hovered: Pill | null;
  anim: RefObject<SceneAnim>;
  reducedMotion: boolean;
  eventSource: RefObject<HTMLElement | null>;
  paused: boolean; // covered by the Construct
  zone: Zone; // with reduced motion the canvas renders on demand, so zone changes ask for a frame
};

/** The one WebGL canvas behind every stage. */
export default function Scene({ eventSource, paused, ...props }: SceneProps) {
  const visible = usePageVisible();
  const quality = TIER[useTier()]; // laptops and desktops: always full quality
  const { stage, reducedMotion } = props;
  // Nothing moves during boot or with reduced motion: render only when something changes.
  const frameloop = !visible || paused ? "never" : reducedMotion || stage === "boot" ? "demand" : "always";

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0">
      <Canvas
        frameloop={frameloop}
        dpr={[1, quality.dpr]}
        camera={{ position: [0, 0, CAMERA_Z], fov: CAMERA_FOV, near: 0.1, far: 100 }}
        gl={{ antialias: quality.antialias, powerPreference: "high-performance" }}
        eventSource={eventSource as RefObject<HTMLElement>}
        eventPrefix="client"
      >
        <SceneContent {...props} />
      </Canvas>
    </div>
  );
}

function SceneContent({ stage, hovered, anim, reducedMotion, zone }: Omit<SceneProps, "eventSource" | "paused">) {
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [zone, invalidate]);
  const layout = useMemo(() => pillLayout(size.width, size.height), [size.width, size.height]);
  const mobile = size.width < 640;

  // Later stages mount a stage early (invisible) so their shaders compile before they're needed.
  const showPills = stage !== "hero";
  const showDive = stage === "choice" || stage === "dive";
  const showHero = stage !== "boot";

  return (
    <>
      {showPills && <Pills anim={anim} hovered={hovered} layout={layout} reducedMotion={reducedMotion} />}
      {showDive && (
        <>
          <CameraRig anim={anim} />
          <Shatter anim={anim} origin={layout.red} scale={layout.scale} count={mobile ? 260 : 420} />
          <DiveColumns anim={anim} count={mobile ? 380 : 760} />
        </>
      )}
      {showHero && <HeroRain anim={anim} reducedMotion={reducedMotion} />}
    </>
  );
}
