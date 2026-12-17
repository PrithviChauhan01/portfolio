import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { computeHead, TEXTURE_READ_WIDTH, type HeadData, type HeadInput } from "./headCompute";
import type { HeadRequest } from "./headWorker";

/**
 * The hero head, from public/operator-head.glb (Draco, textured): turned to face the camera,
 * then sampled into glyph points over its surface, each with its texture brightness and ambient
 * occlusion. The mesh itself is only ever drawn into the depth buffer, so glyphs behind the face
 * are hidden.
 *
 * The sampling and ambient occlusion (headCompute.ts) take hundreds of milliseconds, so they run
 * in a Web Worker (headWorker.ts); the main thread only copies the mesh out and builds the
 * result. Browsers without module workers or OffscreenCanvas run the same code in place.
 */

// --- Tuning -------------------------------------------------------------------------------
export const HEAD_GLB = "/operator-head.glb";
export const DRACO_PATH = "/draco/"; // decoder, copied from three/examples/jsm/libs/draco/gltf
// Calibration (eyes, pivot, neck) and the sampling settings live in headCompute.ts.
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

/** An attribute as a fresh, plain Float32Array (handles interleaved and normalized data). */
function plain(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined) {
  if (!attr) return null;
  const out = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) {
    for (let k = 0; k < attr.itemSize; k++) out[i * attr.itemSize + k] = attr.getComponent(i, k);
  }
  return out;
}

/** The model's largest mesh as plain arrays, plus its base colour texture. */
function extractMesh(scene: THREE.Object3D) {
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
  const geometry = mesh.geometry;
  const index = geometry.getIndex();
  const data: Omit<HeadInput, "texture"> = {
    position: plain(geometry.getAttribute("position"))!,
    normal: plain(geometry.getAttribute("normal")),
    uv: plain(geometry.getAttribute("uv")),
    index: index ? (index.array.slice() as Uint32Array | Uint16Array) : null,
    matrixWorld: mesh.matrixWorld.toArray(),
  };
  return { data, map: material.map ?? null };
}

type TextureImage = CanvasImageSource & ImageBitmapSource & { width: number; height: number };

/** The old in-place texture read (main thread), for the fallback path. */
function readPixelsHere(map: THREE.Texture | null): HeadInput["texture"] {
  const image = map?.image as TextureImage | undefined;
  if (!image || !image.width) return null;
  const w = Math.min(TEXTURE_READ_WIDTH, image.width);
  const h = Math.round((w * image.height) / image.width);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, w, h);
  return { data: ctx.getImageData(0, 0, w, h).data, w, h, flipY: map!.flipY };
}

let worker: Worker | null = null;
let nextId = 0;

/** Runs the build in the worker; rejects if workers (or OffscreenCanvas in them) are missing. */
async function computeInWorker(data: Omit<HeadInput, "texture">, map: THREE.Texture | null, count: number) {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") throw new Error("no worker");
  const image = map?.image as TextureImage | undefined;
  // A copy of the texture for the worker; decoding and copying it happen off the main thread.
  const bitmap = image && image.width ? await createImageBitmap(image) : null;
  worker ??= new Worker(new URL("./headWorker.ts", import.meta.url), { type: "module" });
  const w = worker;
  const id = ++nextId;
  return new Promise<HeadData>((resolve, reject) => {
    const onMessage = (e: MessageEvent<{ id: number; head?: HeadData; error?: string; ms?: number }>) => {
      if (e.data.id !== id) return;
      cleanup();
      if (e.data.head) {
        // Performance trace: the build's cost, now spent off the main thread.
        performance.measure?.("head-build (worker)", { start: performance.now() - (e.data.ms ?? 0), end: performance.now() });
        resolve(e.data.head);
      } else reject(new Error(e.data.error));
    };
    const onError = (e: ErrorEvent) => {
      cleanup();
      worker = null;
      w.terminate();
      reject(e.error ?? new Error(e.message));
    };
    const cleanup = () => {
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onError);
    };
    w.addEventListener("message", onMessage);
    w.addEventListener("error", onError);
    const request: HeadRequest = { id, count, mesh: data, image: bitmap, flipY: map?.flipY ?? false };
    const transfer: Transferable[] = [data.position.buffer];
    if (data.normal) transfer.push(data.normal.buffer);
    if (data.uv) transfer.push(data.uv.buffer);
    if (data.index) transfer.push(data.index.buffer);
    if (bitmap) transfer.push(bitmap);
    w.postMessage(request, transfer);
  });
}

function toHeadPoints(head: HeadData): HeadPoints {
  const depthGeometry = new THREE.BufferGeometry();
  depthGeometry.setAttribute("position", new THREE.BufferAttribute(head.depth.position, 3));
  depthGeometry.setAttribute("normal", new THREE.BufferAttribute(head.depth.normal, 3));
  if (head.depth.index) depthGeometry.setIndex(new THREE.BufferAttribute(head.depth.index, 1));
  return {
    count: head.count,
    pos: head.pos,
    normal: head.normal,
    shade: head.shade,
    pivot: new THREE.Vector3(...head.pivot),
    neck: head.neck,
    eyes: [new THREE.Vector3(...head.eyes[0]), new THREE.Vector3(...head.eyes[1])],
    aspect: head.aspect,
    turn: 1,
    depthGeometry,
  };
}

// One build per point count: replaying the intro or remounting the head reuses it.
const builds = new Map<number, Promise<HeadData | null>>();

/** The model's largest mesh, turned to face the camera, sampled into count glyph points. */
export async function buildModelHead(scene: THREE.Object3D, count: number): Promise<HeadPoints | null> {
  let build = builds.get(count);
  if (!build) {
    build = (async () => {
      const source = extractMesh(scene); // fresh arrays: the worker takes ownership of them
      if (!source) return null;
      try {
        return await computeInWorker(source.data, source.map, count);
      } catch {
        // No worker: the same build, in place (as it always ran before), from a fresh copy.
        const again = extractMesh(scene)!;
        performance.mark?.("head-build-start");
        const head = computeHead({ ...again.data, texture: readPixelsHere(again.map) }, count);
        performance.measure?.("head-build (main thread)", "head-build-start");
        return head;
      }
    })();
    builds.set(count, build);
  }
  const head = await build;
  // Fresh geometry per call: the head disposes its depth geometry when it unmounts.
  return head ? toHeadPoints({ ...head, depth: { ...head.depth } }) : null;
}
