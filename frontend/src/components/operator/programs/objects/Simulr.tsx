"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import ObjectRig, { concatPoints, pointsOnSphere } from "../ObjectRig";
import { GRAPHITE, MATTE, type ProgramObjectProps } from "./types";

// --- Feel ---------------------------------------------------------------------------------
const STEP_TIME = 0.9; // seconds per step: travel to the next node, then light it
const TRAVEL = 0.55; // fraction of a step spent travelling
const END_HOLD = 1.4; // seconds the finished run stays lit before it replays
const LIT = "#3dff7a"; // phosphor green, the one accent in the Construct
const ACTIVE_GLOW = 1.4; // emissive intensity of the node that just lit
const VISITED_GLOW = 0.35; // nodes already passed
// ------------------------------------------------------------------------------------------

// The process: steps along a path that zig-zags left to right through depth.
const PATH = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-2.1, -0.7, 0.3),
  new THREE.Vector3(-1.25, 0.45, -0.3),
  new THREE.Vector3(-0.4, -0.35, 0.4),
  new THREE.Vector3(0.45, 0.5, -0.25),
  new THREE.Vector3(1.3, -0.25, 0.35),
  new THREE.Vector3(2.1, 0.7, 0),
]);
const NODES = 6;
const nodeU = (i: number) => i / (NODES - 1);
const NODE_SHAPES = ["box", "sphere", "octahedron"] as const; // step, state, decision

export function simulrPoints(lite: boolean) {
  const n = lite ? 260 : 600;
  const along = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    PATH.getPointAt(i / (n - 1), p);
    along.set([p.x, p.y, p.z], i * 3);
  }
  const nodes = Array.from({ length: NODES }, (_, i) => {
    const pts = pointsOnSphere(lite ? 30 : 70, 0.18, 60 + i);
    PATH.getPointAt(nodeU(i), p);
    for (let j = 0; j < pts.length; j += 3) {
      pts[j] += p.x;
      pts[j + 1] += p.y;
      pts[j + 2] += p.z;
    }
    return pts;
  });
  return concatPoints(along, ...nodes);
}

type Glow = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** A process flow: nodes along a path that light up one by one as a token travels through. */
export default function Simulr({ load, lite, reducedMotion }: ProgramObjectProps) {
  const points = useMemo(() => simulrPoints(lite), [lite]);
  const nodeRefs = useRef<(Glow | null)[]>([]);
  const tokenRef = useRef<Glow>(null);
  const ringRef = useRef<Glow>(null);
  const clock = useRef(0);

  const tube = useMemo(() => new THREE.TubeGeometry(PATH, 200, 0.012, 6, false), []);
  useEffect(() => () => tube.dispose(), [tube]);

  const positions = useMemo(() => Array.from({ length: NODES }, (_, i) => PATH.getPointAt(nodeU(i))), []);

  useFrame((_, delta) => {
    // The run starts once the object has assembled. Reduced motion: the whole flow shown lit.
    if (!reducedMotion && load.current.value > 0.9) clock.current += Math.min(delta, 0.1);
    const runLength = (NODES - 1) * STEP_TIME + END_HOLD;
    const t = reducedMotion ? runLength : clock.current % runLength;
    const step = Math.min(NODES - 1, Math.floor(t / STEP_TIME)); // last node reached
    const phase = (t - step * STEP_TIME) / STEP_TIME; // 0..1 within the step
    const travelling = !reducedMotion && step < NODES - 1 && phase < TRAVEL;
    const reached = travelling ? step : step + (step < NODES - 1 ? 1 : 0); // index of the lit head
    const head = Math.min(reached, NODES - 1);
    // Time since the head node lit, for its pulse.
    // (The last node lit during the final step's travel window, so its time carries on from there.)
    const sinceLit = travelling ? 0 : (step < NODES - 1 ? phase - TRAVEL : phase + 1 - TRAVEL) * STEP_TIME;

    nodeRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const m = mesh.material;
      const isHead = i === head && !travelling;
      m.emissiveIntensity = i > head ? 0 : isHead ? ACTIVE_GLOW : VISITED_GLOW;
      const pulse = isHead && !reducedMotion ? Math.exp(-sinceLit * 6) * 0.35 : 0;
      mesh.scale.setScalar(1 + pulse);
    });

    // The token travels between the head and the next node.
    const token = tokenRef.current;
    if (token) {
      token.visible = travelling;
      if (travelling) {
        const k = THREE.MathUtils.smoothstep(phase / TRAVEL, 0, 1);
        PATH.getPointAt(THREE.MathUtils.lerp(nodeU(step), nodeU(step + 1), k), token.position);
      }
    }

    // A ring ripples out from each node as it lights.
    const ring = ringRef.current;
    if (ring) {
      const show = !travelling && !reducedMotion && sinceLit < 0.8;
      ring.visible = show;
      if (show) {
        ring.position.copy(positions[head]);
        ring.scale.setScalar(1 + sinceLit * 2.2);
        ring.material.userData.baseOpacity = 0.8 * (1 - sinceLit / 0.8);
      }
    }
  });

  return (
    <ObjectRig load={load} points={points} reducedMotion={reducedMotion}>
      <mesh geometry={tube}>
        <meshStandardMaterial {...MATTE} userData={{ baseOpacity: 0.35 }} />
      </mesh>

      {positions.map((p, i) => {
        const shape = NODE_SHAPES[i % NODE_SHAPES.length];
        return (
          <mesh key={i} position={p} ref={(m) => { nodeRefs.current[i] = m as Glow | null; }}>
            {shape === "box" && <boxGeometry args={[0.28, 0.28, 0.28]} />}
            {shape === "sphere" && <sphereGeometry args={[0.18, lite ? 16 : 32, lite ? 12 : 24]} />}
            {shape === "octahedron" && <octahedronGeometry args={[0.22]} />}
            <meshStandardMaterial {...GRAPHITE} emissive={LIT} emissiveIntensity={0} />
          </mesh>
        );
      })}

      <mesh ref={tokenRef} visible={false}>
        <sphereGeometry args={[0.065, 16, 12]} />
        <meshStandardMaterial {...GRAPHITE} emissive={LIT} emissiveIntensity={ACTIVE_GLOW} />
      </mesh>

      <mesh ref={ringRef} visible={false}>
        <torusGeometry args={[0.26, 0.008, 6, 48]} />
        <meshStandardMaterial color={LIT} emissive={LIT} emissiveIntensity={0.6} userData={{ baseOpacity: 0 }} />
      </mesh>
    </ObjectRig>
  );
}
