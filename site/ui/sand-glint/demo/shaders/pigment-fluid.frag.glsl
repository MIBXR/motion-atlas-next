#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevFluidTex;
uniform vec2 uFluidRes;
uniform float uTime;
uniform float uDeltaTime;
uniform int uFrame;
uniform int uStateless; // 1 = deterministic analytic opening(q, t) for Remotion seek; 0 = live Ping-Pong Buffer A

const float PI = 3.14159265359;
const float FLOW_HOLD = 10.0;
const float FLOW_MORPH = 10.0;
const float FLOW_SPEED = 0.85;
const float COLOR_FADE = 48.0;

// World plane region mapped into this [0, 1]^2 pigment buffer (covers full macro camera footprint cleanly)
const vec2 WORLD_MIN = vec2(-4.2, -3.2);
const vec2 WORLD_MAX = vec2( 4.2,  5.2);

const vec3 DD_DEEP = vec3(0.025, 0.035, 0.062);
const vec3 DD_PAINTS[6] = vec3[6](
  vec3(0.12, 0.30, 0.11), // emerald green
  vec3(0.05, 0.25, 0.21), // deep teal
  vec3(0.26, 0.30, 0.10), // olive gold
  vec3(0.33, 0.20, 0.06), // rich amber gold
  vec3(0.10, 0.28, 0.14), // forest jade
  vec3(0.26, 0.32, 0.24)  // pale champagne sheen
);

// 4 divergence-free flow presets morphing smoothly (adapted directly from 7Xy3WW Common!)
const vec2 PRESET_DRIFT[4] = vec2[4](
  vec2(0.0,  0.11),
  vec2(0.10, 0.0 ),
  vec2(0.0, -0.10),
  vec2(0.025, 0.02)
);
const vec4 PRESET_WAVE[12] = vec4[12](
  vec4( 2.1,  0.3, 0.045,  0.21), vec4(-0.9,  1.5, 0.050, -0.17),
  vec4( 0.4,  2.4, 0.050,  0.19), vec4( 1.3, -0.8, 0.040, -0.23),
  vec4( 1.9, -0.4, 0.050, -0.20), vec4( 0.8,  1.6, 0.045,  0.16),
  vec4( 1.2,  0.7, 0.090,  0.13), vec4(-0.6,  1.3, 0.085, -0.11),
  vec4( 1.5, -1.1, 0.060,  0.17), vec4( 4.3,  1.9, 0.009,  0.31),
  vec4(-2.2,  4.1, 0.009, -0.27), vec4( 3.1, -3.6, 0.007,  0.23)
);
const float PRESET_PHASE[12] = float[12](0.0, 1.0, 2.0, 0.0, 3.0, 0.0, 0.0, 2.0, 4.0, 0.0, 1.3, 2.7);

uint hashU(uint v) {
  v ^= 0xa3c59ac3u; v *= 0x9e3779b9u;
  v ^= v >> 16u;    v *= 0x9e3779b9u;
  v ^= v >> 16u;    v *= 0x9e3779b9u;
  return v;
}
float hash1(uint v) { return float(hashU(v)) * (1.0 / 4294967296.0); }
uint hashCell(ivec2 c, uint salt) { return hashU(uint(c.x) * 0x8da6b343u ^ uint(c.y) * 0xd8163841u ^ salt); }

float quintic(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

vec3 noiseSlope(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = hash1(hashCell(i + 32768, 0u));
  float b = hash1(hashCell(i + ivec2(1, 0) + 32768, 0u));
  float c = hash1(hashCell(i + ivec2(0, 1) + 32768, 0u));
  float d = hash1(hashCell(i + ivec2(1, 1) + 32768, 0u));
  return vec3(
    a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y,
    du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx)
  );
}

vec2 uvToWorld(vec2 uv) {
  return mix(WORLD_MIN, WORLD_MAX, uv);
}

vec2 worldToUv(vec2 q) {
  return (q - WORLD_MIN) / (WORLD_MAX - WORLD_MIN);
}

