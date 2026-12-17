import { rainCommon } from "../shared/glsl";

/**
 * The neck rig, shared by the glyphs, the catchlights and the depth pass. Nothing rotates the
 * mesh as a whole: each point turns about the skull base by a share of the head's rotation,
 * from none at the bottom of the neck to all of it above the chin.
 */
const headRig = /* glsl */ `
  uniform vec3 uRot;    // head pitch, yaw, roll (radians, three.js order YXZ)
  uniform vec3 uShift;  // head translation (head units): chin tuck, breathing
  uniform vec3 uPivot;  // skull base, head units
  uniform vec2 uNeck;   // rig ramp: still at y = x, fully turning from y = y

  mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
  mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
  mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

  vec3 rig(vec3 p, out mat3 R) {
    float w = smoothstep(uNeck.x, uNeck.y, p.y);
    vec3 a = uRot * w;
    R = rotY(a.y) * rotX(a.x) * rotZ(a.z);
    return uPivot + R * (p - uPivot) + uShift * w;
  }
`;

/**
 * One instance per glyph point on the head's surface. Lighting, streams, glyph choice,
 * visibility, assembly and break-up are worked out per instance here; the fragment shader draws
 * the glyph and its halo.
 */
export const headVertexShader = /* glsl */ `
  attribute vec3 aPos;    // rest pose, head units (the head is 2 tall, centred)
  attribute vec3 aNormal;
  attribute vec2 aShade;  // texture brightness, ambient occlusion (1 = open)
  attribute vec2 aRand;

  uniform float uTime;          // stream clock (frozen for reduced motion)
  uniform float uStatic;        // 1 = reduced motion: no streams, no falling
  uniform vec2 uCell;           // glyph cell (w, h) in head units: the stream grid
  uniform vec2 uTrail;          // drop trail length range, rows
  uniform vec2 uSpeed;          // drop speed range, rows per second
  uniform float uFloor;         // texture brightness never drops below this
  uniform float uStreamBase;    // brightness between drops, as a share of full
  uniform vec3 uKeyLight;       // towards the key light (fixed in the world)
  uniform vec2 uLight;          // ambient, key light strength
  uniform float uAO;            // how much the ambient occlusion darkens
  uniform float uRim;           // silhouette and turning-edge glow
  uniform float uRimPower;
  uniform vec2 uBackCut;        // facing (dot of normal and view) over which glyphs fade in
  uniform float uNeckFade;      // fade over this share of the height, at the bottom
  uniform float uDepthBias;     // view units: glyphs sit this far in front of the surface
  uniform float uGlyphCount;
  uniform vec2 uCellView;       // glyph cell (w, h) in view units
  uniform float uQuadScale;     // the quad is this much larger than the cell, for the halo
  uniform float uScreenH;       // screen height in view units at the head
  uniform float uAssemble;      // seconds since the head started assembling
  uniform float uAssembleSpread;
  uniform float uAssembleFall;
  uniform float uWarp;          // hero → Construct progress
  uniform vec3 uBreak;          // break-up: start range (x..y) and end, in warp progress

  varying vec2 vUv;
  varying float vBright;
  varying float vGlyph;
  varying float vAlpha;

  ${headRig}

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // A drop running down one column: 1 at its head, fading along the trail, 0 elsewhere.
  float drop(float col, float row, float rows, float seed, out float isHead) {
    float trail = mix(uTrail.x, uTrail.y, hash(vec2(col, 2.0 + seed)));
    float speed = mix(uSpeed.x, uSpeed.y, hash(vec2(col, 5.0 + seed)));
    float span = rows + trail + 10.0 * hash(vec2(col, 9.0 + seed));
    float head = mod(uTime * speed + hash(vec2(col, 13.0 + seed)) * span, span);
    float d = floor(head) - row;
    float inDrop = step(0.0, d) * step(d, trail);
    isHead = inDrop * (1.0 - step(0.5, d));
    float t = clamp(d / trail, 0.0, 1.0);
    return inDrop * pow(1.0 - t, 1.5);
  }

  void main() {
    mat3 R;
    vec3 p = rig(aPos, R);

    // Streams fall straight down the screen: a world grid the turning surface moves through.
    float col = floor(p.x / uCell.x);
    float row = floor((1.2 - p.y) / uCell.y);
    float rows = 2.4 / uCell.y;
    float head1, head2;
    float trail = max(drop(col, row, rows, 0.0, head1), drop(col, row, rows, 31.0, head2));
    trail = mix(trail, 0.5, uStatic);
    float isHead = max(head1, head2) * (1.0 - uStatic);

    // Lighting fixed in the world, so the shading slides across the face as it turns: a key
    // light front-left, ambient occlusion in the features, and a rim on the silhouette.
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * (R * aNormal));
    float facing = dot(n, normalize(-mv.xyz));
    float lambert = max(dot(n, uKeyLight), 0.0);
    float rim = pow(1.0 - clamp(facing, 0.0, 1.0), uRimPower);
    float ao = mix(1.0, aShade.y, uAO);

    // Brightness = lighting x texture x trail; the rim glows on dark hair too; drop heads go white.
    float tex = mix(uFloor, 1.0, aShade.x);
    float flow = mix(uStreamBase, 1.0, trail);
    float b = (uLight.x + uLight.y * lambert) * ao * tex * flow;
    b += uRim * rim * sqrt(ao) * mix(0.35, 1.0, tex) * mix(0.6, 1.0, trail);
    b += isHead * 0.5 * (0.4 + lambert) * ao;
    vBright = b;

    // Glyphs change slowly, like the rain (fast at a drop's head).
    float rate = mix(mix(0.4, 2.0, aRand.x), 12.0, isHead);
    float tick = floor(uTime * rate + aRand.y * 10.0);
    vGlyph = floor(hash(vec2(aRand.x * 1013.0 + aRand.y * 71.0, tick)) * uGlyphCount);

    // Solid, not a see-through cloud: surfaces turned away are hidden. The neck's cut edge fades.
    float visible = smoothstep(uBackCut.x, uBackCut.y, facing);
    visible *= smoothstep(-1.0, -1.0 + uNeckFade * 2.0, aPos.y);

    // Assembly: every glyph falls into place, staggered.
    float arrive = clamp((uAssemble - aRand.x * uAssembleSpread) / uAssembleFall, 0.0, 1.0);
    mv.y += pow(1.0 - arrive, 3.0) * uScreenH * mix(0.3, 0.8, aRand.y);

    // Break-up: a pure function of the warp, like the name, so scrolling back reassembles it.
    float start = mix(uBreak.x, uBreak.y, aRand.y);
    float local = clamp((uWarp - start) / (uBreak.z - start), 0.0, 1.0);
    mv.y -= pow(local, 1.7) * mix(0.6, 1.5, aRand.x) * uScreenH * (1.0 - uStatic);
    vAlpha = visible * smoothstep(0.0, 0.4, arrive) * (1.0 - smoothstep(0.7, 1.0, local));

    if (vAlpha <= 0.002) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // off screen: costs nothing
      return;
    }

    // Glyphs face the camera and stay upright, so they stay crisp as the head turns.
    mv.z += uDepthBias;
    mv.xy += position.xy * uCellView * uQuadScale;
    vUv = uv;
    gl_Position = projectionMatrix * mv;
    // Glyphs in flight are never hidden by the surface; settled ones are.
    float flying = max(1.0 - arrive, step(0.0001, local));
    gl_Position.z = mix(gl_Position.z, -0.999 * gl_Position.w, flying);
  }
`;

