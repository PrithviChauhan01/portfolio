"use client";

import { useRef, type ReactNode, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { projects } from "@/data/projects";
import type { Progress } from "./ObjectRig";
import { PROGRAM_OBJECTS } from "./objects";
import { SPIN_PER_SEGMENT } from "./scrollModel";

// --- Feel ---------------------------------------------------------------------------------
const FOG_DENSITY = 0.045; // exponential fog; 0 = none
const CAMERA_FOV = 35;
const SHADOW_OPACITY = 0.38;
const WIDE = 1024; // px: three columns (details | object | log) from here up
const LEADER_TARGET: [number, number, number] = [0.95, 0.45, 0.4]; // point on the object the leader points at
// ------------------------------------------------------------------------------------------

type ConstructProps = {
  index: number;
  load: RefObject<Progress>; // 0..1, scroll-driven assembly
  spin: RefObject<Progress>; // segment progress, turned into rotation
  // The leader line's SVG parts, where it starts (the first log line), and its visibility 0..1.
  leaderLineRef: RefObject<SVGLineElement | null>;
  leaderDotRef: RefObject<SVGCircleElement | null>;
  leaderFromRef: RefObject<HTMLElement | null>;
  leaderShowRef: RefObject<Progress>;
  active: boolean; // shown on screen; rendering stops otherwise
  lite: boolean;
  dpr: number; // max device pixel ratio
  antialias: boolean;
  reducedMotion: boolean;
  eventSource: RefObject<HTMLElement | null>;
};

/** The Construct: endless white, a soft floor shadow, and one program object at a time. */
export default function ConstructScene({ active, lite, dpr, antialias, reducedMotion, eventSource, ...slot }: ConstructProps) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={[1, dpr]}
      camera={{ position: [0, 0.35, 7], fov: CAMERA_FOV, near: 0.1, far: 60 }}
      gl={{ antialias, powerPreference: "high-performance" }}
      eventSource={eventSource as RefObject<HTMLElement>}
      eventPrefix="client"
      // Layout size, not the on-screen box: the CRT transition squeezes the picture with a transform.
      resize={{ offsetSize: true }}
    >
      <color attach="background" args={["#ffffff"]} />
      {!lite && FOG_DENSITY > 0 && <fogExp2 attach="fog" args={["#ffffff", FOG_DENSITY]} />}

      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 5, 4]} intensity={1.4} />
      <Environment resolution={lite ? 64 : 256}>
        <Lightformer form="rect" intensity={2.5} position={[0, 5, 2]} scale={[10, 3, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.2} position={[-6, 1, 3]} scale={[4, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.2} position={[6, -1, 3]} scale={[4, 6, 1]} target={[0, 0, 0]} />
      </Environment>

      <Placement>
        <ProgramSlot key={slot.index} {...slot} lite={lite} reducedMotion={reducedMotion} />
      </Placement>

      <ContactShadows
        position={[0, -2, 0]}
        opacity={SHADOW_OPACITY}
        scale={9}
        blur={2.6}
        far={4}
        resolution={lite ? 256 : 512}
        frames={lite ? 1 : Infinity}
        color="#000000"
      />
    </Canvas>
  );
}

type SlotProps = Omit<ConstructProps, "active" | "eventSource" | "dpr" | "antialias">;

/** One program object, turned by scroll, with the anchor the leader line points at. */
function ProgramSlot({
  index,
  load,
  spin,
  leaderLineRef,
  leaderDotRef,
  leaderFromRef,
  leaderShowRef,
  lite,
  reducedMotion,
}: SlotProps) {
  const spinRef = useRef<THREE.Group>(null);
  const targetRef = useRef<THREE.Object3D>(null);

  useFrame((state) => {
    if (spinRef.current) spinRef.current.rotation.y = reducedMotion ? 0 : spin.current.value * SPIN_PER_SEGMENT;

    // Leader line: from the first log line to the target point on the object, in screen space.
    const line = leaderLineRef.current;
    const dot = leaderDotRef.current;
    const from = leaderFromRef.current;
    const target = targetRef.current;
    if (!line || !dot) return;
    const show = leaderShowRef.current.value;
    if (!from || !target || state.size.width < WIDE || show < 0.01) {
      line.style.opacity = dot.style.opacity = "0";
      return;
    }
    const canvas = state.gl.domElement.getBoundingClientRect();
    const p = target.getWorldPosition(new THREE.Vector3()).project(state.camera);
    const x = ((p.x + 1) / 2) * canvas.width;
    const y = ((1 - p.y) / 2) * canvas.height;
    const start = from.getBoundingClientRect();
    const sx = start.left - canvas.left - 10;
    const sy = start.top + start.height / 2 - canvas.top;
    line.setAttribute("x1", String(sx));
    line.setAttribute("y1", String(sy));
    line.setAttribute("x2", String(x));
    line.setAttribute("y2", String(y));
    dot.setAttribute("cx", String(x));
    dot.setAttribute("cy", String(y));
    line.style.opacity = dot.style.opacity = String(show);
  });

  const ProgramObject = PROGRAM_OBJECTS[projects[index].id];
  return (
    <group ref={spinRef}>
      <ProgramObject load={load} arrive={load} lite={lite} reducedMotion={reducedMotion} />
      <object3D ref={targetRef} position={LEADER_TARGET} />
    </group>
  );
}

/** Wide screens: object centred between the details (left) and the log (right). Narrow: centred. */
function Placement({ children }: { children: ReactNode }) {
  const size = useThree((s) => s.size);
  const wide = size.width >= WIDE;
  const aspect = size.width / size.height;
  const fit = wide ? 0.74 : aspect < 1 ? Math.max(0.62, aspect * 0.95) : 0.85;
  return (
    <group position={[wide ? -0.1 : 0, 0, 0]} scale={fit}>
      {children}
    </group>
  );
}
