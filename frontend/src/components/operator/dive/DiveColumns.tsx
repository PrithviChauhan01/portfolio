"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { atlasUniforms } from "../shared/glyphAtlas";
import { rainCommon } from "../shared/glsl";
import { mulberry32 } from "../shared/random";
import type { SceneAnim } from "../types";

const COLUMN_ROWS = 26;
const COLUMN_WIDTH = 0.16; // world units, one glyph cell
const FIELD_DEPTH = 62; // columns fill z from +2 to -60
const CLEAR_RADIUS = 0.9; // tunnel around the camera path stays empty
const FIELD_RADIUS = 9;

const vertexShader = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec3 aColumn; // seed, speed (cells/s), trail length (cells)
  uniform float uFar;
  varying vec2 vUv;
  varying vec3 vColumn;
  varying float vFade;

  void main() {
    vUv = uv;
    vColumn = aColumn;
    vec4 mv = modelViewMatrix * vec4(position + aOffset, 1.0);
    float depth = -mv.z;
    // Fade in from the far fog, fade out just before a column hits the lens.
    vFade = smoothstep(uFar, uFar * 0.45, depth) * smoothstep(0.3, 2.5, depth);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uRows;
  varying vec2 vUv;
  varying vec3 vColumn;
  varying float vFade;
  ${rainCommon}

  void main() {
    float rowF = (1.0 - vUv.y) * uRows;
    float row = floor(rowF);
    vec2 local = vec2(vUv.x, fract(rowF));
    float seed = vColumn.x;
    float trail = vColumn.z;

    float period = uRows + trail;
    float head = floor(mod(uTime * vColumn.y + seed * period, period));
    float d = head - row;
    float lit = (d >= 0.0 && d <= trail) ? 1.0 - d / trail : 0.0;
    float isHead = step(0.999, lit);

    float rate = mix(mix(0.6, 3.0, hash12(vec2(seed * 91.0, row))), 14.0, isHead);
    float tick = floor(uTime * rate + hash12(vec2(row, seed * 53.0)) * 10.0);
    float glyph = floor(hash12(vec2(seed * 977.0 + row, tick)) * uGlyphCount);

    vec3 color = rainColor(1.0 - lit, isHead) * glyphAlpha(glyph, local) * step(0.0001, lit);
    gl_FragColor = vec4(color * vFade * uOpacity, 1.0);
  }
`;

/** Rain columns placed in depth, for the camera to dive through. */
export default function DiveColumns({ anim, count }: { anim: RefObject<SceneAnim>; count: number }) {
  const meshRef = useRef<THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>(null);

  const { geometry, material } = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(COLUMN_WIDTH, COLUMN_WIDTH * COLUMN_ROWS);
    const rand = mulberry32(11);
    const offsets = new Float32Array(count * 3);
    const columns = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const r = CLEAR_RADIUS + Math.sqrt(rand()) * (FIELD_RADIUS - CLEAR_RADIUS);
      offsets.set([Math.cos(angle) * r, Math.sin(angle) * r * 0.7, 2 - rand() * FIELD_DEPTH], i * 3);
      columns.set([rand(), 8 + rand() * 16, Math.floor(10 + rand() * 14)], i * 3);
    }
    geometry.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offsets, 3));
    geometry.setAttribute("aColumn", new THREE.InstancedBufferAttribute(columns, 3));

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uRows: { value: COLUMN_ROWS },
        uFar: { value: 40 },
        ...atlasUniforms(),
      },
    });
    return { geometry, material };
  }, [count]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const warmFrames = useRef(0);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const opacity = anim.current.diveOpacity * (1 - anim.current.heroMix);
    // Draw a couple of frames up front (at zero opacity) so the shader is compiled before the dive.
    mesh.visible = opacity > 0.001 || warmFrames.current++ < 2;
    mesh.material.uniforms.uOpacity.value = opacity;
    mesh.material.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return <instancedMesh ref={meshRef} args={[geometry, material, count]} frustumCulled={false} />;
}
