"use client";

import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import gsap from "gsap";
import { atlasUniforms } from "../shared/glyphAtlas";
import { TIER, useTier } from "../shared/device";
import { isLiteDevice, usePageVisible } from "../shared/hooks";
import { mulberry32 } from "../shared/random";
import type { SceneAnim } from "../types";
import { loadHead, reliefPoints } from "./headImage";
import { HeadMotion, WANDER, type Point } from "./headMotion";
import { buildModelHead, DRACO_PATH, HEAD_GLB, type HeadPoints } from "./headModel";
import { depthFragmentShader, depthVertexShader, eyeVertexShader, headFragmentShader, headVertexShader } from "./headShader";

export { preloadHead } from "./headModel";

// --- Tuning -------------------------------------------------------------------------------
// Movement (springs, timing, noise, limits) is tuned at the top of headMotion.ts.
const POINT_COUNT = 35000; // glyphs sampled over the model's surface
const POINT_COUNT_LITE = 14000; // low-end devices, when the photo fallback is missing
const HEAD_HEIGHT = 0.62; // of the viewport height, desktop (it shrinks if the name needs room)
const HEAD_HEIGHT_MOBILE = 0.38; // phones: above the name
const GLYPH_SIZE = 6.5; // px, glyph cell height
const NECK_FADE = 0.08; // glyphs fade out over this share of the height, at the bottom of the neck
const BRIGHTNESS_FLOOR = 0.12; // the darkest texture (hair, beard) still shows this bright
const STREAM_BASE = 0.4; // brightness between drops, as a share of full
const AMBIENT = 0.25; // light everywhere...
const KEY_LIGHT = 0.95; // ...plus a key light from the front left, fixed in the world
const KEY_DIR: [number, number, number] = [-0.55, 0.4, 0.75]; // towards the key light
const AO_STRENGTH = 0.75; // how much the ambient occlusion darkens sockets, under the nose and jaw
const RIM_STRENGTH = 0.7; // glow on the silhouette and the edges turning away
const RIM_POWER = 2.5; // higher = a thinner rim
const BACK_CUT: [number, number] = [0.0, 0.25]; // glyphs fade in as the surface turns this far to the camera
const BLOOM = 0.6; // halo on bright glyphs; 0 on low-end devices
const EYE_BRIGHT = 1.2; // catchlight brightness (≥ 1 is near-white)
const EYE_TRAVEL = 0.03; // head units the catchlights move with the gaze (the eyeball's radius)
const EYE_SPOTS: [number, number, number][] = [
  [0, 0, 1], // per eye: offset in glyph cells (x, y), brightness
  [0.75, 0.45, 0.5],
  [-0.6, 0.35, 0.4],
];
const TRAIL: [number, number] = [8, 26]; // drop trail length, rows
const SPEED: [number, number] = [8, 18]; // drop speed, rows per second
const ASSEMBLE_SPREAD = 0.9; // seconds over which glyphs start falling into place...
const ASSEMBLE_FALL = 0.6; // ...each taking this long (≈ 1.5s in all)
const BREAK = { from: 0.25, to: 0.45, end: 0.6 }; // warp progress, matched to the name's break-up
const NAME_GAP = 72; // px kept between the head and the name block
const HUD_GAP = 24; // px kept clear of the HUD text
const SIDE_MARGIN = 48; // px from the right edge of the screen
const RAIN_DIM = 0.4; // how much the rain darkens right behind the head
const CELL_ASPECT = 0.62; // glyph cell width / height, as the rain
const GLYPH_FILL: [number, number] = [0.62, 0.86]; // as the rain
const QUAD_SCALE = 2.2; // quad size over the glyph cell, room for the halo
const DEPTH_BIAS = 3; // glyph cells: glyphs sit this far in front of the surface that hides them
const CAMERA_Z = 10; // the head's size comes from its box, so only the FOV shapes the parallax
const CAMERA_FOV = 28;
// ------------------------------------------------------------------------------------------

// The 3D model first; the photo relief on low-end devices, or if the other one fails.
const SOURCES = ["model", "relief"] as const;
const SOURCES_LITE = ["relief", "model"] as const;

/** Where the head goes: centre and height in CSS px. */
type Placement = { cx: number; cy: number; h: number };

