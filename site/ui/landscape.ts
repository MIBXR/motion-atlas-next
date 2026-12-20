import { createSandGlintRenderer } from "./sand-glint/demo/engine.js";
import vertSrc from "./sand-glint/demo/shaders/fullscreen.vert.glsl?raw";
import sceneFragSrc from "./sand-glint/demo/shaders/sand-scene.frag.glsl?raw";
import bokehFragSrc from "./sand-glint/demo/shaders/bokeh-dof.frag.glsl?raw";
import refineFragSrc from "./sand-glint/demo/shaders/bokeh-refine.frag.glsl?raw";
import compositeFragSrc from "./sand-glint/demo/shaders/composite.frag.glsl?raw";

export function landscape(canvas: HTMLCanvasElement) {
  canvas.width = 320;
  canvas.height = 173;
  const renderer = createSandGlintRenderer(canvas, { vertSrc, sceneFragSrc, bokehFragSrc, refineFragSrc, compositeFragSrc });
  const state = {
    preset: 1, camYaw: 0, camPitch: -.02, sunElev: .195, sunAzimuth: 0,
    sparkle: .7, glintIntensity: 2.25, focusDist: 13.1, aperture: .06, bloomStrength: 1.2,
    bloomThreshold: 1.45, chromaticAberration: .35, exposure: 1.08,
    maxBokehRadius: .024, time: 1.8,
  };
  return {
    dispose: renderer.dispose,
    rotate(dx: number, dy: number) {
      state.camYaw += dx * .004;
      state.camPitch = Math.max(-.35, Math.min(.35, state.camPitch - dy * .003));
    },
    draw(time: number) {
      state.time = 1.8 + time;
      renderer.render(state);
    },
  };
}
