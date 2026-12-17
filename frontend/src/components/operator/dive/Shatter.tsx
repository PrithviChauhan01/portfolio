"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GLYPHS, atlasUniforms } from "../shared/glyphAtlas";
import { rainCommon } from "../shared/glsl";
import { mulberry32 } from "../shared/random";
import { PILL_LENGTH, PILL_RADIUS, PILL_TILT, type Vec3 } from "../choice/layout";
import type { SceneAnim } from "../types";

const GLYPH_SIZE = 11; // CSS px at the resting camera distance

const vertexShader = /* glsl */ `
  attribute vec3 aVelocity;
  attribute float aGlyph;
  attribute float aSeed;
  uniform float uBurst;       // seconds since the shatter
  uniform float uPointScale;  // device px at distance 1
  varying float vGlyph;
  varying float vAlpha;
  varying float vT;

  void main() {
    float t = uBurst;
    vec3 p = position + aVelocity * (1.0 - exp(-2.5 * t)) / 2.5; // burst out, drag slows it
    p.y -= (0.6 + aSeed) * t * t;                                  // then falls like rain
    p.z -= (1.0 + aSeed * 4.0) * t * t;                            // and is pulled into the depth
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPointScale * (0.7 + aSeed * 0.6) / max(-mv.z, 0.1);
    vGlyph = aGlyph;
    vT = t;
    vAlpha = step(0.0001, t) * (1.0 - smoothstep(0.9, 2.0, t + aSeed * 0.4));
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  varying float vGlyph;
  varying float vAlpha;
  varying float vT;
  ${rainCommon}

  const vec3 PILL_RED = vec3(0.78, 0.08, 0.11);

  void main() {
    float glyph = floor(mod(vGlyph + floor(vT * 12.0), uGlyphCount));
    float a = glyphAlpha(glyph, gl_PointCoord);
    // A flash of the pill's red, then the glyphs turn to rain.
    vec3 green = mix(HEAD, BRIGHT, smoothstep(0.1, 0.5, vT));
    vec3 color = mix(PILL_RED, green, smoothstep(0.0, 0.15, vT));
    gl_FragColor = vec4(color * a * vAlpha, 1.0);
  }
`;

type Props = { anim: RefObject<SceneAnim>; origin: Vec3; scale: number; count: number };

/** The red pill breaking into glyphs that fall away into the rain. */
export default function Shatter({ anim, origin, scale, count }: Props) {
  const pointsRef = useRef<THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>>(null);
  const [ox, oy, oz] = origin;

  const { geometry, material } = useMemo(() => {
    const rand = mulberry32(5);
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const glyphs = new Float32Array(count);
    const seeds = new Float32Array(count);
    const axis = new THREE.Vector3(-Math.sin(PILL_TILT), Math.cos(PILL_TILT), 0);
    const p = new THREE.Vector3();
    const v = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      // A point inside the tilted capsule...
      const along = (rand() - 0.5) * (PILL_LENGTH + PILL_RADIUS);
      const angle = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * PILL_RADIUS;
      p.set(Math.cos(angle) * r, along, Math.sin(angle) * r).applyAxisAngle(new THREE.Vector3(0, 0, 1), PILL_TILT);
      // ...flying away from the pill's axis.
      v.copy(p).addScaledVector(axis, -p.dot(axis)).normalize().multiplyScalar(1.2 + rand() * 2.6);
      v.z += rand() * 1.5;
      p.multiplyScalar(scale).add(new THREE.Vector3(ox, oy, oz));
      v.multiplyScalar(scale);

      positions.set([p.x, p.y, p.z], i * 3);
      velocities.set([v.x, v.y, v.z], i * 3);
      glyphs[i] = Math.floor(rand() * GLYPHS.length);
      seeds[i] = rand();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aVelocity", new THREE.BufferAttribute(velocities, 3));
    geometry.setAttribute("aGlyph", new THREE.BufferAttribute(glyphs, 1));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uBurst: { value: 0 }, uPointScale: { value: 1 }, ...atlasUniforms() },
    });
    return { geometry, material };
  }, [ox, oy, oz, scale, count]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const warmFrames = useRef(0);

  useFrame((state) => {
    const points = pointsRef.current;
    if (!points) return;
    const burst = anim.current.burst;
    points.visible = burst > 0 || warmFrames.current++ < 2;
    points.material.uniforms.uBurst.value = burst;
    points.material.uniforms.uPointScale.value = GLYPH_SIZE * state.viewport.dpr * 6;
  });

  return <points ref={pointsRef} args={[geometry, material]} frustumCulled={false} />;
}
