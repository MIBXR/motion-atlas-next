#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBaseTex;   // Sharp Pass 1 HDR (for Bokeh-off / left side of split)
uniform sampler2D uBokehTex;  // Refined Pass 3 Bokeh HDR (for Bokeh-on / right side of split)
uniform vec2 uResolution;
uniform int uDisplayMode;     // 0: Bokeh Off (Sharp), 1: Full Bokeh Pipeline, 2: Split Compare
uniform float uSplitPos;
uniform float uBloomStrength;
uniform float uBloomThreshold;
uniform float uChromaticAberration;
uniform float uExposure;
uniform float uFilmGrain;     // 0.0 = off, ~0.046 = authentic 35mm film grain strength
uniform float uBadBloom;      // 0.0 = off; >0.0 exposes low-mip white-blob bloom anti-pattern on left of uDemoSplit
uniform float uDemoSplit;     // 0..1 wipe divider
uniform float uGrainSplit;    // 0.0 = full frame; >0.0 applies grain only right of uGrainSplit
uniform float uLoupeAmt;      // 0.0 = off; >0.0 shows 2x circular film-grain magnifier loupe
uniform float uCocViz;        // 0.0 = off; >0.0 visualizes oblique signed CoC depth band

vec3 extractBright(vec3 hdr, float threshold) {
  float lum = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
  float knee = threshold * 0.45;
  float soft = clamp(lum - threshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 1e-5);
  float contrib = max(lum - threshold, soft) / max(lum, 1e-5);
  return hdr * contrib;
}

// Smooth radial chromatic aberration (subtle lens glass fringe on outer Bokeh orbs, inspired by 7Xy3WW)
vec3 sampleWithChromatic(sampler2D tex, vec2 uv, float strength) {
  vec3 base = textureLod(tex, uv, 0.0).rgb;
  if (strength <= 0.0001) return base;
  vec2 towardCenter = vec2(0.5) - uv;
  float red = 0.0;
  float blue = 0.0;
  for (int i = 0; i < 6; i++) {
    float disp = (float(i) * 2.0 + 0.5) * 0.00032 * strength;
    red  += textureLod(tex, clamp(uv - towardCenter * disp, 0.001, 0.999), 0.0).r;
    blue += textureLod(tex, clamp(uv + towardCenter * disp, 0.001, 0.999), 0.0).b;
  }
  return vec3(red / 6.0, base.g, blue / 6.0);
}

// Continuous 3x3 tent filter at exact 1-texel mip spacing -> silky zero-grid Bloom!
vec3 sampleSmoothMipBloom(sampler2D tex, vec2 uv, float mipLevel, float threshold) {
  vec2 d = (exp2(mipLevel) / uResolution) * 1.05;
  vec3 c  = extractBright(textureLod(tex, uv, mipLevel).rgb, threshold);
  vec3 n  = extractBright(textureLod(tex, clamp(uv + vec2( 0.0,  d.y), 0.002, 0.998), mipLevel).rgb, threshold);
  vec3 s  = extractBright(textureLod(tex, clamp(uv + vec2( 0.0, -d.y), 0.002, 0.998), mipLevel).rgb, threshold);
  vec3 e  = extractBright(textureLod(tex, clamp(uv + vec2( d.x,  0.0), 0.002, 0.998), mipLevel).rgb, threshold);
  vec3 w  = extractBright(textureLod(tex, clamp(uv + vec2(-d.x,  0.0), 0.002, 0.998), mipLevel).rgb, threshold);
  vec3 ne = extractBright(textureLod(tex, clamp(uv + vec2( d.x,  d.y), 0.002, 0.998), mipLevel).rgb, threshold);
  vec3 nw = extractBright(textureLod(tex, clamp(uv + vec2(-d.x,  d.y), 0.002, 0.998), mipLevel).rgb, threshold);
  vec3 se = extractBright(textureLod(tex, clamp(uv + vec2( d.x, -d.y), 0.002, 0.998), mipLevel).rgb, threshold);
  vec3 sw = extractBright(textureLod(tex, clamp(uv + vec2(-d.x, -d.y), 0.002, 0.998), mipLevel).rgb, threshold);
  return (c * 4.0 + (n + s + e + w) * 2.0 + (ne + nw + se + sw)) * (1.0 / 16.0);
}

// Delicate atmospheric wide Bloom ONLY (removed mip 1.8 which smeared crisp pinpricks into fat white blobs!)
// Directly matches 7Xy3WW's refined high-mip bloom philosophy!
vec3 sampleMultiScaleBloom(sampler2D tex, vec2 uv) {
  vec3 b2 = sampleSmoothMipBloom(tex, uv, 3.4, uBloomThreshold);
  vec3 b3 = sampleSmoothMipBloom(tex, uv, 4.8, uBloomThreshold * 0.90);
  vec3 b4 = sampleSmoothMipBloom(tex, uv, 6.0, uBloomThreshold * 0.80);
  return b2 * 0.32 + b3 * 0.36 + b4 * 0.30;
}

