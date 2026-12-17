/** GLSL shared by every rain shader: palette, hash, trail colour, atlas lookup. */
export const rainCommon = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec2 uAtlasGrid;    // atlas columns, rows
  uniform float uGlyphCount;

  const vec3 HEAD = vec3(0.847, 1.0, 0.894);    // #d8ffe4
  const vec3 BRIGHT = vec3(0.239, 1.0, 0.478);  // #3dff7a
  const vec3 DARK = vec3(0.02, 0.2, 0.07);

  // Dave Hoskins' hash without sine: stable on mobile GPUs.
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // t = 0 just behind the head, 1 at the end of the trail.
  vec3 rainColor(float t, float isHead) {
    vec3 trail = mix(BRIGHT, DARK, smoothstep(0.0, 0.7, t)) * (1.0 - smoothstep(0.55, 1.0, t));
    return mix(trail, HEAD, isHead);
  }

  // local: 0..1 inside the cell, y pointing down.
  float glyphAlpha(float glyph, vec2 local) {
    vec2 slot = vec2(floor(mod(glyph + 0.5, uAtlasGrid.x)), floor(glyph / uAtlasGrid.x));
    return texture2D(uAtlas, (slot + local) / uAtlasGrid).a;
  }
`;
