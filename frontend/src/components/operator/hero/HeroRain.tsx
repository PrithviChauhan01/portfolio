"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { atlasUniforms } from "../shared/glyphAtlas";
import { isMobileScroll, liteFor, TIER, useTier } from "../shared/device";
import type { SceneAnim } from "../types";
import { heroFragmentShader, heroVertexShader } from "./heroShader";

// --- Feel ---------------------------------------------------------------------------------
const CELL_DESKTOP = 20; // glyph cell height, CSS px
const CELL_MOBILE = 14;
const CELL_ASPECT = 0.62; // cell width / height (keep in sync with GLYPH_FILL_X in heroShader)

const SPEED = [9, 18]; // front drops, rows per second (min, max)
const TRAIL = [14, 34]; // trail length in rows (min, max)
const IDLE = 2; // black time between drops, as a multiple of a drop's run: 2 ≈ 50% of columns active

const BACK_SCALE = 0.6; // back layer cell size relative to the front
const BACK_SPEED = 0.45; // back layer speed relative to the front
const BACK_BRIGHTNESS = 0.22;

const LENS_RADIUS = 180; // CSS px
const LENS_SLOW = 0.7; // 0..1, how much drops slow at the lens centre
const LENS_BRIGHTEN = 0.25; // extra brightness at the lens centre

// Calm mode (operator file, skills): rain only at the screen edges.
const EDGE_WIDTH = 0.16; // fraction of the screen width on each side
const EDGE_WIDTH_MOBILE = 0.07;
const EDGE_BRIGHTNESS = 0.3;
const EDGE_SPEED = 0.3; // drop speed relative to normal

// Signal surge (hovering the contact email): the lens, stronger and reversed.
const SURGE_RADIUS = 320; // CSS px
const SURGE_SPEEDUP = 2.5; // extra speed at the lens centre (2.5 = 3.5x)
const SURGE_BRIGHTEN = 0.9;

// Warp (hero → Construct transition), as fractions of the transition's scroll progress.
const WARP_RAMP: [number, number] = [0, 0.4]; // speed, trails and activity build up over this range
const WARP_SPEED = 4; // drop speed multiplier at full ramp
const WARP_TRAIL = 2.2; // trail length multiplier at full ramp
const WARP_ACTIVE = 0.9; // how much of the idle gap between drops disappears (0.9 ≈ 90% of columns lit)
const WARP_STREAK: [number, number] = [0.5, 0.9]; // glyphs turn into white light lines over this range
const STREAK_TRAIL = 2.5; // further trail stretch over the streak range, so whole columns light
const WARP_HIDE: [number, number] = [0.98, 1]; // full rain switches off under the final white flash

// Bursts (the playground's "pill eaten"): one column fires a fast, bright drop.
const BURST_SPEED = 4; // × the fastest normal drop
const BURST_TRAIL = 10; // rows: a short streak
const BURST_BRIGHTNESS = 0.5; // medium: it stays subtle over the dimmed rain
const BURST_FADE = 0.6; // brightness override lost per second

// Quiet (the playground while a game runs): rain dims, slows and loses its bright heads.
const QUIET_DIM = 0.1;
const QUIET_SPEED = 0.5;
const QUIET_EASE = 0.6; // seconds to go quiet or come back
export { CELL_ASPECT };
// ------------------------------------------------------------------------------------------

// Frozen time used when the visitor prefers reduced motion.
const STILL_TIME = 12;

const lerpRange = ([min, max]: number[], t: number) => min + (max - min) * t;
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

type Layer = { count: number; rows: number; cellW: number; cellH: number; speedScale: number };

/** Drop state for every column of both layers, packed into a float texture for the shader. */
type Columns = { width: number; front: Layer; back: Layer; data: Float32Array; texture: THREE.DataTexture };

