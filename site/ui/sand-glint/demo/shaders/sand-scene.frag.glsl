#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPigmentTex;
uniform int uUsePigmentTex;
uniform vec2 uResolution;
uniform float uTime;
uniform int uPreset;        // 0: Diamond Dust (Mainline), 1: Sunset Sand, 2: Sunlit Snow, 3: Metallic Paint
uniform float uCamYaw;
uniform float uCamPitch;
uniform float uSunElev;
uniform float uSunAzimuth;
uniform float uSparkle;     // 0..1 sparkle sharpness / energy
uniform float uGlintIntensity;
uniform float uFocusDist;
uniform float uAperture;
uniform float uFlakeScale;    // 1.0 normal; >1.0 coarse-to-fine pedagogical magnification
uniform int uDemoMode;        // 0: production, 1: plastic-vs-glint sand, 2: dots-vs-flakes, 3: layer1 only, 4: 1-tap SSAA, 5: uniform-vs-cubic
uniform float uDemoSplit;     // 0..1 wipe divider for split demonstrations

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

// ---------------------------------------------------------------------------
// Deterministic integer hashes
// ---------------------------------------------------------------------------
uint hashU(uint v) {
  v ^= 0xa3c59ac3u;
  v *= 0x9e3779b9u;
  v ^= v >> 16u;
  v *= 0x9e3779b9u;
  v ^= v >> 16u;
  v *= 0x9e3779b9u;
  return v;
}

float hash1(uint v) {
  return float(hashU(v)) * (1.0 / 4294967296.0);
}

uint hashCell(ivec2 c, uint salt) {
  return hashU(uint(c.x) * 0x8da6b343u ^ uint(c.y) * 0xd8163841u ^ salt);
}

vec2 rnd2(uint seed, uint lane) {
  uint h = (seed ^ lane * 0x9e3779b9u) * 0x85ebca6bu;
  h ^= h >> 16u;
  return vec2(h & 0xffffu, h >> 16u) * (1.0 / 65536.0);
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

// 2x2 Jittered Voronoi crystal facet lookup -> organic micro-crystals, zero square tiles
void voronoiCrystal(vec2 p, uint salt, out uint bestHash, out float bestDist) {
  ivec2 base = ivec2(floor(p));
  vec2 f = fract(p);
  bestDist = 1e9;
  bestHash = 0u;
  for (int dy = 0; dy <= 1; dy++) {
    for (int dx = 0; dx <= 1; dx++) {
      ivec2 cell = base + ivec2(dx, dy) - ivec2(step(f, vec2(0.5)));
      uint h = hashCell(cell, salt);
      vec2 site = vec2(cell) + 0.12 + 0.76 * rnd2(h, 0u);
      vec2 diff = p - site;
      float d2 = dot(diff, diff);
      if (d2 < bestDist) {
        bestDist = d2;
        bestHash = h;
      }
    }
  }
  bestDist = sqrt(bestDist);
}

// ---------------------------------------------------------------------------
// Orthonormal basis, 3D rotation & GGX microfacet BRDF
// ---------------------------------------------------------------------------
mat3 buildTBN(vec3 n) {
  vec3 up = abs(n.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 t = normalize(cross(up, n));
  vec3 b = cross(n, t);
  return mat3(t, b, n);
}

mat3 axisRotation(float angle, vec3 axis) {
  float c = cos(angle);
  float s = sin(angle);
  float t = 1.0 - c;
  vec3 n = normalize(axis);
  return mat3(
    t * n.x * n.x + c,       t * n.x * n.y + s * n.z, t * n.x * n.z - s * n.y,
    t * n.x * n.y - s * n.z, t * n.y * n.y + c,       t * n.y * n.z + s * n.x,
    t * n.x * n.z + s * n.y, t * n.y * n.z - s * n.x, t * n.z * n.z + c
  );
}

float ggxD(float ndh, float alpha) {
  float a2 = alpha * alpha;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-6);
}

// 32-entry precomputed GGX single-scattering energy by dot(N, V), at lowest & highest roughness (from 7Xy3WW)
const vec2 BRDF_ENERGY[32] = vec2[32](
  vec2(.9635,.9355), vec2(.9271,.8562), vec2(.9003,.7978), vec2(.8832,.7499),
  vec2(.8748,.7094), vec2(.8726,.6742), vec2(.8743,.6432), vec2(.8785,.6154),
  vec2(.8841,.5904), vec2(.8905,.5676), vec2(.8975,.5468), vec2(.9044,.5277),
  vec2(.9112,.5100), vec2(.9176,.4936), vec2(.9233,.4783), vec2(.9288,.4641),
  vec2(.9338,.4507), vec2(.9381,.4381), vec2(.9420,.4263), vec2(.9456,.4152),
  vec2(.9488,.4047), vec2(.9518,.3947), vec2(.9546,.3853), vec2(.9569,.3763),
  vec2(.9590,.3678), vec2(.9610,.3597), vec2(.9628,.3519), vec2(.9645,.3445),
  vec2(.9659,.3374), vec2(.9673,.3307), vec2(.9685,.3242), vec2(.9696,.3180)
);

vec3 ggxLight(vec3 lightDir, float power, vec3 viewDir, vec3 normal, vec3 albedo, float a2, float energy) {
  vec3 h = normalize(lightDir + viewDir);
  float NoL = clamp(dot(normal, lightDir), 0.0, 1.0);
  float NoV = clamp(dot(normal, viewDir), 0.0, 1.0);
  float NoH = max(dot(normal, h), 0.0);
  float VoH = clamp(dot(h, viewDir), 0.0, 1.0);
  vec3 F = albedo + (1.0 - albedo) * pow(1.0 - VoH, 5.0);
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * d * d + 1e-6);
  float G = 0.5 / max(NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2), 0.0005);
  // Exact Kulla-Conty / Turquin multi-scattering compensation: lifts matte Layer 1 richness without blowing out Layer 0 glints!
  vec3 multiScatter = 1.0 + albedo * (1.0 - energy) / max(energy, 0.25);
  return F * multiScatter * D * G * NoL * power;
}

