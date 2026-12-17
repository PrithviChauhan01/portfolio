import { computeHead, TEXTURE_READ_WIDTH, type HeadInput } from "./headCompute";

/**
 * Builds the hero head off the main thread: reads the texture's pixels (OffscreenCanvas), then
 * samples the glyph points and their ambient occlusion (headCompute.ts).
 */

export type HeadRequest = {
  id: number;
  count: number;
  mesh: Omit<HeadInput, "texture">;
  image: ImageBitmap | null; // the base colour texture
  flipY: boolean;
};

// The worker's global scope, typed locally (the project's TS lib is the DOM one).
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<HeadRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

/** RGBA pixels of the texture, downsized to at most TEXTURE_READ_WIDTH wide (as before). */
function readPixels(image: ImageBitmap, flipY: boolean): HeadInput["texture"] {
  const w = Math.min(TEXTURE_READ_WIDTH, image.width);
  const h = Math.round((w * image.height) / image.width);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, w, h);
  image.close();
  return { data: ctx.getImageData(0, 0, w, h).data, w, h, flipY };
}

scope.onmessage = (e: MessageEvent<HeadRequest>) => {
  const { id, count, mesh, image, flipY } = e.data;
  try {
    const started = performance.now();
    const texture = image && image.width ? readPixels(image, flipY) : null;
    const head = computeHead({ ...mesh, texture }, count);
    const ms = performance.now() - started;
    const transfer: Transferable[] = [head.pos.buffer, head.normal.buffer, head.shade.buffer, head.depth.position.buffer, head.depth.normal.buffer];
    if (head.depth.index) transfer.push(head.depth.index.buffer);
    scope.postMessage({ id, head, ms }, transfer);
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
