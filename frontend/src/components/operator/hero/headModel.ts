import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { useGLTF } from "@react-three/drei";
import { mulberry32 } from "../shared/random";

/**
 * The hero head, from public/operator-head.glb (Draco, textured): turned to face the camera,
 * then sampled into glyph points over its surface, each with its texture brightness and ambient
 * occlusion. The mesh itself is only ever drawn into the depth buffer, so glyphs behind the face
 * are hidden.
 */

// --- Tuning -------------------------------------------------------------------------------
export const HEAD_GLB = "/operator-head.glb";
export const DRACO_PATH = "/draco/"; // decoder, copied from three/examples/jsm/libs/draco/gltf
const BACK_DENSITY = 0.3; // glyph density on the back of the head, of the face's
const LEVELS_CLIP = 0.02; // texture brightness: auto-levels ignore the darkest / brightest 2%
const TEXTURE_GAMMA = 0.8; // < 1 lifts the skin's mid-tones
const TEXTURE_CURVE = 0.6; // S-curve after levels: separates eyes, brows and beard from skin
const ROLL_ROOM = 0.08; // extra width kept free for the roll, in head heights

// Calibrated for the current operator-head.glb, in the model's own space (glTF units, before
// the auto-orientation; it already faces +Z with +Y up).
export const EYE_L = new THREE.Vector3(0.105, 0.1, 0.25); // the operator's left eye (screen right)
export const EYE_R = new THREE.Vector3(-0.055, 0.1, 0.25);
export const SKULL_BASE = new THREE.Vector3(0.028, -0.2, -0.08); // head pivot: top of the neck
export const NECK_BASE = 0.0; // of the height from the bottom: below this the neck stays still...
export const CHIN_HEIGHT = 0.06; // ...above this the head turns fully (the neck twists in between)

// Ambient occlusion, worked out once at load: rays marched through a voxel copy of the surface.
const AO_RAYS = 8;
const AO_DISTANCE = 0.35; // head units (the head is 2 tall)
const AO_GRID = 80; // voxels over the head's height
const AO_FILL = 160000; // surface samples that fill the voxels
// ------------------------------------------------------------------------------------------

/**
 * Glyph points, in head units: the head is 2 tall, centred on its bounding box (which is
 * where the placement box centres it).
 */
export type HeadPoints = {
  count: number;
  pos: Float32Array;
  normal: Float32Array;
  shade: Float32Array; // texture brightness (0..1), ambient occlusion (1 = open)
  pivot: THREE.Vector3; // the head turns about this
  neck: [number, number]; // y: the rig ramps from still (first) to fully turning (second)
  eyes: [THREE.Vector3, THREE.Vector3] | null; // left, right; null = no catchlights
  aspect: number; // width / height the head needs on screen, turns included
  turn: number; // share of the full turn it can take (a flat relief can't turn far)
  depthGeometry: THREE.BufferGeometry | null; // the surface, for hiding glyphs behind it
};

/** Start fetching the model early (the boot sequence covers the load). */
export function preloadHead() {
  useGLTF.preload(HEAD_GLB, DRACO_PATH);
}

/** A sampler with a seeded random generator, so the glyphs land in the same places every load. */
function seededSampler(geometry: THREE.BufferGeometry, rand: () => number, weight?: string) {
  // setRandomGenerator exists in three, but is missing from its typings.
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geometry)) as MeshSurfaceSampler & {
    setRandomGenerator(fn: () => number): MeshSurfaceSampler;
  };
  if (weight) sampler.setWeightAttribute(weight);
  sampler.setRandomGenerator(rand);
  return sampler.build();
}

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

