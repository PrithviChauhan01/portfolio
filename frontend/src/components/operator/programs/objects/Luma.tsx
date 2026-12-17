"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mulberry32 } from "../../shared/random";
import ObjectRig from "../ObjectRig";
import { GRAPHITE, MATTE, type ProgramObjectProps } from "./types";

const FLOW_SPEED = 0.05; // fraction of the path per second
const SHEET = { w: 0.34, h: 0.46, d: 0.006 };

// The pipeline: a gentle S-curve through depth.
const PATH = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-2.3, -0.9, 0.6),
  new THREE.Vector3(-1.1, 0.35, -0.4),
  new THREE.Vector3(0, -0.15, 0.5),
  new THREE.Vector3(1.1, 0.55, -0.35),
  new THREE.Vector3(2.3, 0.95, 0.4),
]);

export function lumaPoints(lite: boolean) {
  const n = lite ? 350 : 800;
  const rand = mulberry32(31);
  const out = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    PATH.getPointAt(rand(), p);
    out.set([p.x + (rand() - 0.5) * SHEET.w, p.y + (rand() - 0.5) * SHEET.h, p.z + (rand() - 0.5) * 0.1], i * 3);
  }
  return out;
}

/** A stream of thin sheets flowing along a curved path, like documents through a pipeline. */
export default function Luma({ load, lite, reducedMotion }: ProgramObjectProps) {
  const count = lite ? 20 : 36;
  const points = useMemo(() => lumaPoints(lite), [lite]);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const flow = useRef(0);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (!reducedMotion) flow.current += Math.min(delta, 0.1) * FLOW_SPEED;

    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const roll = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const forward = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < count; i++) {
      const u = (flow.current + i / count) % 1;
      PATH.getPointAt(u, pos);
      PATH.getTangentAt(u, tangent);
      // Sheets face along the flow, with a slight roll so they read as separate pages.
      quat.setFromUnitVectors(forward, tangent);
      roll.setFromAxisAngle(tangent, Math.sin(i * 1.7) * 0.25);
      quat.premultiply(roll);
      // Shrink in at the start of the path and out at the end.
      scale.setScalar(Math.min(1, u / 0.08, (1 - u) / 0.08));
      mesh.setMatrixAt(i, m.compose(pos, quat, scale));
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  const tube = useMemo(() => new THREE.TubeGeometry(PATH, 160, 0.008, 6, false), []);
  useEffect(() => () => tube.dispose(), [tube]);

  return (
    <ObjectRig load={load} points={points} reducedMotion={reducedMotion}>
      <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[SHEET.w, SHEET.h, SHEET.d]} />
        <meshStandardMaterial {...GRAPHITE} side={THREE.DoubleSide} />
      </instancedMesh>
      <mesh geometry={tube}>
        <meshStandardMaterial {...MATTE} userData={{ baseOpacity: 0.3 }} />
      </mesh>
    </ObjectRig>
  );
}
