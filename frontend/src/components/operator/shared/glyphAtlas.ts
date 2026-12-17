import * as THREE from "three";

// Half-width katakana (U+FF66–U+FF9D), digits, and a few symbols.
export const GLYPHS = [
  ...Array.from({ length: 0xff9d - 0xff66 + 1 }, (_, i) => String.fromCharCode(0xff66 + i)),
  ..."0123456789",
  ...":.=*+<>|",
];
export const ATLAS_COLS = 10;
export const ATLAS_ROWS = Math.ceil(GLYPHS.length / ATLAS_COLS);
const ATLAS_SLOT = 64; // px per glyph in the atlas

function createGlyphAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLS * ATLAS_SLOT;
  canvas.height = ATLAS_ROWS * ATLAS_SLOT;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.font = `bold ${Math.round(ATLAS_SLOT * 0.8)}px "MS Gothic", "Noto Sans Mono CJK JP", "Osaka-Mono", ui-monospace, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  GLYPHS.forEach((glyph, i) => {
    const x = ((i % ATLAS_COLS) + 0.5) * ATLAS_SLOT;
    const y = (Math.floor(i / ATLAS_COLS) + 0.5) * ATLAS_SLOT;
    ctx.fillText(glyph, x, y);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.flipY = false; // atlas row 0 = top of canvas = v 0
  return texture;
}

let atlas: THREE.CanvasTexture | null = null;

/** One atlas shared by the hero rain, the dive columns and the shatter. */
export function getGlyphAtlas() {
  atlas ??= createGlyphAtlas();
  return atlas;
}

export function atlasUniforms() {
  return {
    uAtlas: { value: getGlyphAtlas() },
    uAtlasGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) },
    uGlyphCount: { value: GLYPHS.length },
  };
}