/** Brightness of the base colour texture at uv (glTF uv: origin top left). */
function textureReader(map: THREE.Texture | null) {
  const image = map?.image as CanvasImageSource & { width: number; height: number } | undefined;
  if (!image || !image.width) return () => 0.5;
  const w = Math.min(1024, image.width);
  const h = Math.round((w * image.height) / image.width);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const flip = map!.flipY;
  return (uv: THREE.Vector2) => {
    const x = Math.min(w - 1, Math.max(0, Math.floor((uv.x - Math.floor(uv.x)) * w)));
    const v = uv.y - Math.floor(uv.y);
    const y = Math.min(h - 1, Math.max(0, Math.floor((flip ? 1 - v : v) * h)));
    const i = (y * w + x) * 4;
    return (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
  };
}

function percentile(values: Float32Array, p: number) {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
}

/**
 * Which way is up and which way the face looks. Up is the longest axis, pointing away from a
 * long thin tail (neck, shoulders) or else up from the skin (the hair is on top). Front is the
 * deeper of the other two (a head is longer front to back than across), pointing to where the
 * skin is (the hair is at the back) and to where the chin juts out at the bottom.
 * Weak evidence keeps the glTF convention (+Y up, +Z front).
 */
function detectOrientation(sampler: MeshSurfaceSampler, read: (uv: THREE.Vector2) => number) {
  const n = 4000;
  const p = new THREE.Vector3();
  const uv = new THREE.Vector2();
  const pts: number[][] = [];
  const lum: number[] = [];
  for (let i = 0; i < n; i++) {
    sampler.sample(p, undefined, undefined, uv);
    pts.push(p.toArray());
    lum.push(read(uv));
  }
  const mean = [0, 1, 2].map((k) => pts.reduce((s, q) => s + q[k], 0) / n);
  const stats = [0, 1, 2].map((k) => {
    let m2 = 0, m3 = 0, lw = 0, lm = 0;
    pts.forEach((q, i) => {
      const d = q[k] - mean[k];
      m2 += d * d;
      m3 += d * d * d;
      lw += lum[i];
      lm += lum[i] * d;
    });
    const sd = Math.sqrt(m2 / n);
    return { sd, skew: m3 / n / Math.max(sd ** 3, 1e-9), bright: lm / Math.max(lw, 1e-9) / Math.max(sd, 1e-9) };
  });
  const sign = (cue: number, weak = 0.05) => (Math.abs(cue) > weak ? Math.sign(cue) : 0);
  const up = [0, 1, 2].sort((a, b) => stats[b].sd - stats[a].sd)[0];
  const [a, b] = [0, 1, 2].filter((k) => k !== up);
  const front = stats[a].sd > stats[b].sd ? a : b;
  const upSign = sign(-stats[up].skew) || sign(-stats[up].bright) || 1;

  // The chin: the bottom 15% of the head sits forward of the rest.
  const lo = Math.min(...pts.map((q) => q[up] * upSign));
  const hi = Math.max(...pts.map((q) => q[up] * upSign));
  const bottom = pts.filter((q) => q[up] * upSign < lo + 0.15 * (hi - lo));
  const chin = bottom.length ? (bottom.reduce((s, q) => s + q[front], 0) / bottom.length - mean[front]) / stats[front].sd : 0;
  const frontSign = sign(stats[front].bright + chin) || 1;

  const upDir = AXES[up].clone().multiplyScalar(upSign);
  const frontDir = AXES[front].clone().multiplyScalar(frontSign);
  // Rotate so that up → +Y and front → +Z (towards the camera).
  const side = new THREE.Vector3().crossVectors(upDir, frontDir);
  const from = new THREE.Matrix4().makeBasis(side, upDir, frontDir);
  return from.transpose(); // orthonormal: the inverse is the transpose
}

/**
 * Ambient occlusion per point: AO_RAYS rays over the hemisphere around the normal, marched
 * through a voxel copy of the surface. 1 = open, 0 = fully enclosed (eye sockets, under the
 * nose and jaw).
 */
function ambientOcclusion(sampler: MeshSurfaceSampler, pos: Float32Array, normal: Float32Array, rand: () => number) {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  const fill: number[] = [];
  for (let i = 0; i < AO_FILL; i++) {
    sampler.sample(p);
    fill.push(p.x, p.y, p.z);
    box.expandByPoint(p);
  }
  const size = 2 / AO_GRID;
  box.expandByScalar(size * 2);
  const dims = box.getSize(new THREE.Vector3()).divideScalar(size).ceil();
  const [nx, ny, nz] = [dims.x, dims.y, dims.z];
  const solid = new Uint8Array(nx * ny * nz);
  const cell = (x: number, y: number, z: number) => {
    const i = Math.floor((x - box.min.x) / size);
    const j = Math.floor((y - box.min.y) / size);
    const k = Math.floor((z - box.min.z) / size);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return -1;
    return (k * ny + j) * nx + i;
  };
  for (let i = 0; i < fill.length; i += 3) solid[cell(fill[i], fill[i + 1], fill[i + 2])] = 1;

  const count = pos.length / 3;
  const ao = new Float32Array(count);
  const n = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const step = size * 0.5;
  for (let i = 0; i < count; i++) {
    n.fromArray(normal, i * 3);
    t1.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
    t2.crossVectors(n, t1);
    const spin = rand() * Math.PI * 2;
    let open = 0;
    for (let r = 0; r < AO_RAYS; r++) {
      // Cosine-weighted directions, evenly spread around the normal.
      const u = (r + rand()) / AO_RAYS;
      const phi = spin + r * 2.39996;
      const sinT = Math.sqrt(u);
      dir.copy(n).multiplyScalar(Math.sqrt(1 - u));
      dir.addScaledVector(t1, Math.cos(phi) * sinT).addScaledVector(t2, Math.sin(phi) * sinT);
      let hit = false;
      for (let d = size * 1.6; d < AO_DISTANCE; d += step) {
        const c = cell(pos[i * 3] + dir.x * d, pos[i * 3 + 1] + dir.y * d, pos[i * 3 + 2] + dir.z * d);
        if (c < 0) break;
        if (solid[c]) {
          hit = true;
          break;
        }
      }
      if (!hit) open++;
    }
    ao[i] = open / AO_RAYS;
  }
  return ao;
}

/** The model's largest mesh, turned to face the camera, sampled into count glyph points. */
export function buildModelHead(scene: THREE.Object3D, count: number): HeadPoints | null {
  let source: THREE.Mesh | null = null;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const size = mesh.geometry.getAttribute("position")?.count ?? 0;
    if (!source || size > source.geometry.getAttribute("position").count) source = mesh;
  });
  if (!source) return null;
  const mesh: THREE.Mesh = source;
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
  const read = textureReader(material.map ?? null);

  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrixWorld);
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  const rand = mulberry32(11);
  const orient = detectOrientation(seededSampler(geometry, rand), read);
  geometry.applyMatrix4(orient);

  // Head units: 2 tall, centred on the bounding box.
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const centre = box.getCenter(new THREE.Vector3());
  const height = box.max.y - box.min.y;
  const toHead = new THREE.Matrix4()
    .makeScale(2 / height, 2 / height, 2 / height)
    .multiply(new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z))
    .multiply(orient)
    .multiply(mesh.matrixWorld);
  geometry.translate(-centre.x, -centre.y, -centre.z);
  geometry.scale(2 / height, 2 / height, 2 / height);
  const local = (v: THREE.Vector3) => v.clone().applyMatrix4(toHead);

  // More glyphs on the face than on the back of the head.
  const normalAttr = geometry.getAttribute("normal");
  const weight = new Float32Array(normalAttr.count);
  for (let i = 0; i < normalAttr.count; i++) {
    weight[i] = THREE.MathUtils.lerp(BACK_DENSITY, 1, THREE.MathUtils.smoothstep(normalAttr.getZ(i), -0.3, 0.6));
  }
  geometry.setAttribute("weight", new THREE.BufferAttribute(weight, 1));
  const sampler = seededSampler(geometry, rand, "weight");

  const pos = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const shade = new Float32Array(count * 2);
  const raw = new Float32Array(count);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const uv = new THREE.Vector2();
  for (let i = 0; i < count; i++) {
    sampler.sample(p, n, undefined, uv);
    raw[i] = read(uv);
    p.toArray(pos, i * 3);
    n.toArray(normal, i * 3);
  }

  const lo = percentile(raw, LEVELS_CLIP);
  const hi = percentile(raw, 1 - LEVELS_CLIP);
  const ao = ambientOcclusion(seededSampler(geometry, rand), pos, normal, rand);
  for (let i = 0; i < count; i++) {
    const t = Math.pow(Math.min(1, Math.max(0, (raw[i] - lo) / Math.max(hi - lo, 1e-3))), TEXTURE_GAMMA);
    shade[i * 2] = t + (t * t * (3 - 2 * t) - t) * TEXTURE_CURVE;
    shade[i * 2 + 1] = ao[i];
  }

  // Room to turn: the widest reach around the pivot's vertical axis.
  const pivot = local(SKULL_BASE);
  let radius = 0;
  for (let i = 0; i < count; i++) radius = Math.max(radius, Math.hypot(pos[i * 3] - pivot.x, pos[i * 3 + 2] - pivot.z));

  geometry.deleteAttribute("weight");
  geometry.deleteAttribute("uv");
  return {
    count,
    pos,
    normal,
    shade,
    pivot,
    neck: [-1 + 2 * NECK_BASE, -1 + 2 * CHIN_HEIGHT],
    eyes: [local(EYE_L), local(EYE_R)],
    aspect: radius + ROLL_ROOM, // (2 × radius + room) / 2 tall
    turn: 1,
    depthGeometry: geometry,
  };
}