/**
 * The catchlights: a few bright glyphs per eye, moving with the gaze (eye-in-head angles) and
 * dimming when the eyes blink.
 */
export const eyeVertexShader = /* glsl */ `
  attribute vec3 aEye;     // eye centre, head units
  attribute vec3 aSpot;    // offset in glyph cells (x, y), brightness

  uniform vec2 uGaze;           // eye-in-head yaw, pitch (radians)
  uniform float uEyeRadius;     // how far the catchlight travels, head units
  uniform float uOpen;          // 1 = open, 0 = mid-blink
  uniform float uEyeAlpha;      // assembled, not broken up
  uniform float uBright;
  uniform vec2 uBackCut;
  uniform float uDepthBias;
  uniform float uTime;
  uniform float uGlyphCount;
  uniform vec2 uCellView;
  uniform float uQuadScale;

  varying vec2 vUv;
  varying float vBright;
  varying float vGlyph;
  varying float vAlpha;

  ${headRig}

  void main() {
    vec3 eye = aEye + vec3(sin(uGaze.x), -sin(uGaze.y), 0.0) * uEyeRadius;
    mat3 R;
    vec3 p = rig(eye, R);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * (R * vec3(0.0, 0.0, 1.0)));
    float facing = dot(n, normalize(-mv.xyz));

    vBright = uBright * aSpot.z;
    vGlyph = floor(fract(sin(dot(aEye.xy + aSpot.xy, vec2(12.9898, 78.233)) + floor(uTime * 0.7)) * 43758.5453) * uGlyphCount);
    vAlpha = uEyeAlpha * uOpen * smoothstep(uBackCut.x, uBackCut.y + 0.15, facing);
    if (vAlpha <= 0.002) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    mv.z += uDepthBias;
    mv.xy += (aSpot.xy + position.xy * uQuadScale) * uCellView;
    vUv = uv;
    gl_Position = projectionMatrix * mv;
  }
`;

