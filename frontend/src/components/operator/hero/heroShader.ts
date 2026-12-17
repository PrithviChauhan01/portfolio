import { rainCommon } from "../shared/glsl";

export const heroVertexShader = /* glsl */ `
  void main() {
    // Plane is 2x2, so its positions are already clip space: full screen.
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const heroFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec2 uResolution;     // device px
  uniform vec2 uCellSize;       // front layer cell (w, h), device px
  uniform float uBackScale;     // back layer cell size relative to the front
  uniform float uBackBrightness;
  uniform float uOpacity;       // fades the hero in over the dive
  uniform float uDim;           // overall brightness (playground: dimmed); burst columns ignore it
  uniform float uFull;          // 0..1, full-screen rain (0 past the Construct, until contact)
  uniform float uTrailScale;    // warp: trails stretch
  uniform float uStreak;        // warp: 0..1, glyphs become white vertical light lines
  uniform float uBlur;          // 0 on low-end devices: keep glyphs, skip the light lines
  uniform float uEdge;          // 0..1, calm mode: rain only at the left/right edges
  uniform float uEdgeWidth;     // fraction of the width on each side
  uniform float uEdgeBrightness;

  // One texel per column: r = head row, g = trail length (rows), b = speed (CPU only),
  // a = burst brightness (overrides uDim while > 0).
  // Row 0 = front layer, row 1 = back layer. Written by the CPU every frame.
  uniform sampler2D uColumns;
  uniform float uColumnsWidth;

  uniform vec2 uPointer;        // device px, y down
  uniform float uLens;          // 0..1, 0 on touch devices
  uniform float uLensRadius;    // device px
  uniform float uLensBrighten;
  uniform float uHeads;         // 1 = near-white drop heads, 0 = heads the trail's green (playground)

  ${rainCommon}

  const float KATAKANA_COUNT = 56.0;  // first 56 atlas glyphs: mirrored, like the film
  const float GLYPH_FILL_X = 0.62;    // = cell aspect: narrow cells show the middle of the slot
  const float GLYPH_FILL_Y = 0.86;    // < 1 crops slot padding, so glyphs stack tightly

  vec3 streamColor(float d, float trail) {
    float t = d / trail;
    // Near-white head, a bright green neck, then a smooth fade through dark green to pure black.
    // Warp: the trail holds its brightness further back, so whole columns turn to light.
    vec3 body = mix(BRIGHT, DARK, smoothstep(0.08, 0.85, t) * (1.0 - uStreak))
              * pow(1.0 - t, mix(1.6, 0.35, uStreak));
    vec3 head = mix(BRIGHT, HEAD, uHeads);
    vec3 neck = mix(head, BRIGHT, 0.55);
    return d < 0.5 ? head : (d < 1.5 ? neck : body);
  }

  vec3 rainLayer(vec2 px, vec2 cell, float layerRow, float seedOffset) {
    vec2 id = floor(px / cell);
    vec2 local = fract(px / cell);

    vec4 column = texture2D(uColumns, vec2((id.x + 0.5) / uColumnsWidth, layerRow));
    float d = floor(column.r) - id.y; // rows behind the head
    float trail = column.g * uTrailScale;
    if (d < 0.0 || d > trail) return vec3(0.0); // no drop here: black is black

    float isHead = 1.0 - step(0.5, d);
    float rate = mix(mix(0.4, 2.2, hash12(id + seedOffset)), 12.0, isHead);
    float tick = floor(uTime * rate + hash12(id.yx + seedOffset) * 10.0);
    float glyph = floor(hash12(vec2(id.x * 157.0 + id.y + seedOffset, tick)) * uGlyphCount);

    // Warp: a vertical bar down the middle of every cell joins up into continuous light lines,
    // widening until it fills the cell, so neighbouring columns merge into solid light.
    float halfWidth = mix(0.05, 0.55, pow(uStreak, 1.4));
    float line = 1.0 - smoothstep(halfWidth, halfWidth + 0.12, abs(local.x - 0.5));

    local = 0.5 + (local - 0.5) * vec2(GLYPH_FILL_X, GLYPH_FILL_Y);
    if (glyph < KATAKANA_COUNT) local.x = 1.0 - local.x;

    float alpha = glyphAlpha(glyph, local);
    alpha = mix(alpha, max(alpha * 0.5, line), uStreak * uBlur);
    return streamColor(d, trail) * alpha * max(uDim, column.a);
  }

  void main() {
    vec2 px = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);

    vec3 front = rainLayer(px, uCellSize, 0.25, 3.0);
    // Low-tier phones and tablets turn the back layer off (brightness 0): skip it entirely.
    vec3 back = uBackBrightness > 0.0 ? rainLayer(px, uCellSize * uBackScale, 0.75, 17.0) * uBackBrightness : vec3(0.0);
    // Normally the brighter layer wins; in the warp the layers add, so light builds up.
    vec3 color = mix(max(front, back), front + back, uStreak);

    // Pointer lens: glyphs brighten slightly under the cursor (the slow-down happens on the CPU).
    float lens = uLens * (1.0 - smoothstep(0.0, uLensRadius, distance(px, uPointer)));
    color *= 1.0 + lens * uLensBrighten;

    // Warp: streaks run brighter and whiter (the background between them stays black).
    float peak = max(color.r, max(color.g, color.b));
    color = min(mix(color, vec3(peak), uStreak * 0.85) * (1.0 + uStreak * 1.4), vec3(1.0));

    // Full-screen rain, or (calm mode) only a faint strip at each edge.
    float edgeDistance = min(px.x, uResolution.x - px.x) / uResolution.x;
    float edgeMask = 1.0 - smoothstep(uEdgeWidth * 0.35, uEdgeWidth, edgeDistance);
    color *= max(uFull, uEdge * edgeMask * uEdgeBrightness);

    gl_FragColor = vec4(color, uOpacity);
  }
`;
