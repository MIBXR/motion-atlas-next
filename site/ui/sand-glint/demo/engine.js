// Sand Glint 5-Pass WebGL2 renderer (zero external dependencies)
// Passes:
//   Pass 0 (optional, Preset 0): 512x512 Ping-Pong divergence-free mineral pigment fluid
//   Pass 1 (full-res HDR):       4 scene presets + 4 isolated GPU teaching modes
//   Pass 2 (half-res HDR):       64-tap Shirley concentric disk Bokeh DoF
//   Pass 3 (half-res HDR):       3x3 depth-weighted Bokeh refinement
//   Pass 4 (full-res LDR):       Focus band merge + radial CA + multi-scale Bloom + ACES + 35mm grain

export const SHADER_FILES = Object.freeze([
  {
    key: 'vertSrc',
    filename: 'fullscreen.vert.glsl',
    passLabel: '全屏三角形顶点着色器（零 VBO 顶点生成）',
  },
  {
    key: 'fluidFragSrc',
    filename: 'pigment-fluid.frag.glsl',
    passLabel: 'Pass 0 · Buffer A 512×512 无散度矿石颜料流场（可选）',
  },
  {
    key: 'sceneFragSrc',
    filename: 'sand-scene.frag.glsl',
    passLabel: 'Pass 1 · 四场景光线步进 / 2D 网格步进 + 5 点超采样 + GGX 微片 + GPU 教学实验',
  },
  {
    key: 'bokehFragSrc',
    filename: 'bokeh-dof.frag.glsl',
    passLabel: 'Pass 2 · 半分辨率 64 点 Shirley 同心圆盘散景',
  },
  {
    key: 'refineFragSrc',
    filename: 'bokeh-refine.frag.glsl',
    passLabel: 'Pass 3 · 半分辨率 3×3 深度加权散景精修',
  },
  {
    key: 'compositeFragSrc',
    filename: 'composite.frag.glsl',
    passLabel: 'Pass 4 · 焦带融合 + 径向色散 + 多尺度 Bloom + ACES + 35mm 胶片颗粒',
  },
]);

