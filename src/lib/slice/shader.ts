/**
 * Draws the slice. Every pixel asks: how old is the wood here? The answer comes from the table that `grow` made,
 * and from the age follow the ring, its line, the pores, the rays and the light.
 * Nothing is a picture, so the wood stays sharp at any size and under the lens.
 */

export const MAX_KNOTS = 48;
export const MAX_CRACKS = 10;
export const MAX_SCARS = 3;

export const vertexShader = `#version 300 es
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

export const fragmentShader = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 result;

uniform vec2 canvas;
uniform float bottom;
uniform float density;
uniform vec2 centre;
uniform float scale;
uniform float turn;
uniform float grown;
uniform vec2 light;
uniform float night;
uniform float shadow;
uniform float ground;
uniform vec4 lens;
uniform float lensOn;
uniform vec2 pick;
uniform float life;
uniform vec4 core;
uniform ivec4 counts;
uniform vec4 knots[${MAX_KNOTS}];
uniform vec4 cracks[${MAX_CRACKS}];
uniform vec3 scars[${MAX_SCARS}];
uniform sampler2D ages;
uniform sampler2D rings;
uniform sampler2D lookup;
uniform sampler2D rayAngles;
uniform sampler2D rayStrength;
uniform sampler2D noise;

const float TAU = 6.28318530718;
const float REACH = 1.6;

const vec3 TAN = vec3(0.890, 0.745, 0.525);
const vec3 HEART = vec3(0.541, 0.239, 0.110);
const vec3 SPRUCE = vec3(0.078, 0.204, 0.165);
const vec3 MOSS = vec3(0.863, 0.902, 0.827);
const vec3 PALE = vec3(0.973, 0.890, 0.741);
const vec3 CHAR = vec3(0.145, 0.058, 0.026);
const vec3 FRESH = vec3(0.335, 0.600, 0.360);

float speck(vec2 at) { return texture(noise, at).r; }

/** Age of the wood, and how fast it changes on the way out. */
vec2 ageAt(vec2 p) {
  ivec2 full = textureSize(ages, 0);
  float a = fract((atan(p.y, p.x) - turn) / TAU) * float(full.y);
  float y = length(p) / REACH * float(full.x - 1);
  int i = int(a);
  int k = clamp(int(y), 0, full.x - 2);
  float fa = a - float(i);
  float fy = y - float(k);
  i = i % full.y;
  int j = (i + 1) % full.y;
  float inner = mix(texelFetch(ages, ivec2(k, i), 0).r, texelFetch(ages, ivec2(k, j), 0).r, fa);
  float outer = mix(texelFetch(ages, ivec2(k + 1, i), 0).r, texelFetch(ages, ivec2(k + 1, j), 0).r, fa);
  return vec2(inner + (outer - inner) * fy, (outer - inner) * float(full.x - 1) / REACH);
}

float barkAt(float a) {
  float plates = speck(vec2(a * 1.0, 0.13)) * 0.62 + speck(vec2(a * 3.0, 0.37)) * 0.30 + speck(vec2(a * 8.0, 0.71)) * 0.08;
  return (0.030 + 0.046 * plates) * (0.4 + 0.6 * grown);
}

vec3 woodAt(float age, float slope, float a, float r, vec2 outwards, vec2 w, float unit, float inLens) {
  int count = counts.x;
  int ring = int(texelFetch(lookup, ivec2(int(clamp(age, 0.0, 0.9999) * 2048.0), 0), 0).r);
  vec4 data = texelFetch(rings, ivec2(ring, 0), 0);
  for (int i = 0; i < 4; i++) {
    if (age >= data.y && ring < count - 1) ring++;
    else if (age < data.x && ring > 0) ring--;
    else break;
    data = texelFetch(rings, ivec2(ring, 0), 0);
  }
  float number = float(ring);
  float wide = data.y - data.x;
  float phase = clamp((age - data.x) / wide, 0.0, 1.0);
  float perPixel = max(1e-6, slope * unit);
  float widePixels = wide / perPixel;

  // The old half of the wood is dark and red, the younger half is light.
  float border = 0.47 + 0.02 * (speck(vec2(a * 1.0, 0.5)) - 0.5) + 0.006 * (speck(vec2(a * 5.0, 0.9)) - 0.5);
  float young = smoothstep(-0.006, 0.006, age - border);
  vec3 early = mix(mix(TAN, HEART, 0.36), mix(TAN, PALE, 0.42), young);
  vec3 late = mix(mix(TAN, HEART, 0.86), mix(TAN, HEART, 0.44), young);
  vec3 line = mix(mix(HEART, CHAR, 0.62), mix(HEART, CHAR, 0.12), young);

  float own = speck(vec2(number * 0.1373, number * 0.0717)) - 0.5;
  float tone = 0.06 + 0.52 * pow(phase, 2.4) + 0.42 * data.z + 0.16 * own + 0.10 * (1.0 - age);
  float fibre = speck(vec2(a * 6.0, r * 0.35 + number * 0.031)) - 0.5;
  float streak = speck(vec2(a * 23.0, r * 0.21)) - 0.5;
  vec3 c = mix(early, late, clamp(tone + 0.16 * fibre + 0.20 * streak, 0.0, 1.0));

  // Pores: small open vessels at the start of every ring.
  float cell = 0.0066;
  float cellPixels = cell / unit;
  float seen = smoothstep(2.4, 5.5, cellPixels) * smoothstep(3.0, 9.0, widePixels);
  if (seen > 0.0) {
    float around = max(6.0, floor(TAU * max(0.03, data.x) / cell));
    float row = floor((age - data.x) / cell);
    float rows = clamp(floor(wide * 0.42 / cell), 1.0, 3.0);
    float shift = speck(vec2(number * 0.173, row * 0.291)) * 7.0;
    float u = a * around + shift;
    vec2 seed = vec2(floor(u) * 0.0157 + number * 0.071, row * 0.137 + number * 0.0391);
    float chance = speck(seed);
    vec2 middle = vec2(0.5 + 0.62 * (speck(seed + 0.31) - 0.5), 0.5 + 0.62 * (speck(seed + 0.67) - 0.5));
    vec2 off = vec2((fract(u) - middle.x) * TAU * r / around, (fract((age - data.x) / cell) - middle.y) * cell / max(0.3, slope));
    float size = speck(seed + 0.53);
    float radius = cell * (0.13 + 0.27 * size * size + 0.06 * chance) * (1.0 - 0.22 * row);
    float inside = (radius - length(off)) / unit;
    float open = smoothstep(-0.7, 0.7, inside) * step(row, rows - 1.0) * step(0.50, chance + 0.16 * (1.0 - row));
    c = mix(c, mix(line, CHAR, 0.25), open * seen * 0.86);
    // Under strong magnification the wall of the vessel catches the light.
    float wall = smoothstep(1.6, 0.4, abs(inside + 1.2)) * step(row, rows - 1.0) * step(0.50, chance + 0.16 * (1.0 - row));
    c = mix(c, PALE, wall * 0.35 * smoothstep(12.0, 26.0, cellPixels));
  }

  // Rays: one for each person, only where that person worked.
  if (counts.w > 0) {
    vec2 near = texelFetch(rayAngles, ivec2(int(a * 2048.0) % 2048, 0), 0).rg;
    float strength = texelFetch(rayStrength, ivec2(ring, int(near.x)), 0).r;
    if (strength > 0.0) {
      float bend = 0.004 * sin(r * 17.0 + near.x * 2.1) + 0.006 * (speck(vec2(r * 0.6, near.x * 0.083)) - 0.5);
      float away = abs(fract(a - near.y + 0.5) - 0.5) * TAU * r;
      away = abs(away + bend * 0.6);
      float thick = 0.0011 + 0.0046 * strength * strength;
      float ray = smoothstep(0.8, -0.8, (away - thick) / unit) * smoothstep(0.0, 0.05, r);
      float thin = min(1.0, thick / unit * 2.0);
      c = mix(c, mix(PALE, TAN, 0.30 * (1.0 - young)), ray * thin * (0.42 + 0.55 * strength));
    }
  }

  // The dark line that ends every ring, cut by hand: it swells, thins out and sometimes the knife slips.
  float cut = speck(vec2(a * 2.0, number * 0.217)) * 0.65 + speck(vec2(a * 9.0, number * 0.419)) * 0.35;
  float weight = density * (0.35 + 1.75 * cut * cut) * mix(1.0, 1.9, inLens) * clamp(widePixels / (3.4 * density), 0.42, 1.0) * (0.9 + 0.5 * data.z);
  float fromEnd = (data.y - age) / perPixel;
  float mark = smoothstep(weight + 0.7, weight - 0.7, fromEnd);
  float readable = smoothstep(1.2, 3.0, widePixels);
  c = mix(c, line, mix(min(0.6, weight / max(1.0, widePixels)), mark, readable) * 0.94);

  // A trace of light on the first wood of the new year.
  c = mix(c, PALE, smoothstep(1.4 * density, 0.0, (age - data.x) / perPixel) * 0.34 * readable * (0.4 + 0.6 * young));

  // Knots
  for (int i = 0; i < counts.y; i++) {
    vec4 knot = knots[i];
    vec2 d = w - knot.xy;
    if (dot(d, d) > knot.z * knot.z * 7.0) continue;
    float shown = smoothstep(0.0, 0.04, grown - knot.w);
    vec2 along = normalize(knot.xy);
    vec2 e = vec2(dot(d, along) * 0.78, dot(d, vec2(-along.y, along.x))) / (knot.z * shown + 1e-5);
    float q = length(e) + 0.16 * (speck(d * 6.0 + knot.xy) - 0.5);
    float soft = unit / knot.z;
    float halo = smoothstep(1.75, 0.95, q);
    c = mix(c, late * 0.82, halo * 0.55 * shown);
    float body = smoothstep(1.0 + soft, 1.0 - soft, q);
    float loops = 0.5 + 0.5 * cos(q * TAU * 3.2);
    vec3 dark = mix(mix(HEART, CHAR, 0.34), CHAR, loops * 0.75);
    dark = mix(dark, CHAR, smoothstep(0.34, 0.1, q));
    c = mix(c, dark, body * shown);
    c = mix(c, CHAR, smoothstep(soft * 2.4, 0.0, abs(q - 1.0)) * 0.8 * shown);
  }

  // Scars: burnt wood that later rings had to grow over.
  for (int i = 0; i < ${MAX_SCARS}; i++) {
    vec3 scar = scars[i];
    if (scar.z <= 0.0) break;
    float side = (fract(a - scar.x / TAU + 0.5) - 0.5) * TAU / scar.z;
    float deep = 0.034 * pow(max(0.0, 1.0 - side * side), 1.7) * (0.75 + 0.5 * speck(vec2(a * 1.0, 0.23)));
    float from = age - scar.y;
    float burnt = step(abs(side), 1.0) * smoothstep(-0.5, 0.5, (from + 0.006 + deep * 0.25) / perPixel) * smoothstep(0.5, -0.5, (from - deep) / perPixel);
    float coal = speck(vec2(a * 31.0, r * 5.0));
    c = mix(c, mix(CHAR, HEART, 0.28 * coal), burnt * 0.96);
  }

  // The pith
  float star = 0.008 + 0.006 * speck(vec2(a * 2.0, 0.2));
  c = mix(c, CHAR, smoothstep(star + unit, star - unit, r) * 0.85);

  // The living layer. While the tree grows, its front is always alive.
  float last = float(ring == count - 1);
  float still = step(0.9995, grown);
  float front = (grown - age) / perPixel;
  float cambium = max(2.6 * density, min(9.0 * density * mix(1.0, 2.0, inLens), 0.011 / unit));
  float alive = mix(1.0, life, still);
  c = mix(c, mix(c, FRESH, 0.80), last * still * alive * 0.9);
  c = mix(c, mix(FRESH, MOSS, 0.16), smoothstep(cambium + 0.8, cambium - 0.8, front) * alive);

  // The ring that is being read
  float chosen = pick.y * smoothstep(0.75, 0.25, abs(number - pick.x));
  float centreOff = abs(age - (data.x + data.y) * 0.5) / perPixel;
  float band = smoothstep(0.8, -0.2, centreOff - max(widePixels * 0.5 - 0.4, 0.9 * density));
  c = mix(c, mix(PALE, vec3(1.0), 0.35) * (0.93 + 0.12 * fibre) - 0.22 * mark * readable, chosen * band * 0.80);
  c *= 1.0 - inLens * pick.y * 0.20 * (1.0 - chosen);
  return c;
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, canvas.y - (gl_FragCoord.y - bottom));
  vec2 at = pixel;
  float zoom = 1.0;
  float inLens = 0.0;
  float rim = 0.0;
  float lensShade = 0.0;
  if (lensOn > 0.0) {
    float radius = lens.z * lensOn;
    vec2 off = pixel - lens.xy;
    float far = length(off);
    float frame = 5.0 * density;
    if (far < radius) {
      float k = far / radius;
      zoom = lens.w / (1.0 + 0.5 * pow(k, 7.0));
      at = lens.xy + off / zoom;
      inLens = 1.0;
    }
    rim = smoothstep(0.7, -0.7, abs(far - radius - frame * 0.5) - frame * 0.5);
    lensShade = smoothstep(1.0, -1.0, length(off + light * 13.0 * density) - radius - frame) * (1.0 - inLens);
  }

  vec2 p = (at - centre) / scale;
  float unit = 1.0 / (scale * zoom);
  if (core.w > 0.0) {
    // A core: a thin rod drilled out of the tree, laid down from the middle to the bark.
    float angle = core.x + turn + (at.y - canvas.y * 0.5) * core.y;
    float r = (at.x - core.z) / core.w;
    p = max(0.0005, r) * vec2(cos(angle), sin(angle));
    unit = 1.0 / core.w;
    if (r < 0.0) { result = vec4(0.0); return; }
  }

  float r = length(p);
  vec2 outwards = p / max(1e-5, r);
  float a = fract((atan(p.y, p.x) - turn) / TAU);
  vec2 aged = ageAt(p);
  // Beyond the table the distance simply goes on.
  float age = aged.x + max(0.0, r - REACH);
  float slope = max(0.05, aged.y);
  float c1 = cos(turn);
  float s1 = sin(turn);
  vec2 w = vec2(c1 * p.x + s1 * p.y, -s1 * p.x + c1 * p.y);

  float bark = barkAt(a);
  float outside = age - grown;
  vec3 c = vec3(0.0);
  float solid = 0.0;
  float lit = dot(outwards, light);

  if (outside < bark + unit * 1.5 && grown > 0.001) {
    solid = smoothstep(unit * 0.8, -unit * 0.8, outside - bark);
    if (outside < 0.0) {
      c = woodAt(age, slope, a, r, outwards, w, unit, inLens);
      int count = counts.x;
      // Raking light: the hard late wood stands a little higher than the soft early wood.
      float ringish = texelFetch(lookup, ivec2(int(clamp(age, 0.0, 0.9999) * 2048.0), 0), 0).r;
      float relief = (fract(ringish) - 0.45) * lit;
      c *= 1.0 + relief * mix(0.10, 0.42, night);
    } else {
      float depth = outside / bark;
      float plate = speck(vec2(a * 2.0, depth * 0.006 + 0.4));
      float crease = speck(vec2(a * 4.0 + depth * 0.004, 0.62 + depth * 0.012)) * 0.72 + speck(vec2(a * 13.0, depth * 0.03)) * 0.28;
      vec3 inner = mix(HEART, TAN, 0.34 + 0.2 * crease);
      vec3 outer = mix(CHAR, HEART, 0.20 + 0.42 * plate);
      c = mix(inner, outer, smoothstep(0.16, 0.24, depth));
      float gouge = smoothstep(0.60, 0.66, crease) * smoothstep(0.24, 0.34, depth) * smoothstep(1.0, 0.86, depth);
      c = mix(c, mix(HEART, TAN, 0.45), gouge * (0.35 + 0.45 * max(0.0, lit)));
      c = mix(c, CHAR * 0.8, smoothstep(0.40, 0.33, crease) * smoothstep(0.24, 0.40, depth) * 0.9);
      c = mix(c, CHAR, smoothstep(0.05, 0.0, abs(depth - 0.2)) * 0.8);
      c *= 1.0 + 0.22 * lit;
    }

    // Dry wood cracks from the outside to the middle.
    for (int i = 0; i < counts.z; i++) {
      vec4 crack = cracks[i];
      float grownPart = clamp((r - crack.y) / max(0.05, 1.0 - crack.y), 0.0, 1.2);
      float jag = (speck(vec2(r * 0.035, float(i) * 0.31)) - 0.5) * 0.07 + (speck(vec2(r * 0.16, float(i) * 0.57)) - 0.5) * 0.016;
      float side = (fract(a - crack.x / TAU + 0.5) - 0.5) * TAU + crack.w * (r - 0.6) * 0.5;
      float half_ = crack.z * pow(grownPart, 0.8) * step(crack.y, r) * smoothstep(0.96, 1.0, grown);
      float gap = side * r + jag;
      float open = smoothstep(unit, -unit, abs(gap) - half_);
      float facing = dot(vec2(-outwards.y, outwards.x), light) * sign(gap);
      c = mix(c, mix(CHAR * 0.62, HEART * 0.55, smoothstep(0.5, 1.0, abs(gap) / max(1e-5, half_)) * max(0.0, -facing)), open);
    }

    // Day: soft light from above. Night: one light, low, from the side.
    float across = dot(p, light);
    float day = 1.0 + 0.09 * across;
    float falling = smoothstep(-1.10, 1.02, across);
    vec3 dusk = c * mix(0.15, 1.05, pow(falling, 1.2)) + SPRUCE * 0.08 * (1.0 - falling);
    c = mix(c * day, dusk, night);
  }

  vec4 below = vec4(0.0);
  if (solid < 1.0 && ground > 0.0 && inLens < 1.0) {
    // The ground: a carved shadow, and faint lines for the rings that are still to come.
    float beyond = outside - 0.03;
    float spacing = 0.085;
    float order = beyond / spacing;
    float cut = speck(vec2(a * 1.0, floor(order + 0.5) * 0.173));
    float line = abs(fract(order + 0.5) - 0.5) * spacing / unit;
    float width = density * (0.25 + 1.25 * cut);
    float contour = smoothstep(width + 0.7, width - 0.7, line) * step(0.5, order) * smoothstep(0.24, 0.40, cut);
    contour *= ground * smoothstep(0.0, 0.5, grown) * mix(0.14, 0.17, night) * (1.0 - smoothstep(0.7, 1.7, beyond));
    below = vec4(mix(SPRUCE, MOSS * 0.62, night) * contour, contour);

    float first = 2.0;
    for (int i = 1; i <= 18; i++) {
      float s = float(i) / 18.0;
      vec2 q = p + light * shadow * s;
      vec2 there = ageAt(q);
      if (there.x + max(0.0, length(q) - REACH) - grown < bark) { first = s; break; }
    }
    if (first < 1.5) {
      // Gouged with a knife: solid next to the wood, thinner and thinner further away.
      vec2 across = vec2(-light.y, light.x);
      float strokes = dot(pixel, across) / (6.5 * density);
      float wobble = 0.35 * (speck(vec2(dot(pixel, light) / (900.0 * density), floor(strokes) * 0.137)) - 0.5);
      float edge = abs(fract(strokes + wobble) - 0.5) * 2.0;
      float fill = 1.0 - smoothstep(0.12, 1.02, first);
      float ink = smoothstep(fill + 0.16, fill - 0.16, edge * 0.98);
      float dark = mix(ink * 0.86, 0.72 * (1.0 - 0.55 * first), night);
      vec3 tint = mix(SPRUCE, vec3(0.012, 0.035, 0.026), night);
      below = vec4(mix(below.rgb, tint, dark), mix(below.a, 1.0, dark));
    }
  }

  vec4 all = vec4(c * solid, solid) + below * (1.0 - solid);
  if (inLens > 0.0 && lensOn > 0.0) {
    // Glass over empty ground still shows something: a slightly lighter field.
    vec3 glass = mix(MOSS, SPRUCE * 1.4, night);
    all = all + vec4(glass, 1.0) * (1.0 - all.a);
    float k = length(pixel - lens.xy) / (lens.z * lensOn);
    all.rgb *= 1.0 - 0.30 * smoothstep(0.80, 1.0, k);
    vec2 g = (pixel - lens.xy) / (lens.z * lensOn) - light * 0.62;
    all.rgb += 0.10 * smoothstep(0.42, 0.0, length(g * vec2(1.0, 1.0))) * (1.0 - 0.5 * night);
  }
  all = mix(all, vec4(mix(SPRUCE * 0.45, vec3(0.0), night), 1.0), lensShade * 0.34);
  vec3 metal = mix(SPRUCE, MOSS, night * 0.9);
  all = mix(all, vec4(metal, 1.0), rim);
  result = all;
}`;