/** The surface, rigged like the glyphs, written to the depth buffer only. */
export const depthVertexShader = /* glsl */ `
  ${headRig}

  void main() {
    mat3 R;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(rig(position, R), 1.0);
  }
`;

export const depthFragmentShader = /* glsl */ `
  void main() {
    gl_FragColor = vec4(0.0);
  }
`;

export const headFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uQuadScale;
  uniform float uBloom;         // halo strength on bright glyphs (0 = none)
  uniform float uCellAspect;    // cell width / height
  uniform vec2 uGlyphFill;

  varying vec2 vUv;
  varying float vBright;
  varying float vGlyph;
  varying float vAlpha;

  ${rainCommon}

  const float KATAKANA_COUNT = 56.0;

  void main() {
    vec2 q = (vUv - 0.5) * uQuadScale; // the glyph cell is -0.5..0.5

    float glyphA = 0.0;
    if (max(abs(q.x), abs(q.y)) < 0.5) {
      vec2 local = vec2(q.x + 0.5, 0.5 - q.y);
      local = 0.5 + (local - 0.5) * uGlyphFill;
      float glyph = floor(vGlyph + 0.5);
      if (glyph < KATAKANA_COUNT) local.x = 1.0 - local.x;
      glyphA = glyphAlpha(glyph, local);
    }

    // Deep green shadows, #3dff7a midtones, near-white highlights.
    float b = vBright;
    vec3 color = mix(DARK, BRIGHT, smoothstep(0.05, 0.55, b));
    color = mix(color, HEAD, smoothstep(0.75, 1.15, b));
    color *= mix(0.45, 1.0, smoothstep(0.0, 0.4, b));

    // Light bloom: a soft round halo around bright glyphs only.
    vec2 h = q * vec2(uCellAspect, 1.0);
    float halo = uBloom * smoothstep(0.65, 1.1, b) * exp(-dot(h, h) * 6.0);

    float light = (glyphA + halo) * vAlpha;
    if (light <= 0.001) discard; // empty: keeps the depth test cheap
    // Premultiplied, added on top: the canvas stays transparent between glyphs.
    gl_FragColor = vec4(color * light, min(1.0, glyphA * 0.85 + halo * 0.3) * vAlpha);
  }
`;