// ACES Filmic Tone Mapping
vec3 acesToneMap(vec3 color) {
  color = max(color, vec3(0.0));
  vec3 a = vec3(
    dot(vec3(0.59719, 0.35458, 0.04823), color),
    dot(vec3(0.07600, 0.90834, 0.01566), color),
    dot(vec3(0.02840, 0.13383, 0.83777), color)
  );
  vec3 mapped = (a * (a + 0.0245786) - 0.000090537) / (a * (0.983729 * a + 0.432951) + 0.238081);
  return clamp(vec3(
    dot(vec3( 1.60475, -0.53108, -0.07367), mapped),
    dot(vec3(-0.10208,  1.10813, -0.00605), mapped),
    dot(vec3(-0.00327, -0.07276,  1.07602), mapped)
  ), 0.0, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  return mix(
    1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
    c * 12.92,
    lessThanEqual(c, vec3(0.0031308))
  );
}

// ---------------------------------------------------------------------------
// 35mm Film Grain (1.79px quintic gradient noise, per-channel rotated, mid-tone weighted)
// ---------------------------------------------------------------------------
vec2 gradHash22(ivec2 p, float chSeed) {
  uint h = uint(p.x) * 0x8da6b343u ^ uint(p.y) * 0xd8163841u ^ uint(chSeed * 4099.0);
  h ^= h >> 16u;
  h *= 0x7feb352du;
  h ^= h >> 15u;
  h *= 0x846ca68bu;
  h ^= h >> 16u;
  float ang = float(h & 0xffffu) * (6.2831853 / 65536.0);
  return vec2(cos(ang), sin(ang));
}

float gradNoise2(vec2 p, float chSeed) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); // C2 quintic
  float a = dot(gradHash22(i, chSeed), f);
  float b = dot(gradHash22(i + ivec2(1, 0), chSeed), f - vec2(1.0, 0.0));
  float c = dot(gradHash22(i + ivec2(0, 1), chSeed), f - vec2(0.0, 1.0));
  float d = dot(gradHash22(i + ivec2(1, 1), chSeed), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec2 rotateGrainUv(vec2 uv, float angle, float aspect) {
  float c = cos(angle);
  float s = sin(angle);
  vec2 p = vec2(uv.x * aspect, uv.y);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  return vec2(p.x / aspect, p.y);
}

vec3 applyFilmGrain(
  vec3 ldr, vec2 uv, float strength
) {
  if (strength <= 0.0001) return ldr;
  float aspect = uResolution.x
    / uResolution.y;
  vec2 freq = uResolution / 1.7902;
  vec2 uvR = rotateGrainUv(uv, 1.425, aspect);
  vec2 uvG = rotateGrainUv(uv, 3.892, aspect);
  vec2 uvB = rotateGrainUv(uv, 5.835, aspect);
  vec3 n = vec3(
    gradNoise2(uvR * freq, 1.0),
    gradNoise2(uvG * freq, 2.0),
    gradNoise2(uvB * freq, 3.0)
  );
  n = mix(vec3(n.r), n, 0.502);

  vec3 lumaW = vec3(0.30, 0.587, 0.114);
  float lum = dot(ldr, lumaW) * 0.557;
  float rev = clamp(
    (lum - 0.2) / -0.2, 0.0, 1.0
  );
  rev = rev * rev * (3.0 - 2.0 * rev);
  float midWeight = max(
    1.0 - pow(rev + lum, 4.0), 0.0
  );

  vec3 grained = ldr
    + n * midWeight * strength;
  float liftMix = clamp(
    strength / 0.045, 0.0, 1.0
  );
  vec3 tint = vec3(-0.001, 0.0045, 0.0055);
  grained += tint * liftMix;
  return clamp(grained, 0.0, 1.0);
}

void main() {
  vec2 sampleUv = vUv;
  float loupeBorder = 0.0;
  float loupeSplitLine = 0.0;
  bool inLoupe = false;
  bool loupeRight = false;
  if (uLoupeAmt > 0.001) {
    float aspect = uResolution.x / uResolution.y;
    vec2 loupeCenter = vec2(0.50, 0.46);
    vec2 delta = (vUv - loupeCenter) * vec2(aspect, 1.0);
    float r = length(delta);
    float rad = 0.33 * uLoupeAmt;
    if (r < rad) {
      inLoupe = true;
      loupeRight = vUv.x >= loupeCenter.x;
      sampleUv = clamp(loupeCenter + (vUv - loupeCenter) * 0.28, 0.002, 0.998);
      loupeSplitLine = smoothstep(0.0045, 0.0012, abs(delta.x)) * uLoupeAmt;
    }
    loupeBorder = smoothstep(0.009, 0.0025, abs(r - rad)) * uLoupeAmt;
  }

  bool useBokeh = (uDisplayMode == 1) || (uDisplayMode == 2 && sampleUv.x > uSplitPos);
  bool grainActive = (uGrainSplit <= 0.001) || (vUv.x > uGrainSplit);
  float caEff = uChromaticAberration;

  vec3 hdrScene;
  vec3 bloom;
  if (useBokeh) {
    // AAA Hybrid Full-Res Focus + Half-Res Creamy Bokeh:
    // In-focus diagonal band stays 100% full-resolution razor sharp while out-of-focus regions
    // seamlessly transition to the half-res refined Bokeh orbs!
    float cocAbs = abs(textureLod(uBaseTex, sampleUv, 0.0).a);
    float bokehBlend = smoothstep(0.025, 0.16, cocAbs);
    vec3 sharpHdr = sampleWithChromatic(uBaseTex, sampleUv, caEff * 0.5);
    vec3 bokehHdr = sampleWithChromatic(uBokehTex, sampleUv, caEff);
    hdrScene = mix(sharpHdr, bokehHdr, bokehBlend);
    bloom = sampleMultiScaleBloom(uBokehTex, sampleUv);
  } else {
    hdrScene = sampleWithChromatic(uBaseTex, sampleUv, caEff * 0.45);
    bloom = sampleMultiScaleBloom(uBaseTex, sampleUv);
  }

  // Anti-pattern exposure ONLY during cubic-falloff breakdown shot (left of uDemoSplit)
  if (uBadBloom > 0.001 && vUv.x < uDemoSplit) {
    vec3 badMip = useBokeh
      ? sampleSmoothMipBloom(uBokehTex, sampleUv, 1.8, uBloomThreshold * 0.55)
      : sampleSmoothMipBloom(uBaseTex, sampleUv, 1.8, uBloomThreshold * 0.55);
    bloom += badMip * (1.85 * uBadBloom);
  }

  vec3 finalHdr = (hdrScene + bloom * uBloomStrength) * uExposure;

  vec2 centered = sampleUv - 0.5;
  // Gentle optical edge vignette (reduced from 0.24 -> 0.11 so outer bokeh stays bright & luminous!)
  float vignette = 1.0 - dot(centered, centered) * 0.11;
  finalHdr *= vignette;

  vec3 ldr = acesToneMap(finalHdr);
  // Apply film grain right after ACES and before mid-tone film curve + sRGB (exact 7Xy3WW order!)
  float grainEff = grainActive ? uFilmGrain : 0.0;
  if (inLoupe) {
    // Inside the 3.6x pedagogical inspection loupe: left half = pure digital (0 grain),
    // right half = magnified 35mm RGB-rotated gradient grain so midtone texture reads unmistakably.
    grainEff = loupeRight ? (uFilmGrain * 2.65) : 0.0;
  }
  ldr = applyFilmGrain(ldr, sampleUv, grainEff);
  // Mid-tone lift film curve: gently opens up emerald/teal/gold mid-tones while holding highlight shoulder!
  ldr = clamp(mix(ldr, pow(max(ldr, vec3(0.0)), vec3(0.86)), 0.48), 0.0, 1.0);
  vec3 srgb = linearToSrgb(ldr);

  // Pedagogical CoC depth-band visualization on real Diamond Dust (near amber / sharp mint / far ice-blue)
  if (uCocViz > 0.001) {
    float coc = textureLod(uBaseTex, sampleUv, 0.0).a;
    float nearAmt = smoothstep(0.03, 0.42, -coc);
    float farAmt = smoothstep(0.03, 0.42, coc);
    float focusBand = smoothstep(0.075, 0.012, abs(coc));
    vec3 cocColor = vec3(0.08, 0.14, 0.22);
    cocColor = mix(cocColor, vec3(0.96, 0.52, 0.20), nearAmt * 0.92);
    cocColor = mix(cocColor, vec3(0.24, 0.68, 0.98), farAmt * 0.92);
    cocColor = mix(cocColor, vec3(0.54, 0.96, 0.76), focusBand * 0.88);
    float luma = dot(srgb, vec3(0.299, 0.587, 0.114));
    vec3 tinted = mix(srgb * 0.48 + cocColor * (0.42 + 0.55 * luma), cocColor, 0.36);
    srgb = mix(srgb, clamp(tinted, 0.0, 1.0), uCocViz);
  }

  if (loupeSplitLine > 0.001) {
    srgb = mix(srgb, vec3(0.56, 0.90, 0.74), loupeSplitLine * 0.92);
  }
  if (loupeBorder > 0.001) {
    srgb = mix(srgb, vec3(0.97, 0.85, 0.58), loupeBorder * 0.94);
  }

  if (uDisplayMode == 2) {
    float pxDist = abs(gl_FragCoord.x - uSplitPos * uResolution.x);
    float lineMask = smoothstep(1.6, 0.4, pxDist);
    srgb = mix(srgb, vec3(1.0, 0.94, 0.82), lineMask * 0.88);
  } else if (uGrainSplit > 0.001 && uGrainSplit < 0.999) {
    float pxDist = abs(gl_FragCoord.x - uGrainSplit * uResolution.x);
    float lineMask = smoothstep(1.6, 0.4, pxDist);
    srgb = mix(srgb, vec3(0.56, 0.88, 0.72), lineMask * 0.90);
  }

  fragColor = vec4(srgb, 1.0);
}
