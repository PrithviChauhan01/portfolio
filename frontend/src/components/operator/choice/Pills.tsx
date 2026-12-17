"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { Pill, SceneAnim } from "../types";
import { PILL_LENGTH, PILL_RADIUS, PILL_TILT, type PillLayout, type Vec3 } from "./layout";

const HOVER_SCALE = 1.12;
const LEAN = 0.1; // radians of lean per world unit between pill and pointer

type PillsProps = {
  anim: RefObject<SceneAnim>;
  hovered: Pill | null;
  layout: PillLayout;
  reducedMotion: boolean;
};

export default function Pills({ anim, hovered, layout, reducedMotion }: PillsProps) {
  return (
    <>
      {/* Soft studio light built from light panels: no HDR download. */}
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={3} position={[0, 5, 2]} scale={[10, 3, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.4} position={[-6, 1, 3]} scale={[4, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.4} position={[6, -1, 3]} scale={[4, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={0.6} position={[0, -2, 6]} scale={4} target={[0, 0, 0]} />
      </Environment>

      <PillMesh
        pill="red"
        color="#c8141c"
        tilt={PILL_TILT}
        floatSpeed={1.3}
        position={layout.red}
        {...{ anim, hovered, layout, reducedMotion }}
      />
      <PillMesh
        pill="blue"
        color="#1747c9"
        tilt={-PILL_TILT}
        floatSpeed={1.7}
        position={layout.blue}
        {...{ anim, hovered, layout, reducedMotion }}
      />
    </>
  );
}

type PillMeshProps = PillsProps & {
  pill: Pill;
  color: string;
  tilt: number;
  floatSpeed: number;
  position: Vec3;
};

function PillMesh({ pill, color, tilt, floatSpeed, position, anim, hovered, layout, reducedMotion }: PillMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const eased = useRef(1e-4); // smoothed appear + hover scale
  const isHovered = hovered === pill;
  const invalidate = useThree((s) => s.invalidate);

  // With reduced motion the canvas only renders on demand, so ask for a frame on hover.
  useEffect(() => invalidate(), [isHovered, invalidate]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const a = anim.current;

    // The red pill is replaced by its shatter the moment it bursts.
    group.visible = !(pill === "red" && a.burst > 0);
    const target = layout.scale * a.pillsIn * (isHovered ? HOVER_SCALE : 1);
    const k = reducedMotion ? 1 : 1 - Math.exp(-delta * 10);
    eased.current = THREE.MathUtils.lerp(eased.current, target, k);
    // The blue pill's exit is already eased by the timeline, so it applies directly.
    const gone = pill === "blue" ? a.blueOut : 0;
    group.scale.setScalar(Math.max(eased.current * (1 - gone), 1e-4));

    // Lean toward the pointer.
    if (reducedMotion) return;
    const px = (state.pointer.x * layout.world.width) / 2;
    const py = (state.pointer.y * layout.world.height) / 2;
    const dx = THREE.MathUtils.clamp(px - position[0], -3, 3);
    const dy = THREE.MathUtils.clamp(py - position[1], -3, 3);
    group.rotation.y = THREE.MathUtils.lerp(group.rotation.y, dx * LEAN, k * 0.5);
    group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, -dy * LEAN, k * 0.5);
  });

  return (
    <group position={position}>
      <Float enabled={!reducedMotion} speed={floatSpeed} rotationIntensity={0.5} floatIntensity={0.6} floatingRange={[-0.08, 0.08]}>
        <group ref={groupRef} scale={1e-4}>
          <mesh rotation={[0, 0, tilt]}>
            <capsuleGeometry args={[PILL_RADIUS, PILL_LENGTH, 24, 48]} />
            <meshPhysicalMaterial color={color} roughness={0.22} clearcoat={1} clearcoatRoughness={0.04} />
          </mesh>
        </group>
      </Float>
    </group>
  );
}