/**
 * Right of the name block, vertically centred, as tall as HEAD_HEIGHT allows without touching
 * the name or the HUD; or, when that leaves it too small (and always on phones), above the name.
 */
function place(aspect: number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mobile = vw < 640;
  const name = document.querySelector("[data-hero-name]")?.getBoundingClientRect();
  const zones = Array.from(document.querySelectorAll("[data-hud-zone]"), (el) => el.getBoundingClientRect());
  const top = Math.max(80, ...zones.filter((z) => z.top < vh / 2).map((z) => z.bottom)) + HUD_GAP;
  const bottom = Math.min(vh - 80, ...zones.filter((z) => z.top >= vh / 2).map((z) => z.top)) - HUD_GAP;
  const maxH = Math.min((mobile ? HEAD_HEIGHT_MOBILE : HEAD_HEIGHT) * vh, bottom - top);
  const nameTop = name?.top ?? vh;
  const nameRight = name?.right ?? 0;

  // Above the name.
  const aboveH = Math.max(0, Math.min(maxH, nameTop - NAME_GAP - top, (vw - 2 * SIDE_MARGIN) / aspect));
  const above: Placement = {
    cx: mobile ? vw / 2 : Math.min(vw - SIDE_MARGIN - (aboveH * aspect) / 2, vw * 0.72),
    cy: top + (nameTop - NAME_GAP - top) / 2,
    h: aboveH,
  };
  if (mobile) return above;

  // Beside the name, vertically centred.
  const left = nameRight + NAME_GAP;
  const besideH = Math.max(0, Math.min(maxH, (vw - SIDE_MARGIN - left) / aspect));
  const w = besideH * aspect;
  const beside: Placement = {
    cx: Math.min(vw - SIDE_MARGIN - w / 2, Math.max(left + w / 2, vw * 0.72)),
    cy: Math.min(bottom - besideH / 2, Math.max(top + besideH / 2, vh / 2)),
    h: besideH,
  };
  return beside.h >= above.h ? beside : above;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A point of interest for the wandering gaze: the name, a HUD corner, or a random spot. */
function wanderPoint(): Point {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const roll = Math.random();
  const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const name = document.querySelector("[data-hero-name]");
  if (roll < WANDER.name && name) return centre(name.getBoundingClientRect());
  const zones = document.querySelectorAll("[data-hud-zone]");
  if (roll < WANDER.name + WANDER.hud && zones.length) {
    return centre(zones[Math.floor(Math.random() * zones.length)].getBoundingClientRect());
  }
  return { x: vw * (0.1 + Math.random() * 0.8), y: vh * (0.15 + Math.random() * 0.7) };
}

/**
 * The hero head: the operator's head in 3D, made of tiny glyphs, rain streaming down over it,
 * looking around like a person (the cursor, or whatever catches its eye). Assembles when the
 * hero lands, breaks up with the name in the warp. Visual only.
 */
export default function HeroHead({
  anim,
  reducedMotion,
  active,
}: {
  anim: RefObject<SceneAnim>;
  reducedMotion: boolean;
  active: boolean; // the hero is the current zone
}) {
  const [lite] = useState(isLiteDevice);
  // Phones and tablets: always the model, sampled for the tier the device starts in; a later
  // step down draws fewer of those points and drops the bloom. Laptops and desktops: as before.
  const tier = useTier();
  const touch = tier !== "desktop";
  const [touchPoints] = useState(() => TIER[tier].headPoints);
  const [attempt, setAttempt] = useState(0);
  const [head, setHead] = useState<HeadPoints | null>(null);
  const [box, setBox] = useState<Placement | null>(null);
  const [gone, setGone] = useState(false); // fully broken up in the warp
  const dimRef = useRef<HTMLDivElement>(null);
  const pageVisible = usePageVisible();
  const source = (lite && !touch ? SOURCES_LITE : SOURCES)[attempt];
  const fail = useCallback(() => setAttempt((a) => a + 1), []);

  // The photo relief: one glyph per cell, sized for where it will sit.
  useEffect(() => {
    if (source !== "relief") return;
    let live = true;
    loadHead().then((maps) => {
      if (!live) return;
      if (!maps) return fail();
      const rows = Math.max(8, Math.round(place(maps.w / maps.h).h / GLYPH_SIZE));
      setHead(reliefPoints(maps, rows, CELL_ASPECT));
    });
    return () => {
      live = false;
    };
  }, [source, fail]);

  // Placement: on load, resize, and once the fonts (which size the name) are in.
  useLayoutEffect(() => {
    if (!head) return;
    const update = () => setBox(place(head.aspect));
    update();
    document.fonts?.ready.then(update);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [head]);

  // The warp: stop rendering once the head has fallen away, and lift the rain dimming with it.
  useEffect(() => {
    let wasGone: boolean | null = null;
    const tick = () => {
      const w = anim.current.warp;
      // React state only when it flips, not on every tick.
      if ((w >= BREAK.end) !== wasGone) {
        wasGone = w >= BREAK.end;
        setGone(wasGone);
      }
      if (dimRef.current) dimRef.current.style.opacity = String(1 - smoothstep(BREAK.from, BREAK.end, w));
    };
    tick();
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [anim]);

  if (!head) {
    if (source !== "model") return null;
    return (
      <LoadBoundary onError={fail}>
        <Suspense fallback={null}>
          <ModelSource count={touch ? touchPoints : lite ? POINT_COUNT_LITE : POINT_COUNT} onReady={setHead} onError={fail} />
        </Suspense>
      </LoadBoundary>
    );
  }
  if (!box || box.h < 40) return null;
  const frameloop = !active || !pageVisible || gone ? "never" : reducedMotion ? "demand" : "always";
  const dimW = box.h * head.aspect * 1.4;
  const dimH = box.h * 1.3;

  return (
    <>
      {/* The rain darkens a little right behind the head, so the head reads clearly. */}
      <div
        ref={dimRef}
        aria-hidden
        className="pointer-events-none fixed z-[4] motion-safe:animate-[fade-in_1.2s_ease-out_both]"
        style={{
          left: box.cx - dimW / 2,
          top: box.cy - dimH / 2,
          width: dimW,
          height: dimH,
          background: `radial-gradient(closest-side, rgba(0,0,0,${RAIN_DIM}) 0%, rgba(0,0,0,${RAIN_DIM * 0.6}) 55%, transparent 100%)`,
        }}
      />
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[6]" style={{ visibility: gone ? "hidden" : undefined }}>
        <Canvas
          frameloop={frameloop}
          dpr={[1, touch ? TIER[tier].dpr : 2]}
          camera={{ position: [0, 0, CAMERA_Z], fov: CAMERA_FOV, near: 0.1, far: 100 }}
          gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
        >
          <HeadGlyphs
            head={head}
            box={box}
            anim={anim}
            reducedMotion={reducedMotion}
            lite={touch ? !TIER[tier].bloom : lite}
            maxPoints={touch ? TIER[tier].headPoints : Infinity}
          />
        </Canvas>
      </div>
    </>
  );
}

/** Loads the model (drei useGLTF, Draco) and turns it into glyph points. */
function ModelSource({
  count,
  onReady,
  onError,
}: {
  count: number;
  onReady: (head: HeadPoints) => void;
  onError: () => void;
}) {
  const gltf = useGLTF(HEAD_GLB, DRACO_PATH);
  useEffect(() => {
    // Built in a Web Worker (headModel.ts): the main thread stays free while it samples.
    let live = true;
    buildModelHead(gltf.scene, count).then(
      (head) => live && (head ? onReady(head) : onError()),
      () => live && onError(),
    );
    return () => {
      live = false;
    };
  }, [gltf, count, onReady, onError]);
  return null;
}

/** A failed model load falls back to the next source instead of breaking the page. */
class LoadBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** An instanced quad: one glyph per instance. */
function glyphQuads() {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  geo.setAttribute("uv", quad.getAttribute("uv"));
  return geo;
}

function HeadGlyphs({
  head,
  box,
  anim,
  reducedMotion,
  lite,
  maxPoints,
}: {
  head: HeadPoints;
  box: Placement;
  anim: RefObject<SceneAnim>;
  reducedMotion: boolean;
  lite: boolean; // no bloom
  maxPoints: number; // draw at most this many glyphs (the samples are random, so any prefix is even)
}) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const eyesRef = useRef<THREE.Mesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const cursor = useRef<(Point & { at: number }) | null>(null); // at: seconds
  const tap = useRef<(Point & { at: number }) | null>(null);
  const [motion] = useState(() => new HeadMotion());
  const assemble = useRef(0);

  const geometry = useMemo(() => {
    const rand = mulberry32(7);
    const geo = glyphQuads();
    geo.setAttribute("aPos", new THREE.InstancedBufferAttribute(head.pos, 3));
    geo.setAttribute("aNormal", new THREE.InstancedBufferAttribute(head.normal, 3));
    geo.setAttribute("aShade", new THREE.InstancedBufferAttribute(head.shade, 2));
    geo.setAttribute("aRand", new THREE.InstancedBufferAttribute(Float32Array.from({ length: head.count * 2 }, rand), 2));
    geo.instanceCount = head.count;
    return geo;
  }, [head]);

  // The catchlights: a few glyphs per eye.
  const eyeGeometry = useMemo(() => {
    if (!head.eyes) return null;
    const geo = glyphQuads();
    const eyes = head.eyes.flatMap((e) => EYE_SPOTS.map(() => e.toArray()));
    geo.setAttribute("aEye", new THREE.InstancedBufferAttribute(new Float32Array(eyes.flat()), 3));
    geo.setAttribute("aSpot", new THREE.InstancedBufferAttribute(new Float32Array(head.eyes.flatMap(() => EYE_SPOTS.flat())), 3));
    geo.instanceCount = eyes.length;
    return geo;
  }, [head]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => eyeGeometry?.dispose(), [eyeGeometry]);
  useEffect(() => () => head.depthGeometry?.dispose(), [head]);

  const materials = useMemo(() => {
    // Shared uniform objects: the glyphs, catchlights and depth pass move as one.
    const rig = {
      uRot: { value: new THREE.Vector3() },
      uShift: { value: new THREE.Vector3() },
      uPivot: { value: head.pivot.clone() },
      uNeck: { value: new THREE.Vector2(...head.neck) },
    };
    const shared = {
      uTime: { value: 0 },
      uBackCut: { value: new THREE.Vector2(...BACK_CUT) },
      uDepthBias: { value: 0 },
      uCellView: { value: new THREE.Vector2(1, 1) },
      uQuadScale: { value: QUAD_SCALE },
      uBloom: { value: BLOOM },
      uCellAspect: { value: CELL_ASPECT },
      uGlyphFill: { value: new THREE.Vector2(...GLYPH_FILL) },
      ...atlasUniforms(),
    };
    const additive = {
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    };
    const glyphs = new THREE.ShaderMaterial({
      vertexShader: headVertexShader,
      fragmentShader: headFragmentShader,
      ...additive,
      uniforms: {
        ...rig,
        ...shared,
        uStatic: { value: 0 },
        uCell: { value: new THREE.Vector2(1, 1) },
        uTrail: { value: new THREE.Vector2(...TRAIL) },
        uSpeed: { value: new THREE.Vector2(...SPEED) },
        uFloor: { value: BRIGHTNESS_FLOOR },
        uStreamBase: { value: STREAM_BASE },
        uKeyLight: { value: new THREE.Vector3(...KEY_DIR).normalize() },
        uLight: { value: new THREE.Vector2(AMBIENT, KEY_LIGHT) },
        uAO: { value: AO_STRENGTH },
        uRim: { value: RIM_STRENGTH },
        uRimPower: { value: RIM_POWER },
        uNeckFade: { value: NECK_FADE },
        uScreenH: { value: 1 },
        uAssemble: { value: 0 },
        uAssembleSpread: { value: ASSEMBLE_SPREAD },
        uAssembleFall: { value: ASSEMBLE_FALL },
        uWarp: { value: 0 },
        uBreak: { value: new THREE.Vector3(BREAK.from, BREAK.to, BREAK.end) },
      },
    });
    const eyes = new THREE.ShaderMaterial({
      vertexShader: eyeVertexShader,
      fragmentShader: headFragmentShader,
      ...additive,
      uniforms: {
        ...rig,
        ...shared,
        uGaze: { value: new THREE.Vector2() },
        uEyeRadius: { value: EYE_TRAVEL },
        uOpen: { value: 1 },
        uEyeAlpha: { value: 0 },
        uBright: { value: EYE_BRIGHT },
      },
    });
    const depth = new THREE.ShaderMaterial({
      vertexShader: depthVertexShader,
      fragmentShader: depthFragmentShader,
      colorWrite: false,
      uniforms: rig,
    });
    return { glyphs, eyes, depth };
  }, [head]);

  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  // The cursor, anywhere in the window; a tap on touch devices.
  useEffect(() => {
    const now = () => performance.now() / 1000;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "touch") cursor.current = { x: e.clientX, y: e.clientY, at: now() };
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") tap.current = { x: e.clientX, y: e.clientY, at: now() };
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  // Reduced motion renders on demand: redraw when the warp or the layout changes.
  useEffect(() => {
    if (!reducedMotion) return;
    invalidate();
    let last = anim.current.warp;
    const tick = () => {
      if (anim.current.warp === last) return;
      last = anim.current.warp;
      invalidate();
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [reducedMotion, anim, invalidate, box, geometry]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    const mesh = meshRef.current;
    if (!group || !mesh) return;
    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    const eyes = eyesRef.current ? (eyesRef.current.material as THREE.ShaderMaterial).uniforms : null;
    const dt = Math.min(delta, 0.1);
    const { width: vw, height: vh } = state.size;
    const camera = state.camera as THREE.PerspectiveCamera;
    const screenH = 2 * CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const perPx = screenH / vh;

    // Place and size the head (2 units tall) over its box. The group never rotates: the rig
    // turns the head in the shaders, so the streams and the light stay put in the world.
    const scale = (box.h * perPx) / 2;
    const cellH = (2 * GLYPH_SIZE) / box.h; // head units
    group.position.set((box.cx - vw / 2) * perPx, -(box.cy - vh / 2) * perPx, 0);
    group.scale.setScalar(scale);
    u.uCell.value.set(cellH * CELL_ASPECT, cellH);
    u.uCellView.value.set(GLYPH_SIZE * CELL_ASPECT * perPx, GLYPH_SIZE * perPx);
    u.uDepthBias.value = DEPTH_BIAS * GLYPH_SIZE * perPx;
    u.uScreenH.value = screenH;
    const warp = anim.current.warp;
    u.uWarp.value = warp;
    (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.min(head.count, maxPoints);
    u.uBloom.value = lite ? 0 : BLOOM; // no bloom on low-end devices
    u.uQuadScale.value = lite ? 1 : QUAD_SCALE;
    const unbroken = 1 - smoothstep(BREAK.from, BREAK.to, warp);

    if (reducedMotion) {
      // A static, settled head facing forward.
      u.uStatic.value = 1;
      u.uAssemble.value = 99;
      u.uRot.value.set(0, 0, 0);
      u.uShift.value.set(0, 0, 0);
      if (eyes) {
        eyes.uGaze.value.set(0, 0);
        eyes.uOpen.value = 1;
        eyes.uEyeAlpha.value = unbroken;
      }
      return;
    }
    u.uStatic.value = 0;
    u.uTime.value = state.clock.elapsedTime;
    assemble.current += dt;
    u.uAssemble.value = assemble.current;

    const pose = motion.update({
      t: performance.now() / 1000,
      dt,
      centre: { x: box.cx, y: box.cy },
      viewport: { w: vw, h: vh },
      cursor: cursor.current,
      tap: tap.current,
      wander: wanderPoint,
    });
    u.uRot.value.set(pose.rot[0] * head.turn, pose.rot[1] * head.turn, pose.rot[2] * head.turn);
    u.uShift.value.set(...pose.shift);
    if (eyes) {
      eyes.uGaze.value.set(...pose.gaze);
      eyes.uOpen.value = pose.open;
      eyes.uEyeAlpha.value = smoothstep(ASSEMBLE_SPREAD, ASSEMBLE_SPREAD + ASSEMBLE_FALL + 0.3, assemble.current) * unbroken;
    }
  });

  return (
    <group ref={groupRef}>
      {head.depthGeometry && (
        // The surface itself, depth only: glyphs behind the face stay hidden.
        <mesh geometry={head.depthGeometry} material={materials.depth} renderOrder={-1} frustumCulled={false} />
      )}
      <mesh ref={meshRef} geometry={geometry} material={materials.glyphs} frustumCulled={false} />
      {eyeGeometry && (
        <mesh ref={eyesRef} geometry={eyeGeometry} material={materials.eyes} renderOrder={1} frustumCulled={false} />
      )}
    </group>
  );
}
