#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBokehTex;  // Pass 2 output (rgb = bokeh HDR, a = blurRadius)
uniform sampler2D uSceneTex;  // Pass 1 output (a = signed lens depth)
uniform vec2 uResolution;
uniform float uMaxBokehRadius;
uniform float uBloomThreshold;

float dofWeight(float centerBlur, float centerLens, float tapBlur, float tapLens) {
  float w = (tapLens < centerLens) ? (tapBlur / max(uMaxBokehRadius, 1e-4) * 3.5) : 1.0;
  if (!(centerBlur > tapBlur + 0.0022)) w = 1.0;
  return clamp(w, 0.0, 1.0);
}

// Pass 3: 3x3 depth-weighted Bokeh Refine (directly inspired by 7Xy3WW Buffer D)
// Smooths out inter-tap granularity inside large Bokeh discs while keeping focus edges razor-sharp!
vec3 refineBokeh3x3(vec2 uv) {
  float aspect = uResolution.x
    / uResolution.y;
  vec4 center =
    textureLod(uBokehTex, uv, 0.0);
  float cLens =
    textureLod(uSceneTex, uv, 0.0).a;
  vec3 totalRgb = vec3(0.0);
  float totalWeight = 0.0;
  float stepR = center.a * 0.105;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 off = vec2(
        float(dx) / aspect, float(dy)
      ) * stepR;
      vec2 suv = clamp(
        uv + off, 0.001, 0.999
      );
      vec4 nb =
        textureLod(uBokehTex, suv, 0.0);
      float nbLens =
        textureLod(uSceneTex, suv, 0.0).a;
      float w = dofWeight(
        center.a, cLens, nb.a, nbLens
      );
      totalRgb += nb.rgb * w;
      totalWeight += w;
    }
  }
  return totalRgb / max(totalWeight, 1e-6);
}

void main() {
  vec3 col = refineBokeh3x3(vUv);
  // Store thresholded HDR bloom energy in alpha (same trick as 7Xy3WW Buffer D!)
  vec3 excess = max(col - vec3(uBloomThreshold), vec3(0.0));
  float bloomLum = dot(excess, vec3(0.2126, 0.7152, 0.0722));
  fragColor = vec4(col, bloomLum);
}