function createColumns(width: number, height: number, cssCell: number): Columns {
  const layer = (cellH: number, speedScale: number): Layer => {
    const cellW = cellH * CELL_ASPECT;
    return { count: Math.ceil(width / cellW), rows: Math.ceil(height / cellH), cellW, cellH, speedScale };
  };
  const front = layer(cssCell, 1);
  const back = layer(cssCell * BACK_SCALE, BACK_SPEED);
  const texWidth = Math.max(front.count, back.count);
  const data = new Float32Array(texWidth * 2 * 4);
  const texture = new THREE.DataTexture(data, texWidth, 2, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;

  // Start mid-cycle: drops anywhere in their run or idle gap, so the screen isn't empty.
  [front, back].forEach((l, row) => {
    for (let i = 0; i < l.count; i++) {
      const o = (row * texWidth + i) * 4;
      data[o + 1] = Math.floor(lerpRange(TRAIL, Math.random()));
      const run = l.rows + data[o + 1];
      data[o] = Math.random() * run * (1 + IDLE) - run * IDLE;
      data[o + 2] = lerpRange(SPEED, Math.random()) * l.speedScale; // speed, stored in the spare channel
    }
  });
  texture.needsUpdate = true;
  return { width: texWidth, front, back, data, texture };
}

type HeroRainProps = {
  anim: RefObject<SceneAnim>;
  reducedMotion: boolean;
  cellHeight?: number; // CSS px; overrides CELL_DESKTOP / CELL_MOBILE (the playground uses bigger cells)
  dim?: number; // overall brightness, 0..1 (burst columns stay at full brightness)
  bursts?: RefObject<number[]>; // front-layer columns to fire a fast, bright drop down (consumed)
  quiet?: boolean; // ease into dim, slow rain with no bright heads (playground, while playing)
};

/** Full-screen Matrix rain behind the hero name (and the playground). */
export default function HeroRain({ anim, reducedMotion, cellHeight, dim = 1, bursts, quiet = false }: HeroRainProps) {
  const meshRef = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>(null);
  const columns = useRef<Columns | null>(null);
  const pointer = useRef({ x: 0, y: 0, active: false });
  const lens = useRef(0);
  // Low-end: no light-line blur in the warp. Low-tier phones and tablets: one rain layer.
  const tier = useTier();
  const lite = liteFor(tier);
  const backRain = TIER[tier].backRain;

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: heroVertexShader,
        fragmentShader: heroFragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uResolution: { value: new THREE.Vector2() },
          uCellSize: { value: new THREE.Vector2(1, 1) },
          uBackScale: { value: BACK_SCALE },
          uBackBrightness: { value: BACK_BRIGHTNESS },
          uOpacity: { value: 0 },
          uDim: { value: 1 },
          uFull: { value: 1 },
          uTrailScale: { value: 1 },
          uStreak: { value: 0 },
          uBlur: { value: 1 },
          uEdge: { value: 0 },
          uEdgeWidth: { value: EDGE_WIDTH },
          uEdgeBrightness: { value: EDGE_BRIGHTNESS },
          uColumns: { value: null },
          uColumnsWidth: { value: 1 },
          uPointer: { value: new THREE.Vector2() },
          uLens: { value: 0 },
          uLensRadius: { value: LENS_RADIUS },
          uLensBrighten: { value: LENS_BRIGHTEN },
          uHeads: { value: 1 },
          ...atlasUniforms(),
        },
      }),
    [],
  );

  useEffect(
    () => () => {
      columns.current?.texture.dispose();
      material.dispose();
    },
    [material],
  );

  // Pointer lens follows a mouse or pen only: touch devices never turn it on.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointer.current = { x: e.clientX, y: e.clientY, active: true };
    };
    const onLeave = () => {
      pointer.current.active = false;
    };
    window.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const warmFrames = useRef(0);
  const quietness = useRef(quiet ? 1 : 0);
  const invalidate = useThree((state) => state.invalidate);

  // Reduced motion renders on demand: redraw when quiet mode changes.
  useEffect(() => {
    if (reducedMotion) invalidate();
  }, [quiet, reducedMotion, invalidate]);

  useFrame((state, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const u = mesh.material.uniforms;
    const mix = anim.current.heroMix;
    // Draw a couple of frames up front (at zero opacity) so the shader is compiled before the dive.
    mesh.visible = mix > 0.001 || warmFrames.current++ < 2;
    if (!mesh.visible) return;

    const { width, height } = state.size;
    const dpr = state.viewport.dpr;
    const cssCell = cellHeight ?? (width < 640 ? CELL_MOBILE : CELL_DESKTOP);

    // (Re)build column state when the grid changes size.
    let cols = columns.current;
    if (!cols || cols.front.count !== Math.ceil(width / (cssCell * CELL_ASPECT)) || cols.front.rows !== Math.ceil(height / cssCell)) {
      cols?.texture.dispose();
      cols = columns.current = createColumns(width, height, cssCell);
      u.uColumns.value = cols.texture;
      u.uColumnsWidth.value = cols.width;
    }

    // Calm mode (edges only) is undone by the flood into the contact scene.
    const { flood, warp } = anim.current;
    const calm = anim.current.calm * (1 - flood);
    const surge = reducedMotion ? 0 : anim.current.surge;
    // The warp only shapes the hero's rain: calm mode and the contact flood bring back normal rain.
    const warpFx = reducedMotion ? 0 : warp * (1 - Math.max(anim.current.calm, flood));
    // Phones and tablets: a linear ramp, so the first pixels of a swipe already speed the rain up.
    const ramp = isMobileScroll()
      ? THREE.MathUtils.clamp((warpFx - WARP_RAMP[0]) / (WARP_RAMP[1] - WARP_RAMP[0]), 0, 1)
      : smoothstep(WARP_RAMP[0], WARP_RAMP[1], warpFx);
    const streak = smoothstep(WARP_STREAK[0], WARP_STREAK[1], warpFx);
    const speedScale = THREE.MathUtils.lerp(1, WARP_SPEED, ramp);
    const trailScale = THREE.MathUtils.lerp(1, WARP_TRAIL, ramp) * THREE.MathUtils.lerp(1, STREAK_TRAIL, streak);
    // The ramp lights ~90% of columns; the streak phase closes the remaining gaps.
    const idleScale = (1 - WARP_ACTIVE * ramp) * (1 - streak);
    // Quiet eases linearly towards its target (snaps with reduced motion), applied smoothed.
    const step = reducedMotion ? 1 : Math.min(delta, 0.1) / QUIET_EASE;
    quietness.current = THREE.MathUtils.clamp(quietness.current + (quiet ? step : -step), 0, 1);
    const hush = smoothstep(0, 1, quietness.current);
    const dt =
      Math.min(delta, 0.1) * THREE.MathUtils.lerp(1, EDGE_SPEED, calm) * speedScale * THREE.MathUtils.lerp(1, QUIET_SPEED, hush);
    const p = pointer.current;

    // Lens eases in and out rather than snapping. Off in calm mode. A surge widens it and turns
    // the slow-down into a speed-up.
    const lensOn = p.active && !reducedMotion && calm < 0.5;
    lens.current = THREE.MathUtils.lerp(lens.current, lensOn ? 1 : 0, 1 - Math.exp(-Math.min(delta, 0.1) * 6));
    const lensRadius = THREE.MathUtils.lerp(LENS_RADIUS, SURGE_RADIUS, surge);
    const lensSpeed = THREE.MathUtils.lerp(-LENS_SLOW, SURGE_SPEEDUP, surge);

    if (!reducedMotion) {
      // Bursts: restart a front column's drop at the top, fast, long and at full brightness
      // (alpha channel = brightness override, fading as it falls).
      const queued = bursts?.current;
      while (queued && queued.length > 0) {
        const column = queued.shift()!;
        if (column < 0 || column >= cols.front.count) continue;
        const o = column * 4;
        cols.data[o] = -1;
        cols.data[o + 1] = BURST_TRAIL;
        cols.data[o + 2] = SPEED[1] * BURST_SPEED;
        cols.data[o + 3] = BURST_BRIGHTNESS;
      }

      (backRain ? [cols.front, cols.back] : [cols.front]).forEach((l, row) => {
        for (let i = 0; i < l.count; i++) {
          const o = (row * cols.width + i) * 4;
          const d = cols.data;
          let near = 0;
          if (lens.current > 0.001) {
            const headY = (Math.floor(d[o]) + 0.5) * l.cellH;
            const dist = Math.hypot((i + 0.5) * l.cellW - p.x, headY - p.y);
            near = lens.current * (1 - smoothstep(0, lensRadius, dist));
          }
          d[o] += d[o + 2] * dt * (1 + lensSpeed * near);
          if (d[o + 3] > 0) d[o + 3] = Math.max(0, d[o + 3] - dt * BURST_FADE);

          // Warp: waiting columns start sooner, so the screen fills up.
          if (d[o] < 0) d[o] = Math.max(d[o], -(l.rows + d[o + 1]) * IDLE * idleScale);

          // Drop has fully left the screen: go dark for a while, then start a new one.
          if (d[o] - d[o + 1] * trailScale > l.rows) {
            d[o + 1] = Math.floor(lerpRange(TRAIL, Math.random()));
            d[o + 2] = lerpRange(SPEED, Math.random()) * l.speedScale;
            d[o + 3] = 0;
            d[o] = -Math.random() * (l.rows + d[o + 1]) * IDLE * idleScale;
          }
        }
      });
      cols.texture.needsUpdate = true;
    }

    u.uOpacity.value = mix;
    u.uDim.value = dim * THREE.MathUtils.lerp(1, QUIET_DIM, hush);
    u.uHeads.value = 1 - hush;
    // Full rain goes out under the white at the end of the warp and comes back with the flood.
    u.uFull.value = Math.max(1 - smoothstep(WARP_HIDE[0], WARP_HIDE[1], warp), flood);
    u.uTrailScale.value = trailScale;
    u.uStreak.value = streak;
    u.uBlur.value = lite ? 0 : 1;
    u.uBackBrightness.value = backRain ? BACK_BRIGHTNESS : 0;
    u.uEdge.value = calm;
    u.uEdgeWidth.value = width < 640 ? EDGE_WIDTH_MOBILE : EDGE_WIDTH;
    state.gl.getDrawingBufferSize(u.uResolution.value);
    u.uCellSize.value.set(cssCell * CELL_ASPECT * dpr, cssCell * dpr);
    u.uPointer.value.set(p.x * dpr, p.y * dpr);
    u.uLens.value = lens.current;
    u.uLensRadius.value = lensRadius * dpr;
    u.uLensBrighten.value = THREE.MathUtils.lerp(LENS_BRIGHTEN, SURGE_BRIGHTEN, surge);
    u.uTime.value = reducedMotion ? STILL_TIME : state.clock.elapsedTime;
  });

  return (
    <mesh ref={meshRef} frustumCulled={false} renderOrder={10}>
      <planeGeometry args={[2, 2]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}