export async function loadShaderSources() {
  const entries = await Promise.all(
    SHADER_FILES.map(async (item) => {
      const url = new URL(`./shaders/${item.filename}`, import.meta.url);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`无法加载着色器 ${item.filename} (${response.status})`);
      }
      const source = await response.text();
      return { ...item, source };
    }),
  );
  const map = Object.fromEntries(entries.map((entry) => [entry.key, entry.source]));
  return { files: entries, sources: map };
}

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown GLSL compile error';
    gl.deleteShader(shader);
    throw new Error(`[${label}] GLSL compile error:\n${info}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc, label) {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc, `${label}:vert`);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, `${label}:frag`);
  const program = gl.createProgram();
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Unknown program link error';
    gl.deleteProgram(program);
    throw new Error(`[${label}] Program link error:\n${info}`);
  }
  return program;
}

function createTarget(gl, width, height, useFloat, mipmapped = true) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internalFormat = useFloat ? gl.RGBA16F : gl.RGBA8;
  const type = useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmapped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteTexture(tex);
    gl.deleteFramebuffer(fbo);
    throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
  }
  return { fbo, tex, width, height };
}

export function createSandGlintRenderer(canvas, sources) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    throw new Error('当前浏览器或显卡环境未启用 WebGL2');
  }

  const extFloat = gl.getExtension('EXT_color_buffer_float');
  const extHalf = gl.getExtension('EXT_color_buffer_half_float');
  const supportsHdrFloat = Boolean(extFloat || extHalf);

  const vao = gl.createVertexArray();
  const fallbackTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, fallbackTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, null);

  const fluidProg = sources.fluidFragSrc
    ? createProgram(gl, sources.vertSrc, sources.fluidFragSrc, 'fluid')
    : null;
  const sceneProg = createProgram(gl, sources.vertSrc, sources.sceneFragSrc, 'scene');
  const bokehProg = createProgram(gl, sources.vertSrc, sources.bokehFragSrc, 'bokeh');
  const refineProg = createProgram(gl, sources.vertSrc, sources.refineFragSrc, 'refine');
  const compositeProg = createProgram(gl, sources.vertSrc, sources.compositeFragSrc, 'composite');

  const uFluid = fluidProg
    ? {
        uPrevFluidTex: gl.getUniformLocation(fluidProg, 'uPrevFluidTex'),
        uFluidRes: gl.getUniformLocation(fluidProg, 'uFluidRes'),
        uTime: gl.getUniformLocation(fluidProg, 'uTime'),
        uDeltaTime: gl.getUniformLocation(fluidProg, 'uDeltaTime'),
        uFrame: gl.getUniformLocation(fluidProg, 'uFrame'),
        uStateless: gl.getUniformLocation(fluidProg, 'uStateless'),
      }
    : null;

  const uScene = {
    uPigmentTex: gl.getUniformLocation(sceneProg, 'uPigmentTex'),
    uUsePigmentTex: gl.getUniformLocation(sceneProg, 'uUsePigmentTex'),
    uResolution: gl.getUniformLocation(sceneProg, 'uResolution'),
    uTime: gl.getUniformLocation(sceneProg, 'uTime'),
    uPreset: gl.getUniformLocation(sceneProg, 'uPreset'),
    uCamYaw: gl.getUniformLocation(sceneProg, 'uCamYaw'),
    uCamPitch: gl.getUniformLocation(sceneProg, 'uCamPitch'),
    uSunElev: gl.getUniformLocation(sceneProg, 'uSunElev'),
    uSunAzimuth: gl.getUniformLocation(sceneProg, 'uSunAzimuth'),
    uSparkle: gl.getUniformLocation(sceneProg, 'uSparkle'),
    uGlintIntensity: gl.getUniformLocation(sceneProg, 'uGlintIntensity'),
    uFocusDist: gl.getUniformLocation(sceneProg, 'uFocusDist'),
    uAperture: gl.getUniformLocation(sceneProg, 'uAperture'),
    uFlakeScale: gl.getUniformLocation(sceneProg, 'uFlakeScale'),
    uDemoMode: gl.getUniformLocation(sceneProg, 'uDemoMode'),
    uDemoSplit: gl.getUniformLocation(sceneProg, 'uDemoSplit'),
  };

  const uBokeh = {
    uSceneTex: gl.getUniformLocation(bokehProg, 'uSceneTex'),
    uResolution: gl.getUniformLocation(bokehProg, 'uResolution'),
    uMaxBokehRadius: gl.getUniformLocation(bokehProg, 'uMaxBokehRadius'),
  };

  const uRefine = {
    uBokehTex: gl.getUniformLocation(refineProg, 'uBokehTex'),
    uSceneTex: gl.getUniformLocation(refineProg, 'uSceneTex'),
    uResolution: gl.getUniformLocation(refineProg, 'uResolution'),
    uMaxBokehRadius: gl.getUniformLocation(refineProg, 'uMaxBokehRadius'),
    uBloomThreshold: gl.getUniformLocation(refineProg, 'uBloomThreshold'),
  };

  const uComposite = {
    uBaseTex: gl.getUniformLocation(compositeProg, 'uBaseTex'),
    uBokehTex: gl.getUniformLocation(compositeProg, 'uBokehTex'),
    uResolution: gl.getUniformLocation(compositeProg, 'uResolution'),
    uDisplayMode: gl.getUniformLocation(compositeProg, 'uDisplayMode'),
    uSplitPos: gl.getUniformLocation(compositeProg, 'uSplitPos'),
    uBloomStrength: gl.getUniformLocation(compositeProg, 'uBloomStrength'),
    uBloomThreshold: gl.getUniformLocation(compositeProg, 'uBloomThreshold'),
    uChromaticAberration: gl.getUniformLocation(compositeProg, 'uChromaticAberration'),
    uExposure: gl.getUniformLocation(compositeProg, 'uExposure'),
    uFilmGrain: gl.getUniformLocation(compositeProg, 'uFilmGrain'),
    uBadBloom: gl.getUniformLocation(compositeProg, 'uBadBloom'),
    uDemoSplit: gl.getUniformLocation(compositeProg, 'uDemoSplit'),
    uGrainSplit: gl.getUniformLocation(compositeProg, 'uGrainSplit'),
    uLoupeAmt: gl.getUniformLocation(compositeProg, 'uLoupeAmt'),
    uCocViz: gl.getUniformLocation(compositeProg, 'uCocViz'),
  };

  let sceneTarget = null;
  let bokehTarget = null;
  let refineTarget = null;
  let fluidA = null;
  let fluidB = null;
  let fluidFrame = 0;

  function ensureFluidTargets() {
    if (fluidProg && !fluidA) {
      fluidA = createTarget(gl, 512, 512, supportsHdrFloat, false);
      fluidB = createTarget(gl, 512, 512, supportsHdrFloat, false);
    }
  }

  function deleteTarget(target) {
    if (!target) return;
    gl.deleteTexture(target.tex);
    gl.deleteFramebuffer(target.fbo);
  }

  function ensureTargets(width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (sceneTarget && sceneTarget.width === w && sceneTarget.height === h) return;
    deleteTarget(sceneTarget);
    deleteTarget(bokehTarget);
    deleteTarget(refineTarget);
    const halfW = Math.max(1, Math.round(w * 0.5));
    const halfH = Math.max(1, Math.round(h * 0.5));
    sceneTarget = createTarget(gl, w, h, supportsHdrFloat, true);
    bokehTarget = createTarget(gl, halfW, halfH, supportsHdrFloat, false);
    refineTarget = createTarget(gl, halfW, halfH, supportsHdrFloat, true);
  }

  function resize(width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ensureTargets(w, h);
  }

  function resetFluid() {
    fluidFrame = 0;
  }

  function render(state) {
    const w = canvas.width;
    const h = canvas.height;
    ensureTargets(w, h);

    const displayMode = state.displayMode ?? 1;
    const needsBokeh = displayMode === 1 || displayMode === 2;
    const preset = state.preset ?? 0;
    const useFluid = Boolean(fluidProg && preset === 0);

    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Pass 0: 512x512 Ping-Pong pigment fluid (Preset 0)
    let currentFluid = null;
    if (useFluid) {
      ensureFluidTargets();
      const stateless = state.statelessFluid ? 1 : 0;
      if (state.freezeFluid && !stateless && fluidFrame > 0) {
        currentFluid = fluidFrame % 2 === 1 ? fluidB : fluidA;
      } else {
        const readTarget = fluidFrame % 2 === 0 ? fluidA : fluidB;
        const writeTarget = fluidFrame % 2 === 0 ? fluidB : fluidA;
        gl.viewport(0, 0, 512, 512);
        gl.bindFramebuffer(gl.FRAMEBUFFER, writeTarget.fbo);
        gl.useProgram(fluidProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, readTarget.tex);
        gl.uniform1i(uFluid.uPrevFluidTex, 0);
        gl.uniform2f(uFluid.uFluidRes, 512, 512);
        gl.uniform1f(uFluid.uTime, state.time ?? 0);
        gl.uniform1f(uFluid.uDeltaTime, state.deltaTime ?? 0.016);
        gl.uniform1i(uFluid.uFrame, fluidFrame);
        gl.uniform1i(uFluid.uStateless, stateless);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        currentFluid = writeTarget;
        if (!stateless) fluidFrame += 1;
      }
    }

    // Pass 1: Full-res HDR scene
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget.fbo);
    gl.useProgram(sceneProg);
    gl.activeTexture(gl.TEXTURE0);
    if (useFluid && currentFluid) {
      gl.bindTexture(gl.TEXTURE_2D, currentFluid.tex);
      gl.uniform1i(uScene.uPigmentTex, 0);
      gl.uniform1i(uScene.uUsePigmentTex, 1);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, fallbackTex);
      gl.uniform1i(uScene.uPigmentTex, 0);
      gl.uniform1i(uScene.uUsePigmentTex, 0);
    }
    gl.uniform2f(uScene.uResolution, w, h);
    gl.uniform1f(uScene.uTime, state.time ?? 0);
    gl.uniform1i(uScene.uPreset, preset);
    gl.uniform1f(uScene.uCamYaw, state.camYaw ?? 0);
    gl.uniform1f(uScene.uCamPitch, state.camPitch ?? 0);
    gl.uniform1f(uScene.uSunElev, state.sunElev ?? 0.35);
    gl.uniform1f(uScene.uSunAzimuth, state.sunAzimuth ?? 0);
    gl.uniform1f(uScene.uSparkle, state.sparkle ?? 0.56);
    gl.uniform1f(uScene.uGlintIntensity, state.glintIntensity ?? 1.0);
    gl.uniform1f(uScene.uFocusDist, state.focusDist ?? 2.85);
    gl.uniform1f(uScene.uAperture, state.aperture ?? 0.62);
    gl.uniform1f(uScene.uFlakeScale, state.flakeScale ?? 1.0);
    gl.uniform1i(uScene.uDemoMode, state.demoMode ?? 0);
    gl.uniform1f(uScene.uDemoSplit, state.demoSplit ?? 0.5);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTarget.tex);
    gl.generateMipmap(gl.TEXTURE_2D);

    // Pass 2 & 3: Half-res 64-tap Shirley Bokeh + 3x3 depth-weighted refine
    const skipRefine = Boolean(state.skipRefine);
    if (needsBokeh) {
      gl.viewport(0, 0, bokehTarget.width, bokehTarget.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bokehTarget.fbo);
      gl.useProgram(bokehProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTarget.tex);
      gl.uniform1i(uBokeh.uSceneTex, 0);
      gl.uniform2f(uBokeh.uResolution, bokehTarget.width, bokehTarget.height);
      gl.uniform1f(uBokeh.uMaxBokehRadius, state.maxBokehRadius ?? 0.027);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (skipRefine) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, bokehTarget.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
      } else {
        gl.bindTexture(gl.TEXTURE_2D, bokehTarget.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.bindFramebuffer(gl.FRAMEBUFFER, refineTarget.fbo);
        gl.useProgram(refineProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, bokehTarget.tex);
        gl.uniform1i(uRefine.uBokehTex, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, sceneTarget.tex);
        gl.uniform1i(uRefine.uSceneTex, 1);
        gl.uniform2f(uRefine.uResolution, refineTarget.width, refineTarget.height);
        gl.uniform1f(uRefine.uMaxBokehRadius, state.maxBokehRadius ?? 0.027);
        gl.uniform1f(uRefine.uBloomThreshold, state.bloomThreshold ?? 1.05);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, refineTarget.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.viewport(0, 0, w, h);
    }

    // Pass 4: Composite + CA + Multi-scale Bloom + ACES + 35mm film grain
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(compositeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTarget.tex);
    gl.uniform1i(uComposite.uBaseTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, needsBokeh ? (skipRefine ? bokehTarget.tex : refineTarget.tex) : sceneTarget.tex);
    gl.uniform1i(uComposite.uBokehTex, 1);
    gl.uniform2f(uComposite.uResolution, w, h);
    gl.uniform1i(uComposite.uDisplayMode, displayMode);
    gl.uniform1f(uComposite.uSplitPos, state.splitPos ?? 0.5);
    gl.uniform1f(uComposite.uBloomStrength, state.bloomStrength ?? 0.42);
    gl.uniform1f(uComposite.uBloomThreshold, state.bloomThreshold ?? 1.05);
    gl.uniform1f(uComposite.uChromaticAberration, state.chromaticAberration ?? 0.95);
    gl.uniform1f(uComposite.uExposure, state.exposure ?? 1.18);
    gl.uniform1f(uComposite.uFilmGrain, state.filmGrainEnabled ? (state.filmGrain ?? 0.046) : 0.0);
    gl.uniform1f(uComposite.uBadBloom, state.badBloom ?? 0.0);
    gl.uniform1f(uComposite.uDemoSplit, state.demoSplit ?? 0.5);
    gl.uniform1f(uComposite.uGrainSplit, state.grainSplit ?? 0.0);
    gl.uniform1f(uComposite.uLoupeAmt, state.loupeAmt ?? 0.0);
    gl.uniform1f(uComposite.uCocViz, state.cocViz ?? 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindVertexArray(null);
  }

  function dispose() {
    deleteTarget(fluidA);
    deleteTarget(fluidB);
    deleteTarget(sceneTarget);
    deleteTarget(bokehTarget);
    deleteTarget(refineTarget);
    gl.deleteTexture(fallbackTex);
    if (fluidProg) gl.deleteProgram(fluidProg);
    gl.deleteProgram(sceneProg);
    gl.deleteProgram(bokehProg);
    gl.deleteProgram(refineProg);
    gl.deleteProgram(compositeProg);
    gl.deleteVertexArray(vao);
  }

  return {
    gl,
    supportsHdrFloat,
    resize,
    render,
    resetFluid,
    dispose,
  };
}