// Divergence-free curl-warped marbled mineral oil opening (shared by Frame 0 & stateless Remotion mode!)
vec3 openingPigment(vec2 q, float driftT) {
  vec2 p = q * 0.72 + vec2(0.028 * driftT, -0.020 * driftT);
  for (int i = 0; i < 6; i++) {
    vec3 n = noiseSlope(p + vec2(3.1, 8.3) + vec2(0.025 * driftT, -0.018 * driftT));
    p += 0.21 * vec2(n.z, -n.y) / max(0.35, length(n.yz));
  }
  float n0 = noiseSlope(p * 0.90 + 23.1).x;
  float n1 = noiseSlope(p * 0.55 + 11.7).x;
  float n2 = noiseSlope(p * 1.60 +  2.9).x;
  float n3 = noiseSlope(p * 1.30 +  4.7).x;
  float n4 = noiseSlope(p * 2.40 +  7.7).x;
  float n5 = noiseSlope(p * 0.80 + 31.7).x;

  float hue = n0 * 6.0;
  float stream = smoothstep(0.48, 0.78, n1 * 0.8 + n2 * 0.2);
  float layer = p.y * 6.5 + n3 * 4.0;
  float stripe = smoothstep(0.15, 0.50, fract(layer)) * smoothstep(1.0, 0.65, fract(layer));
  int k = int(floor(hue));
  vec3 col = mix(DD_PAINTS[k % 6], DD_PAINTS[(k + 1) % 6], smoothstep(0.3, 0.7, fract(hue))) * (0.68 + 0.95 * n4);
  col = mix(col, vec3(0.40, 0.13, 0.045), stripe * smoothstep(0.58, 0.76, n5)) * stream * (0.68 + 0.32 * stripe);
  col += vec3(0.03, 0.06, 0.24) * smoothstep(0.0, 0.045, stream) * smoothstep(0.12, 0.045, stream);
  return DD_DEEP + col;
}

vec2 waveVel(vec2 p, vec2 k, float a, float phase) {
  return a * cos(dot(k, p) + phase) * vec2(k.y, -k.x);
}

vec2 fluidVelocity(vec2 q, float t) {
  float span = FLOW_HOLD + FLOW_MORPH;
  float c = mod(t, 4.0 * span);
  float fi = floor(c / span);
  float m = quintic((c - fi * span - FLOW_HOLD) / FLOW_MORPH);
  int now = int(fi);
  int next = (now + 1) % 4;
  int aCount = (now == 3) ? 3 : 2;
  int totalWaves = 3 + aCount + ((m > 0.0) ? ((next == 3) ? 3 : 2) : 0);

  vec2 v = (1.0 - m) * PRESET_DRIFT[now] + m * PRESET_DRIFT[next];
  for (int k = 0; k < 9; k++) {
    if (k >= totalWaves) break;
    int j = (k < 3) ? (9 + k) : ((k < 3 + aCount) ? (2 * now + k - 3) : (2 * next + k - 3 - aCount));
    vec4 w = PRESET_WAVE[j];
    float weight = (k < 3) ? 1.0 : ((k < 3 + aCount) ? (1.0 - m) : m);
    v += weight * waveVel(q, w.xy, w.z, PRESET_PHASE[j] + w.w * t);
  }
  return v * FLOW_SPEED;
}

