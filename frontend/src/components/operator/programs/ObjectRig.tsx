"use client";

import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mulberry32 } from "../shared/random";

export type Progress = { value: number };

// --- Feel ---------------------------------------------------------------------------------
const SPIN_SPEED = 0.03; // radians per second of idle drift (the main rotation follows scroll)
const LEAN = 0.22; // radians at the screen edge
const SOLID_FADE: [number, number] = [0.55, 0.95]; // load range over which the solid form appears
const POINT_SIZE = 3.2; // CSS px at distance 7
// ------------------------------------------------------------------------------------------

const smoothstep = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

type RigProps = {
  load: RefObject<Progress>; // 0..1, tweened on arrival
  points?: Float32Array; // assembly targets; omit for objects that assemble themselves
  fade?: boolean; // fade the solid form in with load
  reducedMotion: boolean;
  children: ReactNode;
};

/** Wraps a program object: assembles it from points, then spins slowly and leans to the pointer. */
export default function ObjectRig({ load, points, fade = true, reducedMotion, children }: RigProps) {
  const leanRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const solidRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    if (!reducedMotion && spinRef.current) spinRef.current.rotation.y += dt * SPIN_SPEED;
    if (!reducedMotion && leanRef.current) {
      const k = 1 - Math.exp(-dt * 3);
      leanRef.current.rotation.y = THREE.MathUtils.lerp(leanRef.current.rotation.y, state.pointer.x * LEAN, k);
      leanRef.current.rotation.x = THREE.MathUtils.lerp(leanRef.current.rotation.x, -state.pointer.y * LEAN * 0.6, k);
    }

    // Fade every material in the solid form (respecting each one's own base opacity).
    const solid = solidRef.current;
    if (!fade || !solid) return;
    const alpha = smoothstep(SOLID_FADE[0], SOLID_FADE[1], load.current.value);
    solid.visible = alpha > 0.001;
    solid.traverse((obj) => {
      const material = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        m.transparent = true;
        m.opacity = ((m.userData.baseOpacity as number | undefined) ?? 1) * alpha;
      }
    });
  });

  return (
    <group ref={leanRef}>
      <group ref={spinRef}>
        <group ref={solidRef}>{children}</group>
        {points && <AssemblePoints targets={points} load={load} />}
      </group>
    </group>
  );
}

const pointsVertex = /* glsl */ `
  attribute vec3 aScatter;
  attribute float aDelay;
  uniform float uLoad;
  uniform float uSize;
  varying float vAlpha;

  void main() {
    float p = clamp((uLoad - aDelay) / 0.6, 0.0, 1.0);
    p = 1.0 - pow(1.0 - p, 3.0);
    vec3 pos = mix(aScatter, position, p);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize / max(-mv.z, 0.1);
    // Points appear, gather, then hand over to the solid form.
    vAlpha = smoothstep(0.0, 0.08, uLoad) * (1.0 - smoothstep(0.8, 1.0, uLoad));
  }
`;

const pointsFragment = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vec3(0.07), vAlpha * (1.0 - smoothstep(0.35, 0.5, d)));
  }
`;

/** Points that fly in from scattered positions onto the object's shape. */
function AssemblePoints({ targets, load }: { targets: Float32Array; load: RefObject<Progress> }) {
  const ref = useRef<THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>>(null);

  const { geometry, material } = useMemo(() => {
    const count = targets.length / 3;
    const rand = mulberry32(count);
    const scatter = new Float32Array(targets.length);
    const delay = new Float32Array(count);
    const dir = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      dir.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().multiplyScalar(2.5 + rand() * 3);
      scatter.set([targets[i * 3] + dir.x, targets[i * 3 + 1] + dir.y, targets[i * 3 + 2] + dir.z], i * 3);
      delay[i] = rand() * 0.35;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(targets, 3));
    geometry.setAttribute("aScatter", new THREE.BufferAttribute(scatter, 3));
    geometry.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: pointsVertex,
      fragmentShader: pointsFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { uLoad: { value: 0 }, uSize: { value: 1 } },
    });
    return { geometry, material };
  }, [targets]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    const pts = ref.current;
    if (!pts) return;
    const l = load.current.value;
    pts.visible = l < 0.999;
    pts.material.uniforms.uLoad.value = l;
    pts.material.uniforms.uSize.value = POINT_SIZE * state.viewport.dpr * 7;
  });

  return <points ref={ref} args={[geometry, material]} frustumCulled={false} />;
}

/** Helpers for objects to build their point targets. */
export function pointsOnSphere(count: number, radius: number, seed = 1) {
  const rand = mulberry32(seed);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    out.set([Math.cos(a) * r * radius, u * radius, Math.sin(a) * r * radius], i * 3);
  }
  return out;
}

export function concatPoints(...arrays: Float32Array[]) {
  const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}