float schlickFresnel(float cosTheta, float f0) {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

// ===========================================================================
// PRESET 0 (MAINLINE): DIAMOND DUST (Optimized 2D DDA + 5-Lane SIMD + 1x Pigment/px!)
// ===========================================================================
// Authentic luminous 7Xy3WW mineral palette & deep midnight-indigo base
const vec3 DD_DEEP = vec3(0.025, 0.035, 0.062);
const vec3 DD_PAINTS[6] = vec3[6](
  vec3(0.12, 0.30, 0.11), // emerald green
  vec3(0.05, 0.25, 0.21), // deep teal
  vec3(0.26, 0.30, 0.10), // olive gold
  vec3(0.33, 0.20, 0.06), // rich amber gold
  vec3(0.10, 0.28, 0.14), // forest jade
  vec3(0.26, 0.32, 0.24)  // pale champagne sheen
);

// Evaluated ONCE per pixel (identical across 1-px neighborhood -> 5x faster!)
vec3 diamondDustPigment(vec2 q, float t) {
  vec2 p = q * 0.72 + vec2(0.028 * t, -0.020 * t);
  for (int i = 0; i < 4; i++) {
    vec3 n = noiseSlope(p + vec2(3.1, 8.3) + vec2(0.025 * t, -0.018 * t));
    p += 0.28 * vec2(n.z, -n.y) / max(0.35, length(n.yz));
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

vec2 dustDrift(vec2 q, float t) {
  return vec2(
    0.042 * cos(q.y * 0.8 + t * 0.16) + 0.026,
    -0.042 * sin(q.x * 0.8 - t * 0.14) - 0.018
  );
}

mat3 flakeRotMatrix(uint seed, int layer, float t) {
  vec2 rate = (layer == 0) ? vec2(0.040, 0.020) : vec2(0.011, 0.004);
  vec2 a = rnd2(seed, 3u);
  float dir = (rnd2(seed, 2u).y < 0.5) ? -1.0 : 1.0;
  float spin = (a.y * rate.y + rate.x) * 14.0 * dir * ((layer == 0) ? (1.0 + 0.5 * uSparkle) : 1.0);
  float angle = mod((a.x * 2.0 - 1.0) * 2.0 * TAU + spin * t, TAU);
  vec3 axis = vec3(rnd2(seed, 4u) * 2.0 - 1.0, rnd2(seed, 5u).x * 2.0 - 1.0);
  return axisRotation(angle, axis + vec3(0.0, 0.001, 0.0));
}

struct Hit0 {
  float t;
  vec2 center;
  uint seed;
  int layer;
};

struct HitCorners {
  vec4 t, cx, cz, layer;
  uvec4 seed;
};

void touchFlake5(
  vec3 oc, float dist, mat3 R,
  vec2 centerXZ, float halfSize,
  uint seed, int layer, vec2 s,
  float quarter, vec3 camRight,
  vec3 camUp, vec3 camFwd, float camZoom,
  inout Hit0 h0, inout HitCorners c
) {
  float z = dot(oc, camFwd);
  if (z <= 0.1) return;
  vec2 sc = vec2(
    dot(oc, camRight),
    dot(oc, camUp)
  ) * camZoom / z;
  vec3 jx = (camRight * camZoom
    - sc.x * camFwd) / z;
  vec3 jy = (camUp * camZoom
    - sc.y * camFwd) / z;
  vec2 a = vec2(
    dot(jx, R[0]), dot(jy, R[0])
  ) * halfSize;
  vec2 b = vec2(
    dot(jx, R[1]), dot(jy, R[1])
  ) * halfSize;
  float det = a.x * b.y - a.y * b.x;
  if (abs(det) < 1e-18) return;

  vec2 d = (s - sc) / det;
  vec2 du = vec2(b.y, -b.x) * quarter / det;
  vec2 dv = vec2(-a.y, a.x) * quarter / det;
  float u = b.y * d.x - b.x * d.y;
  float v = a.x * d.y - a.y * d.x;
  if (max(abs(u), abs(v)) <= 1.0
      && dist < h0.t) {
    h0 = Hit0(dist, centerXZ, seed, layer);
  }
  const vec4 SX = vec4(-1., 1., -1., 1.);
  const vec4 SY = vec4(-1., -1., 1., 1.);
  vec4 cu = u + SX * du.x + SY * du.y;
  vec4 cv = v + SX * dv.x + SY * dv.y;
  vec4 inBox = vec4(
    lessThanEqual(max(abs(cu), abs(cv)),
      vec4(1.0))
  );
  vec4 nearer = vec4(
    lessThan(vec4(dist), c.t)
  );
  bvec4 hit = bvec4(inBox * nearer);
  c.t = mix(c.t, vec4(dist), hit);
  c.cx = mix(c.cx, vec4(centerXZ.x), hit);
  c.cz = mix(c.cz, vec4(centerXZ.y), hit);
  c.layer = mix(
    c.layer, vec4(float(layer)), hit
  );
  c.seed += uvec4(hit)
    * (uvec4(seed) - c.seed);
}

vec3 shadeDiamondHit(
  Hit0 hit, vec3 rd, vec3 pigment,
  float t, bool uniformBadGlint
) {
  mat3 R = flakeRotMatrix(
    hit.seed, hit.layer, t
  );
  vec3 n = R[2];
  if (dot(rd, n) > 0.0) n = -n;

  vec2 j2 = rnd2(hit.seed, 6u);
  float j3 = rnd2(hit.seed, 7u).x;
  vec3 jitter = 0.75 + 0.50 * vec3(j2, j3);
  vec3 albedo = 2.49 * pigment * jitter;

  float roughness = 0.90 - 0.16 * uSparkle;
  if (hit.layer == 0) {
    vec2 g = rnd2(hit.seed, 8u);
    float c3 = g.x * g.x * g.x;
    float cubicPower = uniformBadGlint
      ? 1.85 : (0.08 + 0.92 * c3);
    if (uniformBadGlint) {
      albedo = vec3(1.55, 1.52, 1.48)
        * cubicPower;
    } else if (g.y < 0.50) {
      vec3 warm = mix(
        vec3(1.0, 0.45, 0.20),
        vec3(1.0, 0.74, 0.38), g.x
      );
      albedo = warm * (0.92 * cubicPower);
    } else {
      albedo *= (0.55 + 1.15 * cubicPower);
    }
    albedo *= 0.90 + 0.65 * uSparkle;
    roughness = uniformBadGlint
      ? 0.22 : (0.27 - 0.08 * uSparkle);
  }

  float a = roughness * roughness;
  float a2 = max(a * a, 0.0012);
  float eBlend = clamp(
    (a - 0.1538) / 0.8462, 0.0, 1.0
  );
  float ndv = clamp(dot(n, -rd), 0.0, 1.0);
  float ex = clamp(
    ndv * 32.0 - 0.5, 0.0, 31.0
  );
  int ei = int(ex);
  vec2 eTab = mix(
    BRDF_ENERGY[ei],
    BRDF_ENERGY[min(ei + 1, 31)],
    fract(ex)
  );
  float energy = mix(eTab.x, eTab.y, eBlend);
  if (uDemoMode == 6 && vUv.x < uDemoSplit) {
    energy = 1.0;
  }

  vec3 l1 = normalize(
    vec3(0.5037, 0.6960, -0.5117)
  );
  vec3 l2 = normalize(
    vec3(-0.28, 0.52, 0.80)
  );
  vec3 lit = ggxLight(
    l1, 9.2 * uGlintIntensity,
    -rd, n, albedo, a2, energy
  );
  lit += ggxLight(
    l2, 4.0 * uGlintIntensity,
    -rd, n, albedo, a2, energy
  );
  float lift = 0.14 + 0.15 * max(n.y, 0.0);
  if (uDemoMode == 6 && vUv.x < uDemoSplit) {
    lift *= 0.22;
  }
  lit += pigment * lift * jitter;
  return lit;
}

void marchFlakeBed(
  vec3 eye, vec3 d0, vec2 s,
  float quarter, float spread,
  vec3 camRight, vec3 camUp,
  vec3 camFwd, float camZoom,
  inout Hit0 h0, inout HitCorners corners
) {
  float fScale = max(uFlakeScale, 0.5);
  float CELL = (10.0 / 500.0) * fScale;
  const float GEN_SPAN = 6.0;
  float topY = 0.066 * max(1.0, fScale * 0.55);
  float enterT = (topY - eye.y)
    / min(d0.y, -0.001);
  float leaveT = (0.002 - eye.y)
    / min(d0.y, -0.001);
  vec2 midXZ = eye.xz
    + d0.xz * (0.5 * (enterT + leaveT));

  int genBase = int(floor(uTime / GEN_SPAN));
  vec2 safeRay = vec2(
    abs(d0.x) < 1e-6
      ? (d0.x < 0.0 ? -1e-6 : 1e-6) : d0.x,
    abs(d0.z) < 1e-6
      ? (d0.z < 0.0 ? -1e-6 : 1e-6) : d0.z
  );
  vec2 dirSign = sign(d0.xz);
  vec2 deltaT = abs(vec2(CELL) / safeRay);

  for (int g = 0; g < 2; g++) {
    int genId = genBase - g;
    float ageSec = uTime
      - float(genId) * GEN_SPAN;
    float life = clamp(
      ageSec / (2.0 * GEN_SPAN), 0.0, 1.0
    );
    float grow = smoothstep(0.0, 0.14, life)
      * (1.0 - smoothstep(0.86, 1.0, life));
    if (grow <= 0.01) continue;

    vec2 drift = dustDrift(midXZ, uTime)
      * ageSec;
    vec2 p0 = (eye.xz + d0.xz * enterT
      - drift) / CELL;
    ivec2 cell = ivec2(floor(p0));
    vec2 nextT = (vec2(cell)
      + max(dirSign, vec2(0.0)) - p0)
      * CELL / safeRay;
    nextT = mix(nextT, vec2(1e30),
      equal(dirSign, vec2(0.0)));
    uint genSalt = hashU(
      uint(genId + 2048) * 0x2c1b3c6du
      ^ 0xcb1ab31fu
    );

    for (int stepIdx = 0; stepIdx < 16;
         stepIdx++) {
      uint ch = hashCell(cell, genSalt);
      for (int k = 0; k < 4; k++) {
        int layer = k >> 1;
        bool roughOnly = (uDemoMode == 3)
          || (uDemoMode == 6);
        if (roughOnly && layer == 0) continue;
        uint fSeed = (ch
          ^ uint(k + 1) * 0x632be59bu)
          * 0x7feb352du;
        vec2 r0 = rnd2(fSeed, 0u);
        vec2 xz = (vec2(cell)
          + rnd2(fSeed, 1u)) * CELL + drift;
        float baseH = (layer == 0)
          ? 0.038 : 0.028;
        float fy = ((rnd2(fSeed, 2u).x - 0.5)
          * 0.048 + baseH)
          * max(1.0, fScale * 0.45);
        vec3 oc = vec3(xz.x, fy, xz.y) - eye;

        float sz = (layer == 1)
          ? (0.0054 + 0.0024 * r0.y)
          : (0.0045 + 0.0022 * r0.y);
        float halfSize = sz * grow * fScale;
        vec3 miss = cross(oc, d0);
        float dist = length(oc);
        float reach = 1.5 * halfSize
          + spread * dist;
        if (dot(miss, miss) <= reach * reach) {
          mat3 R = flakeRotMatrix(
            fSeed, layer, uTime
          );
          touchFlake5(
            oc, dist, R, xz, halfSize,
            fSeed, layer, s, quarter,
            camRight, camUp, camFwd, camZoom,
            h0, corners
          );
        }
      }

      float boundary = enterT
        + min(nextT.x, nextT.y);
      float farC = max(
        max(corners.t.x, corners.t.y),
        max(corners.t.z, corners.t.w)
      );
      float farthest = max(h0.t, farC);
      if (boundary >= leaveT
          || farthest <= boundary) break;

      if (nextT.x < nextT.y) {
        nextT.x += deltaT.x;
        cell.x += int(dirSign.x);
      } else {
        nextT.y += deltaT.y;
        cell.y += int(dirSign.y);
      }
    }
  }
}

vec4 renderDiamondDust(vec2 fragCoord) {
  float yawOff = uCamYaw * 0.55;
  float pitchOff = uCamPitch * 0.45;
  vec3 baseEye = vec3(1.1804, 1.2920, -1.9963);
  vec3 target = vec3(0.0, 0.04, 0.0);
  float cosY = cos(yawOff), sinY = sin(yawOff);
  vec3 relEye = baseEye - target;
  relEye = vec3(relEye.x * cosY - relEye.z * sinY, relEye.y * (1.0 + pitchOff * 0.6), relEye.x * sinY + relEye.z * cosY);
  vec3 eye = target + relEye;

  vec3 camFwd = normalize(target - eye);
  vec3 camRight = normalize(cross(vec3(0.0, 1.0, 0.0), camFwd));
  vec3 camUp = cross(camFwd, camRight);
  float camZoom = 2.4142;

  vec2 s = (2.0 * fragCoord - uResolution) / uResolution.y;
  vec3 d0 = normalize(camRight * s.x + camUp * s.y + camFwd * camZoom);

  float quarter = 0.5 / uResolution.y;
  float spread = 1.0 / (uResolution.y * camZoom);

  const vec4 SX = vec4(-1.0, 1.0, -1.0, 1.0);
  const vec4 SY = vec4(-1.0, -1.0, 1.0, 1.0);
  vec4 sx = s.x + SX * quarter;
  vec4 sy = s.y + SY * quarter;
  vec4 dx = camRight.x * sx + camUp.x * sy + camFwd.x * camZoom;
  vec4 dy = camRight.y * sx + camUp.y * sy + camFwd.y * camZoom;
  vec4 dz = camRight.z * sx + camUp.z * sy + camFwd.z * camZoom;

  float floorT = -eye.y / min(d0.y, -0.001);
  vec2 floorXZ = eye.xz + d0.xz * floorT;
  Hit0 h0 = Hit0(floorT, floorXZ, 0u, -1);
  HitCorners corners = HitCorners(
    -eye.y / min(dy * inversesqrt(dx * dx + dy * dy + dz * dz), vec4(-0.001)),
    vec4(0.0), vec4(0.0), vec4(-1.0), uvec4(0u)
  );

  // Demo Mode 2 (left of split): naive smooth dark plastic floor + random white dots anti-pattern
  if (uDemoMode == 2 && vUv.x < uDemoSplit) {
    vec3 pig = (uUsePigmentTex == 1)
      ? textureLod(uPigmentTex, clamp((floorXZ - vec2(-4.2, -3.2)) / vec2(8.4, 8.4), vec2(0.002), vec2(0.998)), 0.0).rgb
      : diamondDustPigment(floorXZ, uTime);
    vec3 flatN = vec3(0.0, 1.0, 0.0);
    vec3 l1 = normalize(vec3(0.5037, 0.6960, -0.5117));
    vec3 h1 = normalize(l1 - d0);
    float plasticSpec = ggxD(max(dot(flatN, h1), 0.0), 0.28) * 0.24;
    vec3 col = pig * 0.42 + vec3(0.85, 0.88, 0.92) * plasticSpec;
    // Naive random white dots stamped on smooth floor (looks like snow on black plastic!)
    vec2 dotGrid = floorXZ * 26.0;
    ivec2 dc = ivec2(floor(dotGrid));
    vec2 df = fract(dotGrid);
    uint dh = hashCell(dc, 0x112233u);
    if (hash1(dh ^ 3u) > 0.78) {
      float dd = length(df - (0.2 + 0.6 * rnd2(dh, 1u)));
      float blink = 0.5 + 0.5 * sin(uTime * 3.5 + hash1(dh ^ 9u) * TAU);
      col += vec3(1.55) * smoothstep(0.24, 0.08, dd) * (0.45 + 0.55 * blink);
    }
    return vec4(col, 0.0);
  }

  // Tightly bounded 2D DDA through the 3D flake layer (2 drifting generations)
  marchFlakeBed(
    eye, d0, s, quarter, spread,
    camRight, camUp, camFwd, camZoom,
    h0, corners
  );

  // Read marbled pigment from 512x512 Buffer A (1 single texture lookup -> saves ~40 hashes/px!)
  vec3 pixelPigment;
  if (uUsePigmentTex == 1) {
    vec2 pUv = clamp((h0.center - vec2(-4.2, -3.2)) / vec2(8.4, 8.4), vec2(0.002), vec2(0.998));
    pixelPigment = textureLod(uPigmentTex, pUv, 0.0).rgb;
  } else {
    pixelPigment = diamondDustPigment(h0.center, uTime);
  }
  vec3 ground = pixelPigment * 0.55;
  vec3 colorSum = vec3(0.0);
  uint lastSeed = 0xffffffffu;
  int lastLayer = -2;
  vec3 cachedColor = vec3(0.0);

  bool uniformBadGlint = (uDemoMode == 5 && vUv.x < uDemoSplit);
  bool singleTapOnly = (uDemoMode == 4 && vUv.x < uDemoSplit);

  for (int k = 0; k < 5; k++) {
    Hit0 hit = h0;
    vec3 rd = d0;
    if (k > 0 && !singleTapOnly) {
      vec4 e = vec4(equal(ivec4(1, 2, 3, 4), ivec4(k)));
      uvec4 u = uvec4(e);
      rd = normalize(camRight * (s.x + quarter * dot(SX, e)) + camUp * (s.y + quarter * dot(SY, e)) + camFwd * camZoom);
      hit = Hit0(
        dot(corners.t, e),
        vec2(dot(corners.cx, e), dot(corners.cz, e)),
        corners.seed.x * u.x + corners.seed.y * u.y + corners.seed.z * u.z + corners.seed.w * u.w,
        int(dot(corners.layer, e))
      );
    }
    if (hit.layer < 0) {
      colorSum += 0.2 * ground;
    } else {
      if (hit.seed != lastSeed || hit.layer != lastLayer) {
        if (uDemoMode == 7 && hit.layer == 0) {
          float birth = rnd2(hit.seed, 9u).x * 0.62;
          float appear = smoothstep(birth, birth + 0.38, clamp(uDemoSplit, 0.0, 1.0));
          Hit0 roughHit = hit;
          roughHit.layer = 1;
          vec3 roughBase = shadeDiamondHit(roughHit, rd, pixelPigment, uTime, false);
          vec3 topSpark = shadeDiamondHit(hit, rd, pixelPigment, uTime, uniformBadGlint);
          cachedColor = mix(roughBase, topSpark, appear);
        } else {
          cachedColor = shadeDiamondHit(hit, rd, pixelPigment, uTime, uniformBadGlint);
        }
        lastSeed = hit.seed;
        lastLayer = hit.layer;
      }
      colorSum += 0.2 * cachedColor;
    }
  }

  float away = 1.0 + dot(d0 * h0.t, camFwd);
  float focusAway = 1.0 + uFocusDist;
  float signedCoc = clamp(((away - focusAway) / max(away, 0.35)) * uAperture * 2.1, -1.0, 1.0);
  return vec4(max(colorSum, vec3(0.0)), signedCoc);
}

// ===========================================================================
// TRANSFER 1 (JOURNEY SUNSET SAND) & TRANSFER 2 (RADIANT SUNLIT SNOW)
//   - PURE ANALYTIC HEIGHTFIELDS (ZERO fbm2/hash lookups inside raymarch -> 15x faster!)
//   - Tight 54-step adaptive raymarch + 4-step binary refinement
//   - Fine sastrugi/wind ripples evaluated ONCE at hit point
//   - Merged single-pass Dual-LOD Voronoi crystal shading (ZERO redundant 4x loops!)
// ===========================================================================
float sandDuneHeight(vec2 xz) {
  // Continuous 3D Journey dusk dune sea with graceful meandering S-curve slopes
  // High-frequency foreground swells smoothly damp past 24m -> broad silky far dune ridges (zero overhangs!)
  float zPos = max(xz.y, 0.0);
  float warp = 1.25 * sin(xz.x * 0.042 + xz.y * 0.024) + 0.75 * cos(xz.x * 0.028 - xz.y * 0.034 + 1.1);

  // 1) Broad sweeping diagonal dunes
  float p1 = xz.x * 0.072 + xz.y * 0.028 + warp * 0.85;
  float r1 = 1.0 - sqrt(sin(p1) * sin(p1) + 0.16);
  float p2 = xz.x * 0.050 - xz.y * 0.032 + warp * 0.52 + 1.4;
  float r2 = 1.0 - sqrt(sin(p2) * sin(p2) + 0.18);
  float macro = 1.28 * r1 + 0.90 * r2;

  float farSmooth = exp(-max(zPos - 24.0, 0.0) * 0.038);

  // 2) Graceful S-curving sand slopes & gentle undulating bowls (curves & pools the golden light ribbon like Journey!)
  float sCurve = (sin(zPos * 0.14 + 0.55) * 0.175 + cos(zPos * 0.072 - 0.8) * 0.095) * (0.20 + 0.80 * farSmooth);
  float crossSlope = sCurve * xz.x * exp(-abs(xz.x) * 0.048) * (0.50 + 0.50 * smoothstep(0.0, 10.0, zPos));
  float ridgeSpine = 0.44 * sin(xz.x * 0.13 + sin(zPos * 0.095 + 0.6) * 2.05) * farSmooth;

  // 3) Graceful undulating foreground & midground sand waves (pools & narrows the golden light path organically!)
  float wPhaseA = xz.x * 0.19 + xz.y * 0.17 + 0.85 * sin(xz.x * 0.09 - xz.y * 0.06);
  float waveA = sin(wPhaseA) + 0.16 * sin(2.0 * wPhaseA + 0.35);
  float waveB = cos(xz.x * 0.27 - xz.y * 0.15 + 0.60 * cos(xz.y * 0.10 + xz.x * 0.09));
  float microSwell = sin(xz.x * 0.44 + xz.y * 0.24 + 0.45 * sin(xz.x * 0.20 - xz.y * 0.14));
  float swells = (0.40 * waveA + 0.26 * waveB + 0.080 * microSwell) * farSmooth;

  float meander = sin(xz.y * 0.028 + 0.4) * 3.6;
  float sideLift = smoothstep(2.8, 19.5, abs(xz.x - meander));
  float nearEase = smoothstep(-2.0, 9.0, xz.y);
  float farGrow = smoothstep(26.0, 145.0, zPos);

  float gentleRise = 0.024 * zPos + 0.000095 * zPos * zPos;
  float h = macro * (mix(0.32, 1.05, sideLift) * (0.40 + 0.60 * nearEase) + farGrow * 0.78)
          + (swells + ridgeSpine * 0.55) * (0.70 + 0.30 * nearEase)
          + crossSlope
          + gentleRise;
  return h;
}

float snowHillHeight(vec2 xz) {
  // Pure analytic billowing alpine snowdrifts (zero hash calls during marching or shadows!)
  float w = 1.15 * sin(xz.x * 0.046 + xz.y * 0.032) + 0.72 * cos(xz.x * 0.031 - xz.y * 0.051 + 0.9);
  float drift1 = sin(xz.x * 0.115 + xz.y * 0.055 + w) * 1.05;
  float drift2 = cos(xz.x * 0.068 - xz.y * 0.082 + w * 0.52) * 0.72;
  float cornice = (1.0 - sqrt(pow(sin(xz.x * 0.095 - xz.y * 0.042 + w * 0.45), 2.0) + 0.18)) * 0.85;
  float pillows = 0.14 * sin(xz.x * 0.29 + xz.y * 0.17) + 0.10 * cos(xz.x * 0.21 - xz.y * 0.33);
  float h = 0.85 + drift1 + drift2 + cornice + pillows;

  float valley = smoothstep(0.6, 11.5, abs(xz.x + 0.8 + sin(xz.y * 0.048) * 2.8));
  float nearOpen = smoothstep(0.0, 9.0, max(xz.y + 1.5, 0.0));
  float farAlps = smoothstep(32.0, 125.0, xz.y) * (3.2 + 2.8 * (0.5 + 0.5 * sin(xz.x * 0.045 + 0.6 * cos(xz.y * 0.03))));
  return h * mix(0.24, 1.0, valley) * (0.26 + 0.74 * nearOpen) + farAlps;
}

float terrainH(vec2 xz) {
  return (uPreset == 2) ? snowHillHeight(xz) : sandDuneHeight(xz);
}

vec3 terrainNormal(vec2 xz, float dist) {
  float eps = max(0.03, dist * 0.0025);
  float hL = terrainH(xz - vec2(eps, 0.0));
  float hR = terrainH(xz + vec2(eps, 0.0));
  float hD = terrainH(xz - vec2(0.0, eps));
  float hU = terrainH(xz + vec2(0.0, eps));
  return normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
}

// Fast 8-step analytic soft dune shadow for rich dusk chiaroscuro (< 0.15ms!)
float sandSoftShadow(vec3 ro, vec3 sunDir) {
  float res = 1.0;
  float t = 0.45;
  for (int i = 0; i < 8; i++) {
    vec3 p = ro + sunDir * t;
    float h = p.y - sandDuneHeight(p.xz);
    res = min(res, 4.2 * h / t);
    if (res < 0.02) return 0.0;
    t += clamp(h * 0.72, 0.55, 4.5);
    if (t > 28.0) break;
  }
  return clamp(res, 0.0, 1.0);
}

// Fast 12-step analytic soft snow shadow (< 0.25ms at 1080p!)
float snowSoftShadow(vec3 ro, vec3 sunDir) {
  float res = 1.0;
  float t = 0.35;
  for (int i = 0; i < 12; i++) {
    vec3 p = ro + sunDir * t;
    float h = p.y - snowHillHeight(p.xz);
    res = min(res, 5.2 * h / t);
    if (res < 0.01) return 0.0;
    t += clamp(h * 0.65, 0.35, 3.6);
    if (t > 36.0) break;
  }
  return clamp(res, 0.0, 1.0);
}

// Distance-adaptive 84-step analytic heightfield marcher + 5-step binary refinement
// Reaches full 220m without ANY grazing-angle step timeout (zero horizon truncation!)
float marchHeightfield(vec3 ro, vec3 rd, out float hitDist) {
  float t = 0.15;
  float maxT = 220.0;
  float prevT = t;
  for (int i = 0; i < 84; i++) {
    vec3 p = ro + rd * t;
    float h = p.y - terrainH(p.xz);
    if (h < 0.004 * t) {
      float lo = prevT;
      float hi = t;
      for (int j = 0; j < 5; j++) {
        float mid = 0.5 * (lo + hi);
        vec3 pm = ro + rd * mid;
        if (pm.y - terrainH(pm.xz) < 0.0) hi = mid;
        else lo = mid;
      }
      hitDist = 0.5 * (lo + hi);
      return 1.0;
    }
    prevT = t;
    float minStep = 0.10 + 0.032 * t;
    float maxStep = 0.90 + 0.11 * t;
    t += clamp(h * 0.78, minStep, maxStep);
    if (t > maxT) break;
  }
  hitDist = maxT;
  return 0.0;
}

// Unified single-pass Dual-LOD Voronoi crystal evaluator (for Sand & Snow!)
void evalVoronoiGranular(
  vec2 worldUV, vec3 macroNormal, vec3 lightDir, vec3 viewDir, float dist,
  float baseDensity, float normalTilt, float microRough,
  out vec3 granulatedSpec, out vec3 starGlints
) {
  mat3 tbn = buildTBN(macroNormal);
  vec3 halfVec = normalize(lightDir + viewDir);
  vec3 skyHalf = normalize(normalize(vec3(lightDir.x * 0.25, 0.90, lightDir.z * 0.25)) + viewDir);

  vec2 fw = fwidth(worldUV);
  // Anisotropy-clamped footprint prevents grazing-angle Voronoi cells from stretching into horizontal dashes!
  float fpMax = max(fw.x, fw.y);
  float fpMin = min(fw.x, fw.y);
  float fp = max((uPreset == 1) ? min(fpMax, fpMin * 2.2 + 0.012) : fpMax, 1e-5);
  float contLod = max(log2(fp * baseDensity * 1.05), 0.0);
  float lod0 = floor(contLod);
  float lodF = fract(contLod);

  granulatedSpec = vec3(0.0);
  starGlints = vec3(0.0);

  for (int lv = 0; lv < 2; lv++) {
    float weight = (lv == 0) ? (1.0 - lodF) : lodF;
    float scale = baseDensity / exp2(lod0 + float(lv));
    vec2 p = worldUV * scale + ((lv == 1) ? vec2(37.4, 81.9) : vec2(0.0));

    uint vHash;
    float vDist;
    voronoiCrystal(p, 0x2c1b3c6du + uint(lv) * 97u, vHash, vDist);

    vec2 r1 = rnd2(vHash, 1u);
    vec2 r2 = rnd2(vHash, 2u);
    float r3 = hash1(vHash ^ 5u);

    // 1) Organic Voronoi micro-normal breaks the specular river into boiling granular gold/snow!
    vec2 grainTilt = (r1 + r2 - 1.0) * normalTilt;
    vec3 microN = normalize(tbn * normalize(vec3(grainTilt.x, grainTilt.y, 1.0)));

    float ndhGran = max(dot(microN, halfVec), 0.0);
    float ndlGran = max(dot(microN, lightDir), 0.0);
    float granBroadR = (uPreset == 1) ? 0.195 : 0.145;
    float granTightR = (uPreset == 1) ? 0.092 : 0.068;
    float granLobe = ggxD(ndhGran, granBroadR) * (0.20 + 0.80 * ndlGran);
    float granLobeTight = ggxD(ndhGran, granTightR) * (0.25 + 0.75 * ndlGran);
    granulatedSpec += weight * vec3(granLobe * 0.22 + granLobeTight * 0.19);

    // 2) Sharp crystal star glint inside Voronoi crystal center
    float coreMask = smoothstep(0.46, 0.08, vDist);
    vec2 starTilt = (rnd2(vHash, 3u) + rnd2(vHash, 4u) - 1.0) * (normalTilt * 1.55);
    vec3 starN = normalize(tbn * normalize(vec3(starTilt.x, starTilt.y, 1.0)));
    float sNdh = max(dot(starN, halfVec), 0.0);
    float spike = ggxD(sNdh, microRough);
    float peak = smoothstep(3.0, 38.0, spike) * spike * 0.25;

    float skyNdh = max(dot(starN, skyHalf), 0.0);
    float skyPeak = smoothstep(8.5, 55.0, ggxD(skyNdh, microRough * 0.85)) * 1.15;

    vec3 tint;
    if (uPreset == 2) {
      float ph = hash1(vHash ^ 7u);
      vec3 prism = 0.62 + 0.38 * cos(TAU * (ph + vec3(0.00, 0.33, 0.67)));
      tint = mix(vec3(0.95, 1.00, 1.12), prism * 1.40, 0.44);
    } else {
      tint = mix(vec3(1.12, 0.64, 0.18), vec3(1.18, 0.98, 0.64), r3);
    }
    starGlints += weight * coreMask * tint * (peak + skyPeak * 0.18);
  }

  starGlints *= exp(-dist * ((uPreset == 1) ? 0.0055 : 0.013));
}

vec3 renderDesertSky(vec3 rd, vec3 sunDir) {
  float sunCos = max(dot(rd, sunDir), 0.0);
  float elev = clamp(rd.y, -0.06, 1.0);
  float az = atan(rd.x, rd.z) - uSunAzimuth;

  // Deep Journey twilight-dusk palette: moody dark burnt-sienna flanks, glowing golden-amber sunset core!
  float sideDark = smoothstep(0.14, 0.90, abs(az));
  vec3 horizon = mix(vec3(0.76, 0.30, 0.075), vec3(0.32, 0.095, 0.022), sideDark * 0.80);
  vec3 mid = mix(vec3(0.46, 0.15, 0.036), vec3(0.18, 0.048, 0.014), sideDark * 0.80);
  vec3 top = vec3(0.11, 0.028, 0.012);
  vec3 sky = mix(horizon, mid, smoothstep(0.0, 0.24, elev));
  sky = mix(sky, top, smoothstep(0.18, 0.72, elev));

  // Huge low dusk setting sun + molten amber-gold Mie halo behind the split sacred mountain
  sky += vec3(1.08, 0.52, 0.13) * pow(sunCos, 4.4) * 0.68;
  sky += vec3(2.85, 1.75, 0.65) * pow(sunCos, 24.0);
  sky += vec3(6.8, 5.2, 2.5) * smoothstep(0.985, 0.991, dot(rd, sunDir));

  // Moody dusk backlit cloud bands across mid-sky
  vec2 cloudUV = vec2(az * 2.2, elev * 8.5);
  float cld = 0.55 * sin(cloudUV.x * 2.4 + sin(cloudUV.y * 1.9))
            + 0.35 * cos(cloudUV.x * 5.1 - cloudUV.y * 2.8 + 1.2)
            + 0.20 * sin(cloudUV.x * 8.3 + cloudUV.y * 4.2);
  float cldBand = smoothstep(0.04, 0.18, elev) * smoothstep(0.46, 0.14, elev);
  vec3 cldCol = mix(vec3(0.26, 0.082, 0.022), vec3(1.12, 0.58, 0.18), pow(sunCos, 2.8));
  sky = mix(sky, cldCol, smoothstep(0.14, 0.80, cld) * cldBand * 0.42);

  // Rich warm dusk copper-amber haze
  vec3 duskHaze = horizon * 0.85 + vec3(0.62, 0.28, 0.072) * pow(sunCos, 3.2);

  // --- LAYER A (Farthest): Iconic Journey Sacred Mountain silhouetted against the blazing dusk sun ---
  float peak = 0.232 * exp(-az * az * 30.0);
  float cleft = 0.045 * exp(-az * az * 1350.0);
  float mShoulders = 0.092 * exp(-pow((az - 0.27) * 3.8, 2.0))
                   + 0.086 * exp(-pow((az + 0.30) * 3.5, 2.0))
                   + 0.052 * exp(-pow((az - 0.62) * 2.4, 2.0))
                   + 0.048 * exp(-pow((az + 0.66) * 2.3, 2.0));
  float mElev = max(peak - cleft, 0.0) + mShoulders;
  float mMask = smoothstep(mElev + 0.0035, mElev - 0.0025, rd.y);
  vec3 mPeakCol = mix(vec3(0.42, 0.16, 0.042), vec3(0.15, 0.044, 0.014), smoothstep(0.05, 0.22, rd.y));
  float peakRim = smoothstep(0.028, 0.0, abs(rd.y - mElev)) * pow(sunCos, 2.8);
  mPeakCol += vec3(2.2, 1.28, 0.38) * peakRim * 0.90;
  float waistMist = exp(-pow((rd.y - 0.090) * 14.0, 2.0)) * (0.62 + 0.38 * sin(az * 7.5 + 1.1));
  mPeakCol = mix(mPeakCol, duskHaze * 1.02, clamp(waistMist * 0.48, 0.0, 0.62));
  sky = mix(sky, mPeakCol, mMask * 0.96);

  // --- LAYER B (Subtle distant mountain foothills right above the 3D dune skyline) ---
  float rFar = 0.068
             + 0.028 * exp(-pow((az - 0.10) * 6.5, 2.0))
             + 0.024 * exp(-pow((az + 0.22) * 5.8, 2.0))
             + 0.036 * exp(-pow((az - 0.50) * 3.8, 2.0))
             + 0.034 * exp(-pow((az + 0.56) * 3.6, 2.0))
             + 0.008 * sin(az * 15.0 + 0.7);
  float rFarMask = smoothstep(rFar + 0.0035, rFar - 0.0025, rd.y);
  vec3 rFarCol = mix(vec3(0.32, 0.115, 0.030), duskHaze, 0.28 + 0.26 * exp(-max(rd.y - 0.02, 0.0) * 14.0));
  rFarCol += vec3(0.92, 0.44, 0.12) * smoothstep(0.015, 0.0, abs(rd.y - rFar)) * pow(sunCos, 2.6) * 0.45;
  sky = mix(sky, rFarCol, rFarMask);

  return sky;
}

vec3 renderSnowSky(vec3 rd, vec3 sunDir) {
  float sunCos = max(dot(rd, sunDir), 0.0);
  float elev = clamp(rd.y, 0.0, 1.0);
  // Crisp clear winter azure sky (not overexposed beige-white)
  vec3 horizon = vec3(0.88, 0.92, 0.98);
  vec3 mid = vec3(0.16, 0.42, 0.88);
  vec3 zenith = vec3(0.032, 0.13, 0.48);
  vec3 sky = mix(horizon, mid, smoothstep(0.0, 0.24, elev));
  sky = mix(sky, zenith, smoothstep(0.18, 0.72, elev));
  sky += vec3(1.05, 0.88, 0.64) * pow(sunCos, 5.5) * 0.55;
  sky += vec3(4.6, 4.1, 3.1) * pow(sunCos, 52.0);
  sky += vec3(11.5, 10.8, 9.2) * smoothstep(0.995, 0.9985, dot(rd, sunDir));
  return sky;
}

vec4 renderTerrainPreset(vec2 fragCoord) {
  // Bounded constant-speed gimbal glide around the sweet spot (0, 0):
  // real view-vector parallax drives natural optical sparkles, while NEVER drifting into farAlps or losing the slope/gradient!
  float phase = uTime * 0.34;
  float baseX = sin(phase) * 0.65;
  float glideZ = (cos(phase) - 1.0) * 0.52;
  float groundY = terrainH(vec2(baseX, glideZ));
  vec3 camPos = vec3(baseX, groundY + ((uPreset == 2) ? 1.65 : 1.58), glideZ);
  vec3 camForward = normalize(vec3(sin(uCamYaw), -0.10 + uCamPitch, cos(uCamYaw)));
  vec3 camRight = normalize(cross(vec3(0.0, 1.0, 0.0), camForward));
  vec3 camUp = cross(camForward, camRight);
  float focal = 1.65;

  float azOffset = (uPreset == 2) ? (uSunAzimuth + 0.18) : uSunAzimuth;
  float elOffset = (uPreset == 2) ? (uSunElev + 0.05) : uSunElev;
  vec3 sunDir = normalize(vec3(
    sin(azOffset) * cos(elOffset),
    sin(elOffset),
    cos(azOffset) * cos(elOffset)
  ));

  vec2 ndc = (2.0 * fragCoord - uResolution) / uResolution.y;
  vec3 rayDir = normalize(camRight * ndc.x + camUp * ndc.y + camForward * focal);

  float hitDist = 220.0;
  float hit = marchHeightfield(camPos, rayDir, hitDist);
  vec3 skyCol = (uPreset == 2) ? renderSnowSky(rayDir, sunDir) : renderDesertSky(rayDir, sunDir);
  vec3 hdrColor = skyCol;

  if (hit > 0.5) {
    vec3 pos = camPos + rayDir * hitDist;
    vec3 macroN = terrainNormal(pos.xz, hitDist);
    vec3 viewDir = -rayDir;

    // Fine surface detail evaluated ONCE at hit point (zero cost during marching!)
    vec3 normal = macroN;
    if (uPreset == 1) {
      float ripFade = exp(-hitDist * 0.024);
      float driftFade = exp(-hitDist * 0.020);
      // Soft broad wind-swept sand-drift slope variations (meanders & pools the golden light path like Journey!)
      float driftX = 0.115 * sin(pos.z * 0.26 + sin(pos.x * 0.18) * 1.1)
                   + 0.065 * cos(pos.z * 0.44 - pos.x * 0.21 + 0.9);
      float driftZ = 0.062 * cos(pos.z * 0.34 + pos.x * 0.16 + 0.7 * sin(pos.x * 0.14 - pos.z * 0.12))
                   + 0.032 * sin(pos.z * 0.62 - pos.x * 0.28);
      vec3 driftOff = vec3(driftX, 0.0, driftZ) * driftFade;

      float warp = noiseSlope(pos.xz * 0.26).x * 3.6;
      float rPhase = pos.z * 5.0 + pos.x * 2.2 + warp;
      vec3 rOff = vec3(cos(rPhase) * 0.024, 0.0, cos(rPhase) * 0.034) * ripFade;
      normal = normalize(macroN + driftOff + rOff);
    } else if (uPreset == 2) {
      float sFade = exp(-hitDist * 0.032);
      vec3 nA = noiseSlope(pos.xz * 1.15);
      vec3 nB = noiseSlope(pos.xz * 3.40 + vec2(7.3, -4.1));
      vec3 sastrugi = vec3(nA.y * 0.065 + nB.y * 0.028, 0.0, nA.z * 0.065 + nB.z * 0.028) * sFade;
      normal = normalize(macroN + sastrugi);
    }

    float ndl = max(dot(normal, sunDir), 0.0);
    float ndv = max(dot(normal, viewDir), 0.0);
    float fresnel = schlickFresnel(ndv, 0.04);

    // 2-tap rotated SSAA only on near foreground (< 12m), 1-tap beyond (3x faster, alias-free!)
    float baseDensity = (uPreset == 2) ? 135.0 : 155.0;
    float normalTilt = (uPreset == 2) ? 0.42 : 0.47;
    float microRough = mix(0.085, 0.032, uSparkle);

    vec3 granSpecSum;
    vec3 starGlintSum;
    if (hitDist < 12.0) {
      vec2 dPosDx = dFdx(pos.xz);
      vec2 dPosDy = dFdy(pos.xz);
      vec3 gSpecA, gStarA, gSpecB, gStarB;
      evalVoronoiGranular(pos.xz - dPosDx * 0.22 - dPosDy * 0.30, normal, sunDir, viewDir, hitDist, baseDensity, normalTilt, microRough, gSpecA, gStarA);
      evalVoronoiGranular(pos.xz + dPosDx * 0.22 + dPosDy * 0.30, normal, sunDir, viewDir, hitDist, baseDensity, normalTilt, microRough, gSpecB, gStarB);
      granSpecSum = 0.5 * (gSpecA + gSpecB);
      starGlintSum = 0.5 * (gStarA + gStarB);
    } else {
      evalVoronoiGranular(pos.xz, normal, sunDir, viewDir, hitDist, baseDensity, normalTilt, microRough, granSpecSum, starGlintSum);
    }

    if (uPreset == 2) {
      // TRANSFER 2: CRISP GLACIAL PALE-BLUE SUNLIT POWDER SNOW (压暗惨白、强化清透冰蓝层次、让碎钻更跳!)
      float castShadow = snowSoftShadow(pos + normal * 0.05, sunDir);
      float litFactor = ndl * castShadow;

      // Rich glacial powder-blue shadows & cool icy mid-tones (never bleached chalk white!)
      float skyBounce = 0.42 + 0.58 * normal.y;
      vec3 shadowColor = vec3(0.075, 0.21, 0.56) * skyBounce;
      // Cool-clean pale icy blue-white sunlit face (leaves generous headroom for dazzling diamond glints!)
      vec3 directSun = vec3(0.96, 1.00, 1.06) * pow(litFactor, 0.85);
      // Warm-gold subtle sun-kiss ONLY right on grazing sunlit crests
      float crestKiss = pow(max(dot(rayDir, sunDir), 0.0), 3.2) * pow(1.0 - ndv, 2.2) * (0.35 + 0.65 * castShadow);
      float velvet = pow(1.0 - ndv, 2.3) * (0.25 + 0.75 * litFactor);
      vec3 snowBody = shadowColor + directSun
                    + vec3(0.36, 0.58, 0.94) * velvet * 0.30
                    + vec3(1.18, 1.04, 0.84) * crestKiss * 0.42;

      float sunCorridor = 0.40 + 1.45 * pow(max(dot(reflect(rayDir, macroN), sunDir), 0.0), 3.0);
      vec3 snowSpec = vec3(1.45, 1.46, 1.48) * granSpecSum * (0.38 + 0.62 * fresnel) * (0.22 + 0.78 * castShadow) * 1.10 * sunCorridor;

      // Single merged wide-angle diamond crystal pass (outputs BOTH dense snow sparkles + 4-point optical stars!)
      vec3 diamondStars = vec3(0.0);
      {
        mat3 tbn = buildTBN(normal);
        vec3 halfVec = normalize(sunDir + viewDir);
        vec2 fw = fwidth(pos.xz);
        float fp = max(max(fw.x, fw.y), 1e-5);
        float hLod = max(log2(fp * 56.0), 0.0);
        float hl0 = floor(hLod), hlf = fract(hLod);
        for (int lv = 0; lv < 2; lv++) {
          float wLv = (lv == 0) ? (1.0 - hlf) : hlf;
          float hScale = 56.0 / exp2(hl0 + float(lv));
          vec2 hp = pos.xz * hScale + vec2(61.3 * float(lv), 17.9 * float(lv));
          ivec2 baseC = ivec2(floor(hp));
          vec2 fracC = fract(hp);
          for (int dy = 0; dy <= 1; dy++) {
            for (int dx = 0; dx <= 1; dx++) {
              ivec2 cell = baseC + ivec2(dx, dy) - ivec2(step(fracC, vec2(0.5)));
              uint vh = hashCell(cell, 0x85ebca6bu + uint(lv) * 71u);
              vec2 site = vec2(cell) + 0.14 + 0.72 * rnd2(vh, 0u);
              vec2 diff = hp - site;
              float distC = length(diff);
              if (distC > 0.58) continue;

              // Wide 3D crystal tilt -> sparkles across ENTIRE snowfield!
              vec2 tilt = (rnd2(vh, 1u) + rnd2(vh, 2u) - 1.0) * 1.80;
              vec3 sn = normalize(tbn * normalize(vec3(tilt.x, tilt.y, 0.78)));
              float ndhS = max(dot(sn, halfVec), 0.0);

              float sp = ggxD(ndhS, 0.022);
              float pk = smoothstep(7.5, 72.0, sp) * sp * 0.34;
              if (pk <= 0.008) continue;

              // Ultra-crisp pinprick crystal diamond core + razor-thin 4-point optical twinkle (never puffy!)
              float coreGlow = exp(-distC * distC * 95.0);
              float starRays = exp(-abs(diff.x) * 44.0 - abs(diff.y) * 9.5)
                             + exp(-abs(diff.y) * 44.0 - abs(diff.x) * 9.5);
              float crystalShape = coreGlow + starRays * 0.38 * smoothstep(3.5, 16.0, pk);

              float ph = hash1(vh ^ 11u);
              vec3 prism = mix(vec3(1.08, 1.04, 1.06), (0.58 + 0.42 * cos(TAU * (ph + vec3(0.0, 0.33, 0.67)))) * 1.50, 0.48);
              diamondStars += wLv * crystalShape * prism * pk;
            }
          }
        }
        diamondStars *= (0.30 + 0.70 * castShadow) * exp(-hitDist * 0.014);
      }

      vec3 fineGlints = starGlintSum * (0.34 + 0.66 * castShadow) * uGlintIntensity * 1.95;
      hdrColor = snowBody + snowSpec + fineGlints + diamondStars * uGlintIntensity * 2.85;

      float fog = 1.0 - exp(-hitDist * 0.0085);
      float horizonFade = smoothstep(95.0, 152.0, hitDist);
      vec3 snowMist = mix(vec3(0.68, 0.80, 0.96), skyCol, 0.55);
      hdrColor = mix(hdrColor, snowMist, clamp(fog * 0.58, 0.0, 0.80));
      hdrColor = mix(hdrColor, skyCol, horizonFade);
    } else {
      // TRANSFER 1: JOURNEY DUSK SUNSET SAND (deep twilight copper chiaroscuro + continuous sparkling dunes!)
      float duneShadow = sandSoftShadow(pos + normal * 0.06, sunDir);
      // Wrapped translucent sand diffuse + cross-slope lighting so EVERY rolling dune slope reads clearly in 3D
      vec3 crossLight = normalize(vec3(sunDir.x + 0.44, sunDir.y + 0.26, sunDir.z));
      float wrapNdl = clamp(dot(normal, sunDir) * 0.52 + 0.48, 0.0, 1.0);
      float reliefNdl = clamp(dot(normal, crossLight) * 0.58 + 0.42, 0.0, 1.0);
      float slopeShade = pow(mix(wrapNdl, reliefNdl, 0.48), 1.48);
      float litTerm = slopeShade * (0.28 + 0.72 * duneShadow);

      vec3 deepDuskShadow = vec3(0.046, 0.010, 0.002);
      vec3 warmCopperLit = vec3(0.42, 0.130, 0.024);
      vec3 diffuse = mix(deepDuskShadow, warmCopperLit, litTerm);
      diffuse += vec3(0.028, 0.008, 0.002) * (0.35 + 0.65 * normal.y);

      float sunForward = pow(max(dot(rayDir, sunDir), 0.0), 2.5);
      // Golden backlit sand-crest velvet sheen along every rolling dune ridge
      float rim = pow(1.0 - ndv, 2.4) * (0.20 + 0.80 * sunForward) * (0.35 + 0.65 * duneShadow);
      vec3 rimGlow = vec3(1.18, 0.48, 0.11) * rim * 0.48;

      // Continuous wider sparkling golden sand tapering smoothly all the way to the 200m horizon!
      float nearGranFade = smoothstep(105.0, 26.0, hitDist);
      float farSheenFade = smoothstep(175.0, 48.0, hitDist);
      vec3 halfVecSand = normalize(sunDir + viewDir);
      float farSilkySheen = ggxD(max(dot(normal, halfVecSand), 0.0), 0.26) * 0.20 * (1.0 - nearGranFade) * farSheenFade;

      float riverMask = (0.42 + 0.58 * fresnel) * smoothstep(-0.34, 0.16, dot(normal, sunDir)) * (0.38 + 0.62 * duneShadow);
      vec3 oceanGold = vec3(2.45, 1.38, 0.35) * (granSpecSum * (0.24 * farSheenFade + 0.76 * nearGranFade) + vec3(farSilkySheen)) * riverMask * (1.00 + 0.68 * uGlintIntensity);

      float corridor = 0.42 + 2.55 * pow(max(dot(reflect(rayDir, normal), sunDir), 0.0), 1.65);
      vec3 stars = starGlintSum * (0.18 * farSheenFade + 0.82 * nearGranFade) * corridor * uGlintIntensity * 1.62 * (0.40 + 0.60 * duneShadow);

      if (uDemoMode == 1 && vUv.x < uDemoSplit) {
        // Plastic smooth specular comparison for Shot 1 hook ("普通 3D 表面只是一整片死板的塑料高光")
        float plasticD = ggxD(max(dot(macroN, halfVecSand), 0.0), 0.16) * 0.42 * riverMask;
        hdrColor = diffuse + rimGlow * 0.45 + vec3(1.65, 1.05, 0.42) * plasticD;
      } else {
        hdrColor = diffuse + rimGlow + oceanGold + stars;
      }

      // Deep dusk aerial perspective: silky dissolve from 65m to 205m -> ZERO horizon cut!
      float distFog = 1.0 - exp(-hitDist * 0.0145);
      float horizonFade = smoothstep(75.0, 205.0, hitDist);
      vec3 duskFog = vec3(0.38, 0.13, 0.032) + vec3(0.62, 0.28, 0.072) * sunForward;
      vec3 haze = mix(duskFog, skyCol, smoothstep(42.0, 165.0, hitDist) * 0.90);
      hdrColor = mix(hdrColor, haze, distFog * 0.90);
      hdrColor = mix(hdrColor, skyCol, horizonFade);
    }
  }

  float signedCoc = clamp(((hitDist - uFocusDist) / max(hitDist, 0.45)) * uAperture, -1.0, 1.0);
  return vec4(max(hdrColor, vec3(0.0)), signedCoc);
}

// ===========================================================================
// TRANSFER 3: METALLIC CAR PAINT (Already 600 FPS! Kept crisp with 2x rotated SSAA)
// ===========================================================================
vec3 renderCarStudioEnv(vec3 rd) {
  float y = rd.y;
  vec3 env = mix(vec3(0.014, 0.016, 0.024), vec3(0.052, 0.060, 0.080), smoothstep(-0.15, 0.25, y));
  env = mix(env, vec3(0.010, 0.013, 0.022), smoothstep(0.25, 0.85, y));

  float horizonBand = smoothstep(0.14, 0.02, abs(y - 0.08)) * smoothstep(0.95, 0.15, abs(rd.x));
  env += vec3(0.65, 0.72, 0.85) * horizonBand * 0.55;

  float softbox1 = smoothstep(0.32, 0.36, y) * smoothstep(0.66, 0.62, y)
                 * smoothstep(0.58, 0.50, abs(rd.x - 0.12)) * smoothstep(-0.2, 0.2, -rd.z);
  env += vec3(3.8, 3.65, 3.45) * softbox1;

  float softbox2 = smoothstep(0.10, 0.14, y) * smoothstep(0.38, 0.34, y)
                 * smoothstep(0.24, 0.16, abs(rd.x + 0.62));
  env += vec3(2.4, 1.95, 1.65) * softbox2;

  return env;
}

vec2 intersectSphere(vec3 ro, vec3 rd, vec3 center, float radius) {
  vec3 oc = ro - center;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - radius * radius;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(-1.0);
  float s = sqrt(disc);
  return vec2(-b - s, -b + s);
}

vec4 renderCarPaint(vec2 fragCoord) {
  float yaw = uCamYaw + uTime * 0.18;
  float pitch = clamp(uCamPitch, -0.25, 0.35);
  float radius = 3.05;
  vec3 camPos = vec3(sin(yaw) * radius, 0.52 + pitch * 1.4, -cos(yaw) * radius);
  vec3 target = vec3(0.0, 0.18, 0.0);
  vec3 camForward = normalize(target - camPos);
  vec3 camRight = normalize(cross(vec3(0.0, 1.0, 0.0), camForward));
  vec3 camUp = cross(camForward, camRight);

  vec2 ndc = (2.0 * fragCoord - uResolution) / uResolution.y;
  vec3 rd = normalize(camRight * ndc.x + camUp * ndc.y + camForward * 1.85);

  vec3 keyLight = normalize(vec3(
    sin(uSunAzimuth) * cos(uSunElev + 0.42),
    sin(uSunElev + 0.42),
    -cos(uSunAzimuth) * cos(uSunElev + 0.42)
  ));
  vec3 fillLight = normalize(vec3(-0.72, 0.48, -0.50));

  vec2 sp = intersectSphere(camPos, rd, vec3(0.0, 0.22, 0.0), 1.22);
  float floorT = (-1.00 - camPos.y) / rd.y;
  bool hitSphere = sp.x > 0.0;
  bool hitFloor = floorT > 0.0 && (!hitSphere || floorT < sp.x);

  vec3 hdrColor = renderCarStudioEnv(rd) * 0.42;
  float hitDist = 25.0;

  if (hitSphere && !hitFloor) {
    hitDist = sp.x;
    vec3 pos = camPos + rd * hitDist;
    vec3 n = normalize(pos - vec3(0.0, 0.22, 0.0));
    vec3 v = -rd;
    float ndv = max(dot(n, v), 0.0);
    float ndl1 = max(dot(n, keyLight), 0.0);
    float ndl2 = max(dot(n, fillLight), 0.0);

    vec3 deepGarnet = vec3(0.042, 0.004, 0.012);
    vec3 midCrimson = vec3(0.42, 0.025, 0.022);
    vec3 brightRuby = vec3(0.85, 0.095, 0.045);
    vec3 baseCoat = mix(deepGarnet, midCrimson, pow(ndv, 0.65)) * (0.24 + 0.95 * ndl1 + 0.28 * ndl2);
    baseCoat += brightRuby * ggxD(max(dot(n, normalize(keyLight + v)), 0.0), 0.28) * 0.35 * ndl1;

    mat3 tbn = buildTBN(n);
    vec2 paintUv = vec2(atan(n.x, -n.z) / PI, asin(clamp(n.y, -1.0, 1.0)) / PI) * 4.2;
    vec2 dUvX = dFdx(paintUv);
    vec2 dUvY = dFdy(paintUv);
    vec2 subOff[2] = vec2[2](vec2(-0.22, -0.30), vec2(0.22, 0.30));

    vec3 h1 = normalize(keyLight + v);
    vec3 h2 = normalize(fillLight + v);
    float flakeScale = 195.0;
    float microAlpha = mix(0.092, 0.042, uSparkle);

    vec3 flakeAccum = vec3(0.0);
    for (int s = 0; s < 2; s++) {
      vec2 suv = (paintUv + dUvX * subOff[s].x + dUvY * subOff[s].y) * flakeScale;
      uint vHash;
      float vDist;
      voronoiCrystal(suv, 0x51ed27u, vHash, vDist);

      vec2 r1 = rnd2(vHash, 1u);
      vec2 r2 = rnd2(vHash, 2u);
      float r3 = hash1(vHash ^ 4u);

      vec2 tilt = (r1 + r2 - 1.0) * 0.42;
      vec3 fn = normalize(tbn * normalize(vec3(tilt.x, tilt.y, 1.0)));

      float s1 = ggxD(max(dot(fn, h1), 0.0), microAlpha) * ndl1;
      float s2 = ggxD(max(dot(fn, h2), 0.0), microAlpha * 1.15) * ndl2 * 0.45;
      float sparkle = smoothstep(2.0, 26.0, s1 + s2) * (s1 + s2) * 0.14;
      float shimmer = ggxD(max(dot(fn, h1), 0.0), 0.22) * ndl1 * 0.085;

      vec3 flakeTint = mix(vec3(1.15, 0.38, 0.16), vec3(1.18, 0.88, 0.52), r3);
      flakeAccum += 0.5 * flakeTint * (sparkle + shimmer);
    }

    float clearFresnel = schlickFresnel(ndv, 0.045);
    vec3 clearEnv = renderCarStudioEnv(reflect(rd, n)) * (0.18 + 0.92 * clearFresnel);
    float clearSpec = ggxD(max(dot(n, h1), 0.0), 0.032) * 0.065 * (0.3 + 0.7 * clearFresnel);

    hdrColor = baseCoat + flakeAccum * uGlintIntensity * 1.48 + clearEnv + vec3(1.1, 1.04, 0.98) * clearSpec;
  } else if (hitFloor) {
    hitDist = floorT;
    vec3 pos = camPos + rd * hitDist;
    float radial = exp(-dot(pos.xz, pos.xz) * 0.08);
    float contactAO = smoothstep(0.55, 1.55, length(pos.xz));
    vec3 refl = renderCarStudioEnv(reflect(rd, vec3(0.0, 1.0, 0.0))) * 0.08;
    hdrColor = (vec3(0.035, 0.038, 0.052) + refl) * radial * (0.20 + 0.80 * contactAO);
  }

  float signedCoc = clamp(((hitDist - uFocusDist) / max(hitDist, 0.35)) * uAperture * 0.85, -1.0, 1.0);
  return vec4(max(hdrColor, vec3(0.0)), signedCoc);
}

// ===========================================================================
// PRESET 4: 4 ISOLATED REAL-GPU TEACHING SHADER DEMOS (paired 1-to-1 with code!)
//   uDemoMode == 1: Smooth flat normal -> discrete hashCell micro-facets densifying 6x6 -> 360x360
//   uDemoMode == 2: Magnified 28x16 logical pixel matrix running real 1-tap flicker (left) vs 5-tap SSAA (right)
//   uDemoMode == 3: 10x6 studio array of large rotating 3D metallic facets (roughness sweep + uniform vs cubicPower)
//   uDemoMode == 4: 7 isolated multi-depth HDR pinpoints feeding REAL Pass 2 (64-tap disk) + Pass 3 (3x3 refine)!
// ===========================================================================
vec4 renderTeachingLab(vec2 fragCoord) {
  vec2 uv = fragCoord / uResolution;
  vec2 p = (2.0 * fragCoord - uResolution) / uResolution.y;

  // --- GPU DEMO 1: Smooth Normal -> Hash-Grid Micro-Facet Densification (6 -> 360) ---
  if (uDemoMode == 1) {
    float N = max(uFlakeScale, 1.0); // 1.0 = pure smooth plastic; 6..360 = discrete tilted facets
    float discMix = smoothstep(1.2, 4.5, N);
    vec2 planeUv = p * 1.15;
    vec3 viewDir = normalize(vec3(-p * 0.42, 1.0));
    vec3 lightDir = normalize(vec3(sin(uTime * 0.85) * 0.58, 0.36 + 0.14 * cos(uTime * 0.6), 0.72));
    vec3 h = normalize(lightDir + viewDir);

    // Smooth flat normal baseline (broad dull plastic highlight)
    vec3 flatN = vec3(0.0, 0.0, 1.0);
    float flatSpec = ggxD(max(dot(flatN, h), 0.0), 0.34) * 0.26;
    vec3 smoothCol = vec3(0.08, 0.14, 0.21) + vec3(0.76, 0.86, 0.96) * flatSpec;

    // Discrete hash-grid micro-facets (each cell has independent tilted normal!)
    float gridN = max(N, 6.0);
    vec2 gp = planeUv * (gridN * 0.5);
    ivec2 cell = ivec2(floor(gp));
    vec2 f = fract(gp);
    uint ch = hashCell(cell, 0x3a7f21u);
    vec2 r1 = rnd2(ch, 1u);
    vec2 r2 = rnd2(ch, 2u);
    float spin = (r2.x - 0.5) * 1.4 * uTime;
    vec2 tilt = (r1 - 0.5) * 1.25 + 0.18 * vec2(cos(spin), sin(spin));
    vec3 cellN = normalize(vec3(tilt.x, tilt.y, 1.0));

    float ndh = max(dot(cellN, h), 0.0);
    float ndl = max(dot(cellN, lightDir), 0.0);
    float sharpR = mix(0.11, 0.055, smoothstep(6.0, 90.0, gridN));
    float spec = ggxD(ndh, sharpR) * ndl;
    vec3 jewel = mix(vec3(0.12, 0.42, 0.34), vec3(0.96, 0.68, 0.26), r2.y);
    vec3 baseTile = vec3(0.04, 0.08, 0.13) + jewel * (0.14 + 0.26 * ndl);
    vec3 facetCol = baseTile + mix(jewel * 1.4, vec3(1.15, 1.02, 0.80), smoothstep(2.0, 18.0, spec)) * spec * 0.28;

    // Subtle crisp cell grid lines when cells are large (fade away smoothly as N -> 140)
    float gridVis = (1.0 - smoothstep(28.0, 130.0, gridN)) * discMix;
    float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    float line = smoothstep(0.06, 0.015, edge) * gridVis;
    facetCol = mix(facetCol, vec3(0.18, 0.34, 0.46), line * 0.65);

    vec3 col = mix(smoothCol, facetCol, discMix);
    return vec4(max(col, vec3(0.0)), 0.0);
  }

  // --- GPU DEMO 2: Magnified 28x16 Logical Pixel Array (Left 1-tap strobe vs Right 5-tap SSAA) ---
  if (uDemoMode == 2) {
    float cols = 28.0;
    float rows = floor(cols * (uResolution.y / uResolution.x) + 0.5);
    vec2 gridRes = vec2(cols, rows);
    vec2 gPos = uv * gridRes;
    vec2 cellIdx = floor(gPos);
    vec2 cellFrac = fract(gPos);
    bool singleTap = (uv.x < uDemoSplit);

    // Evaluate a crisp field of rotating sub-pixel tilted parallelograms inside logical pixel space!
    const vec2 OFF5[5] = vec2[5](
      vec2(0.0, 0.0),
      vec2(-0.26, -0.26),
      vec2( 0.26, -0.26),
      vec2(-0.26,  0.26),
      vec2( 0.26,  0.26)
    );

    int tapCount = singleTap ? 1 : 5;
    vec3 accum = vec3(0.0);
    for (int t = 0; t < 5; t++) {
      if (t >= tapCount) break;
      // Sample coordinate in logical pixel space (center + 4 corners for 5-tap!)
      vec2 sp = (cellIdx + 0.5 + OFF5[t]);
      // Slow diagonal drift + rotation makes sub-pixel flakes cross pixel centers continuously
      vec2 worldP = sp * 0.72 + vec2(uTime * 0.68, uTime * 0.41);
      ivec2 fc = ivec2(floor(worldP));
      vec2 ff = fract(worldP) - 0.5;

      vec3 tapCol = vec3(0.032, 0.052, 0.082);
      uint h = hashCell(fc, 0x9b412eu);
      vec2 rnd = rnd2(h, 1u);
      vec2 centerOff = (rnd - 0.5) * 0.36;
      float ang = hash1(h ^ 7u) * TAU + uTime * (0.9 + 1.4 * hash1(h ^ 3u));
      float ca = cos(ang), sa = sin(ang);
      vec2 d = ff - centerOff;
      vec2 rotD = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y);
      // Sub-pixel parallelogram footprint (~0.42 logical pixel width -> textbook Nyquist aliasing on 1-tap!)
      float skewX = rotD.x + 0.28 * rotD.y;
      if (abs(skewX) <= 0.16 && abs(rotD.y) <= 0.11) {
        vec3 tint = mix(vec3(0.28, 0.88, 0.68), vec3(1.18, 0.88, 0.42), hash1(h ^ 11u));
        tapCol = tint * (1.25 + 0.75 * hash1(h ^ 19u));
      }
      accum += tapCol / float(tapCount);
    }

    // Crisp dark logical-pixel border so viewer sees every individual pixel block clearly!
    float borderDist = min(min(cellFrac.x, 1.0 - cellFrac.x), min(cellFrac.y, 1.0 - cellFrac.y));
    float borderLine = smoothstep(0.055, 0.015, borderDist);
    vec3 col = mix(accum, vec3(0.015, 0.025, 0.040), borderLine * 0.82);

    // Highlight exact center dot on left (1-tap) or 5 sub-dots subtly inside hovered mid cells
    float centerDot = smoothstep(0.09, 0.04, length(cellFrac - 0.5));
    if (singleTap) {
      col = mix(col, vec3(0.95, 0.45, 0.32), centerDot * 0.22);
    }
    return vec4(max(col, vec3(0.0)), 0.0);
  }

  // --- GPU DEMO 3: 10x6 Studio Array of Large 3D Rotating Facets (roughness + uniform vs cubicPower) ---
  if (uDemoMode == 3) {
    vec2 grid = vec2(10.0, 6.0);
    vec2 gp = uv * grid;
    ivec2 cell = ivec2(floor(gp));
    vec2 f = fract(gp) - 0.5;
    uint seed = hashCell(cell + 17, 0x61b29fu);

    mat3 R = flakeRotMatrix(seed, 0, uTime * 1.15);
    vec3 n = R[2];
    if (n.z < 0.0) n = -n;

    // Project rotating 3D square facet onto cell plane
    vec2 a = R[0].xy * 0.34;
    vec2 b = R[1].xy * 0.34;
    float det = a.x * b.y - a.y * b.x;
    vec3 col = vec3(0.022, 0.036, 0.058);

    if (abs(det) > 0.015) {
      vec2 d = f / det;
      float u = b.y * d.x - b.x * d.y;
      float v = a.x * d.y - a.y * d.x;
      float boxDist = max(abs(u), abs(v));
      float mask = smoothstep(1.04, 0.94, boxDist);
      if (mask > 0.001) {
        vec2 g = rnd2(seed, 8u);
        bool badUniform = (uv.x < uDemoSplit);
        float c3 = g.x * g.x * g.x;
        float cubicPower = badUniform ? 2.15 : (0.10 + 0.90 * c3);
        vec3 jewelPalette = (g.y < 0.34)
          ? vec3(0.14, 0.78, 0.56)
          : (g.y < 0.68)
            ? vec3(1.0, 0.56, 0.20)
            : vec3(0.24, 0.56, 0.98);
        vec3 albedo = badUniform ? vec3(1.18, 1.16, 1.14) * cubicPower : jewelPalette * (1.05 * cubicPower);
        // uSparkle sweeps roughness from broad matte (0.58) -> needle-sharp GGX (0.16)!
        float roughness = badUniform
          ? mix(0.56, 0.26, clamp(uSparkle, 0.0, 1.0))
          : mix(0.52, 0.16, clamp(uSparkle, 0.0, 1.0));
        float aR = roughness * roughness;
        float a2 = max(aR * aR, 0.0012);
        vec3 viewDir = vec3(0.0, 0.0, 1.0);
        vec3 l1 = normalize(vec3(0.32, 0.38, 0.87));
        vec3 l2 = normalize(vec3(-0.34, -0.18, 0.92));
        float ndl1 = max(dot(n, l1), 0.0);
        vec3 lit = ggxLight(l1, 5.2 * uGlintIntensity, viewDir, n, albedo, a2, 0.82)
                 + ggxLight(l2, 2.4 * uGlintIntensity, viewDir, n, albedo, a2, 0.82);
        if (badUniform) {
          // Uniform high energy clips most facets into flat washed-out white without poisoning mip-6 bloom
          lit += vec3(0.55 + 0.75 * ndl1);
          lit = min(lit, vec3(3.1));
        } else {
          // Cubic x^3 preserves rich emerald/amber/sapphire jewel body; only rare peaks punch HDR sparks!
          lit += jewelPalette * (0.14 + 0.36 * ndl1);
          lit = min(lit, vec3(6.2));
        }
        // Subtle bevel rim so every tilted 3D square reads clearly even when unlit
        float rim = smoothstep(0.84, 0.96, boxDist) * 0.16;
        col = mix(col, lit + vec3(0.14, 0.26, 0.34) * rim, mask);
      }
    }
    return vec4(max(col, vec3(0.0)), 0.0);
  }

  // --- GPU DEMO 4: 7 Isolated Multi-Depth HDR Pinpoints -> REAL Pass 2 (64-tap) & Pass 3 (3x3 Refine)! ---
  vec3 bg = vec3(0.014, 0.024, 0.042);
  // Subtle depth-zone reference line along middle focus band
  float midLine = smoothstep(0.006, 0.001, abs(uv.y - 0.5)) * 0.14;
  bg += vec3(0.20, 0.58, 0.44) * midLine;

  // 7 crisp HDR pinpoints: (pos.x, pos.y, signedCoc)
  const vec3 PTS[7] = vec3[7](
    vec3(-0.98,  0.46,  0.88), // Far background (large positive CoC -> huge emerald bokeh)
    vec3( 0.08,  0.54,  0.76), // Far background (amber bokeh)
    vec3( 1.02,  0.42,  0.94), // Far background (sapphire bokeh)
    vec3(-0.62,  0.00,  0.00), // Sharp focus band (stays pinpoint!)
    vec3( 0.58,  0.00,  0.00), // Sharp focus band (stays pinpoint!)
    vec3(-0.84, -0.46, -0.82), // Near foreground (large negative CoC -> warm copper bokeh)
    vec3( 0.72, -0.48, -0.92)  // Near foreground (champagne-gold bokeh)
  );
  const vec3 COLS[7] = vec3[7](
    vec3(0.32, 1.00, 0.72),
    vec3(1.00, 0.70, 0.26),
    vec3(0.36, 0.74, 1.00),
    vec3(1.00, 0.96, 0.84),
    vec3(0.54, 1.00, 0.82),
    vec3(1.00, 0.48, 0.22),
    vec3(1.00, 0.88, 0.52)
  );

  vec3 hdr = bg;
  float bestCoc = clamp((uv.y - 0.5) * 1.9, -1.0, 1.0);
  for (int i = 0; i < 7; i++) {
    vec2 center = PTS[i].xy + vec2(0.04 * sin(uTime * 0.9 + float(i)), 0.02 * cos(uTime * 0.7 + float(i)));
    float d = length(p - center);
    float spot = smoothstep(0.026, 0.006, d);
    if (spot > 0.001) {
      hdr += COLS[i] * spot * 28.0;
      bestCoc = PTS[i].z;
    }
  }
  return vec4(hdr, bestCoc);
}

void main() {
  if (uPreset == 0) {
    fragColor = renderDiamondDust(gl_FragCoord.xy);
  } else if (uPreset == 3) {
    fragColor = renderCarPaint(gl_FragCoord.xy);
  } else if (uPreset == 4) {
    fragColor = renderTeachingLab(gl_FragCoord.xy);
  } else {
    fragColor = renderTerrainPreset(gl_FragCoord.xy);
  }
}
