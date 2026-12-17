"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mulberry32 } from "../../shared/random";
import ObjectRig, { concatPoints, pointsOnSphere } from "../ObjectRig";
import { GRAPHITE, MATTE, type ProgramObjectProps } from "./types";

const CORE_RADIUS = 0.5;
// The three memory tiers.
const RINGS = [
  { radius: 1.05, nodes: 8, tilt: new THREE.Euler(0.35, 0, 0.1), speed: 0.5 },
  { radius: 1.45, nodes: 12, tilt: new THREE.Euler(-0.55, 0.35, 0), speed: -0.32 },
  { radius: 1.85, nodes: 16, tilt: new THREE.Euler(1.2, -0.2, 0.25), speed: 0.22 },
];
const MESSAGES = 14; // simultaneous messages between agents
const MESSAGE_SPEED: [number, number] = [0.6, 1.3]; // trips per second
const DASH = 0.2; // length of a message dash, as a fraction of its trip

type Endpoint = { ring: number; node: number }; // ring -1 = the core
type Message = { from: Endpoint; to: Endpoint; t: number; speed: number };

function nodePosition(e: Endpoint, angles: number[], out: THREE.Vector3) {
  if (e.ring < 0) return out.set(0, 0, 0);
  const ring = RINGS[e.ring];
  const a = (e.node / ring.nodes) * Math.PI * 2 + angles[e.ring];
  return out.set(Math.cos(a) * ring.radius, Math.sin(a) * ring.radius, 0).applyEuler(ring.tilt);
}

function randomMessage(rand: () => number): Message {
  // Mostly between neighbouring tiers, sometimes from the core.
  const fromRing = Math.floor(rand() * 4) - 1;
  const toRing = fromRing < 0 ? 0 : Math.min(2, Math.max(-1, fromRing + (rand() < 0.5 ? -1 : 1)));
  const pick = (ring: number): Endpoint => ({ ring, node: ring < 0 ? 0 : Math.floor(rand() * RINGS[ring].nodes) });
  return { from: pick(fromRing), to: pick(toRing === fromRing ? (fromRing + 1) % 3 : toRing), t: rand(), speed: MESSAGE_SPEED[0] + rand() * (MESSAGE_SPEED[1] - MESSAGE_SPEED[0]) };
}

export function aiosPoints(lite: boolean) {
  const rings = RINGS.map((ring) => {
    const n = lite ? 60 : 140;
    const out = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      v.set(Math.cos(a) * ring.radius, Math.sin(a) * ring.radius, 0).applyEuler(ring.tilt);
      out.set([v.x, v.y, v.z], i * 3);
    }
    return out;
  });
  return concatPoints(pointsOnSphere(lite ? 250 : 600, CORE_RADIUS, 2), ...rings);
}

export default function Aios({ load, lite, reducedMotion }: ProgramObjectProps) {
  const points = useMemo(() => aiosPoints(lite), [lite]);
  const spinRefs = useRef<(THREE.Group | null)[]>([]);
  const nodeRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const faintRef = useRef<THREE.LineSegments>(null);
  const dashRef = useRef<THREE.LineSegments>(null);
  const sim = useRef<{ angles: number[]; messages: Message[]; rand: () => number } | null>(null);

  // Node positions on each ring are fixed; the ring groups spin.
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    RINGS.forEach((ring, r) => {
      const mesh = nodeRefs.current[r];
      if (!mesh) return;
      for (let i = 0; i < ring.nodes; i++) {
        const a = (i / ring.nodes) * Math.PI * 2;
        mesh.setMatrixAt(i, m.makeTranslation(Math.cos(a) * ring.radius, Math.sin(a) * ring.radius, 0));
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  }, []);

  const lineGeometry = useMemo(() => {
    const make = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MESSAGES * 6), 3));
      return g;
    };
    return { faint: make(), dash: make() };
  }, []);

  useEffect(
    () => () => {
      lineGeometry.faint.dispose();
      lineGeometry.dash.dispose();
    },
    [lineGeometry],
  );

  useFrame((state, delta) => {
    const dt = reducedMotion ? 0 : Math.min(delta, 0.1);
    if (!sim.current) {
      const rand = mulberry32(9);
      sim.current = { angles: [0, 0, 0], messages: Array.from({ length: MESSAGES }, () => randomMessage(rand)), rand };
    }
    const s = sim.current;
    RINGS.forEach((ring, r) => {
      s.angles[r] += ring.speed * dt;
      const g = spinRefs.current[r];
      if (g) g.rotation.z = s.angles[r];
    });

    const faint = faintRef.current;
    const dash = dashRef.current;
    if (!faint || !dash) return;
    const fp = faint.geometry.attributes.position as THREE.BufferAttribute;
    const dp = dash.geometry.attributes.position as THREE.BufferAttribute;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();

    s.messages.forEach((msg, i) => {
      msg.t += msg.speed * dt;
      if (msg.t > 1 + DASH) s.messages[i] = Object.assign(randomMessage(s.rand), { t: 0 });
      nodePosition(msg.from, s.angles, a);
      nodePosition(msg.to, s.angles, b);
      // Lines from the core start at its surface.
      if (msg.from.ring < 0) a.copy(b).setLength(CORE_RADIUS);
      fp.setXYZ(i * 2, a.x, a.y, a.z);
      fp.setXYZ(i * 2 + 1, b.x, b.y, b.z);
      p.lerpVectors(a, b, THREE.MathUtils.clamp(msg.t - DASH, 0, 1));
      q.lerpVectors(a, b, THREE.MathUtils.clamp(msg.t, 0, 1));
      dp.setXYZ(i * 2, p.x, p.y, p.z);
      dp.setXYZ(i * 2 + 1, q.x, q.y, q.z);
    });
    fp.needsUpdate = true;
    dp.needsUpdate = true;
  });

  const seg = lite ? 32 : 64;

  return (
    <ObjectRig load={load} points={points} reducedMotion={reducedMotion}>
      <mesh>
        <sphereGeometry args={[CORE_RADIUS, seg, seg / 2]} />
        <meshStandardMaterial {...GRAPHITE} />
      </mesh>

      {RINGS.map((ring, r) => (
        <group key={r} rotation={ring.tilt}>
          <group ref={(g) => { spinRefs.current[r] = g; }}>
            <mesh>
              <torusGeometry args={[ring.radius, 0.006, 6, seg * 2]} />
              <meshStandardMaterial {...MATTE} userData={{ baseOpacity: 0.55 }} />
            </mesh>
            <instancedMesh ref={(m) => { nodeRefs.current[r] = m; }} args={[undefined, undefined, ring.nodes]}>
              <sphereGeometry args={[0.055, 16, 12]} />
              <meshStandardMaterial {...GRAPHITE} />
            </instancedMesh>
          </group>
        </group>
      ))}

      <lineSegments ref={faintRef} geometry={lineGeometry.faint} frustumCulled={false}>
        <lineBasicMaterial color="#111214" userData={{ baseOpacity: 0.12 }} />
      </lineSegments>
      <lineSegments ref={dashRef} geometry={lineGeometry.dash} frustumCulled={false}>
        <lineBasicMaterial color="#111214" userData={{ baseOpacity: 0.9 }} />
      </lineSegments>
    </ObjectRig>
  );
}