// 9-tap clamped Catmull-Rom sharp sample (prevents bilinear smearing over long advection!)
vec4 sharpSample(vec2 uv, vec2 res) {
  vec2 p = uv * res - 0.5;
  vec2 f = fract(p);
  vec2 base = floor(p) + 0.5;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (base - 1.0) / res;
  vec2 t3 = (base + 2.0) / res;
  vec2 t12 = (base + w2 / w12) / res;

  vec4 val = (texture(uPrevFluidTex, vec2(t0.x, t0.y)) * w0.x
            + texture(uPrevFluidTex, vec2(t12.x, t0.y)) * w12.x
            + texture(uPrevFluidTex, vec2(t3.x, t0.y)) * w3.x) * w0.y;
  val += (texture(uPrevFluidTex, vec2(t0.x, t12.y)) * w0.x
        + texture(uPrevFluidTex, vec2(t12.x, t12.y)) * w12.x
        + texture(uPrevFluidTex, vec2(t3.x, t12.y)) * w3.x) * w12.y;
  val += (texture(uPrevFluidTex, vec2(t0.x, t3.y)) * w0.x
        + texture(uPrevFluidTex, vec2(t12.x, t3.y)) * w12.x
        + texture(uPrevFluidTex, vec2(t3.x, t3.y)) * w3.x) * w3.y;

  ivec2 ic = clamp(ivec2(floor(p)), ivec2(0), ivec2(res) - 2);
  vec4 a = texelFetch(uPrevFluidTex, ic, 0);
  vec4 b = texelFetch(uPrevFluidTex, ic + ivec2(1, 0), 0);
  vec4 d = texelFetch(uPrevFluidTex, ic + ivec2(0, 1), 0);
  vec4 e = texelFetch(uPrevFluidTex, ic + ivec2(1, 1), 0);
  return clamp(val, min(min(a, b), min(d, e)), max(max(a, b), max(d, e)));
}

void main() {
  vec2 q = uvToWorld(vUv);

  // Stateless deterministic mode (for Remotion parallel export & random timeline scrubbing)
  if (uStateless == 1) {
    fragColor = vec4(openingPigment(q, uTime), 1.0);
    return;
  }

  // Live Ping-Pong Buffer A mode (real semi-Lagrangian advection + living ink wells!)
  bool isStart = (uFrame <= 0) || (texelFetch(uPrevFluidTex, ivec2(gl_FragCoord.xy), 0).a < 0.5);
  if (isStart) {
    fragColor = vec4(openingPigment(q, 0.0), 1.0);
    return;
  }

  float dt = clamp(uDeltaTime, 0.0, 0.05);
  // 2-step midpoint backtrace along divergence-free fluid velocity
  vec2 mid = q - 0.5 * dt * fluidVelocity(q, uTime);
  vec2 from = q - dt * fluidVelocity(mid, uTime - 0.5 * dt);
  vec2 fromUv = worldToUv(from);

  vec3 color;
  if (all(greaterThan(fromUv, vec2(0.004))) && all(lessThan(fromUv, vec2(0.996)))) {
    color = sharpSample(fromUv, uFluidRes).rgb;
  } else {
    // Fresh marbled pigment smoothly drifts in from outside the world bounds
    color = openingPigment(from - vec2(0.031, 0.019) * uTime, 0.0);
  }

  // Gentle organic pigment decay back toward deep midnight soup
  vec3 excess = color - DD_DEEP;
  color = DD_DEEP + excess * exp(-2.5 * dt / COLOR_FADE);

  // Living ink wells on a 1.3 world grid feeding fresh emerald/teal/gold ribbons into the flow
  ivec2 home = ivec2(floor(q / 1.3));
  for (int k = 0; k < 9; k++) {
    ivec2 c = home + ivec2(k % 3 - 1, k / 3 - 1);
    uint h = hashCell(c + 4096, 0u);
    if (hash1(h) > 0.60) continue;
    vec2 well = (vec2(c) + 0.2 + 0.6 * vec2(hash1(h ^ 1u), hash1(h ^ 2u))) * 1.3;
    float radius = mix(0.12, 0.26, hash1(h ^ 3u));
    float d = distance(q, well);
    if (d > radius) continue;
    vec3 ink = 0.85 * DD_PAINTS[int(hashU(h ^ uint(floor(uTime / 42.0 + hash1(h ^ 4u)))) % 6u)];
    float pulse = 0.6 + 0.4 * sin(0.32 * uTime + 6.28 * hash1(h ^ 5u));
    float amount = (1.0 - exp(-2.4 * pulse * dt)) * smoothstep(radius, 0.28 * radius, d);
    color = mix(color, ink, amount);
  }

  fragColor = vec4(color, 1.0);
}
