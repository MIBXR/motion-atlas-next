#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform vec2 uResolution;
uniform float uMaxBokehRadius; // screen-height UV units, e.g. 0.032

const float PI = 3.14159265359;

// Shirley's concentric map from [0,1]^2 to unit disk
vec2 concentricDisk(vec2 unitSquare) {
  float x = 2.0 * unitSquare.x - 1.0;
  float y = 2.0 * unitSquare.y - 1.0;
  if (x == 0.0 && y == 0.0) {
    return vec2(0.0);
  }
  float radius;
  float angle;
  if (x * x > y * y) {
    radius = x;
    angle = PI * 0.25 * (y / x);
  } else {
    radius = y;
    angle = PI * 0.5
      - PI * 0.25 * (x / y);
  }
  return vec2(cos(angle), sin(angle))
    * radius;
}

float blurOf(float lens) {
  return clamp(abs(lens), 0.0001, 1.0) * uMaxBokehRadius;
}

// Depth-aware anti-bleed weight (prevents sharp foreground leaking onto blurred background)
float dofWeight(float centerBlur, float centerLens, float tapBlur, float tapLens) {
  float w = (tapLens < centerLens) ? (tapBlur / max(uMaxBokehRadius, 1e-4) * 3.5) : 1.0;
  if (!(centerBlur > tapBlur + 0.0022)) w = 1.0;
  return clamp(w, 0.0, 1.0);
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec4 center = textureLod(uSceneTex, vUv, 0.0);
  float centerLens = center.a;
  float centerBlur = blurOf(centerLens);

  // Half-res 8x8 = 64-tap Shirley concentric disk paired with Pass 3 (3x3 refine)
  // Paired with Pass 3 (3x3 refine) and full-res sharp focus blend in Pass 4!
  vec4 total = vec4(0.0);
  float totalWeight = 0.0;

  float gatherR = max(centerBlur, uMaxBokehRadius * 0.16);
  const int GRID = 8;
  for (int row = 0; row < GRID; row++) {
    for (int col = 0; col < GRID; col++) {
      vec2 diskPos = concentricDisk((vec2(float(col), float(row)) + 0.5) / float(GRID));
      float tapDist = length(diskPos) * gatherR;
      vec2 sampleUv = vUv + vec2(diskPos.x / aspect, diskPos.y) * gatherR;
      if (any(lessThan(sampleUv, vec2(0.0))) || any(greaterThan(sampleUv, vec2(1.0)))) continue;

      float tapLens = textureLod(uSceneTex, sampleUv, 0.0).a;
      float tapBlur = blurOf(tapLens);

      float effectiveR = (tapLens < centerLens) ? tapBlur : min(tapBlur, centerBlur);
      float feather = max(uMaxBokehRadius * 0.07, 0.0010);
      float cover = smoothstep(tapDist - feather, tapDist + feather, effectiveR);
      if (cover <= 0.0001) continue;

      float w = cover * dofWeight(centerBlur, centerLens, tapBlur, tapLens);
      // Match mip smoothly so even largest far orbs are 100% ring-free glass
      float lod = clamp(effectiveR * 52.0, 0.0, 1.75);
      vec3 tapRgb = textureLod(uSceneTex, sampleUv, lod).rgb;

      total += vec4(tapRgb, tapBlur) * w;
      totalWeight += w;
    }
  }

  if (totalWeight > 1e-6) {
    vec4 blurred = total / totalWeight;
    float focusBlend = smoothstep(0.0004, 0.0028, max(centerBlur, blurred.a));
    fragColor = vec4(mix(center.rgb, blurred.rgb, focusBlend), blurred.a);
  } else {
    fragColor = vec4(center.rgb, centerBlur);
  }
}
