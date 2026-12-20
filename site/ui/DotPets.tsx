import { useEffect, useRef } from "react";
import type { Kind } from "@/core/types";
import { useEffectiveTheme } from "@/core/store";
import { animateMiniature } from "./miniature";
import cat from "./cat-poses.webp";
import horse from "./horse-poses.webp";

const { min, max, floor, round, PI } = Math;
const cats = new Image(), horses = new Image();
cats.src = cat;
horses.src = horse;
const clamp = (v: number) => max(0, min(1, v));

// 每个步态的前进距离以支撑脚的后移量为准，单位为画幅高度。
const scenes = [
  { film: cats, start: 0, frames: 230, duration: 9.2, loops: 1, distance: 1.42, moveAt: 0, travel: 3.84 },
  { film: horses, start: 160, frames: 32, duration: 2, loops: 2, distance: 3.36, moveAt: 0, travel: 2 },
  { film: cats, start: 230, frames: 155, duration: 6.2, loops: 1, distance: 2.89, moveAt: 3.4, travel: 2.8 },
  { film: horses, start: 0, frames: 160, duration: 6.4, loops: 1, distance: 0, moveAt: 0, travel: 1 },
];
const cycle = scenes.reduce((s, clip) => s + clip.duration, 0);
const offset = { home: 1.44, cases: 10, patterns: 12.9, materials: 21.75 };

function readPose(ctx: CanvasRenderingContext2D, film: HTMLImageElement, index: number, rows: number) {
  const x = index % 16 * 144;
  const y = floor(index / 16) * 72;
  ctx.drawImage(film, x, y, 144, 72, 0, 0, rows * 2, rows);
  return ctx.getImageData(0, 0, rows * 2, rows).data;
}

export function DotPets({ kind }: { kind?: Kind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useEffectiveTheme();
  useEffect(() => {
    const mask = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    mask.imageSmoothingQuality = "high";
    const dark = theme === "dark";
    const ink = dark ? "#dfd6c9" : "#403124";
    const sun = dark ? "#ffce8c" : "#a5491d";
    const pearl = dark ? "#fff8eb" : "#180f0f";
    const glow = document.createElement("canvas");
    glow.width = glow.height = 32;
    const brush = glow.getContext("2d")!;
    const halo = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
    halo.addColorStop(0, "rgba(255,207,150,.22)");
    halo.addColorStop(.38, "rgba(255,179,113,.064)");
    halo.addColorStop(1, "rgba(246,138,60,0)");
    brush.fillStyle = halo;
    brush.fillRect(0, 0, 32, 32);

    const animation = animateMiniature(canvas.current!, 60, (ctx, w, h, elapsed) => {
      ctx.clearRect(0, 0, w, h);
      const time = elapsed + offset[kind ?? "home"];
      let t = time % cycle;
      let clip = scenes[0];
      for (const scene of scenes) {
        clip = scene;
        if (t < scene.duration) break;
        t -= scene.duration;
      }
      if (!clip.film.naturalWidth) return;
      const gallop = clip.loops > 1;
      const frame = (t / clip.duration * clip.loops * clip.frames) % clip.frames;
      const next = gallop ? (floor(frame) + 1) % clip.frames : min(clip.frames - 1, floor(frame) + 1);
      const height = min(h, w / (clip.distance + 1.66));
      const rows = min(62, max(34, round(height / 1.76)));
      const step = height / rows;
      const a = readPose(mask, clip.film, clip.start + floor(frame), rows);
      const b = readPose(mask, clip.film, clip.start + next, rows);
      const progress = clamp((t - clip.moveAt) / clip.travel);
      const opacity = clamp(min(t, clip.duration - t) / (gallop ? .23 : .48));
      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (floor(time / cycle) % 2 !== Number(gallop)) ctx.scale(-1, 1);
      ctx.translate((progress - .5) * clip.distance * height, 0);

      for (let index = 0; index < a.length; index += 4) {
        const light = (a[index] + (b[index] - a[index]) * (frame % 1)) / 255;
        if (light < .08) continue;
        const x = (index / 4 % (rows * 2) + .5 - rows) * step;
        const y = (floor(index / 4 / (rows * 2)) + .5 - rows / 2) * step;
        const radius = step * (.205 + light * .242);
        ctx.globalAlpha = opacity * (.46 + light * .54);
        if (dark && light > .78) ctx.drawImage(glow, x - step * 2.3, y - step * 2.3, step * 4.6, step * 4.6);
        ctx.fillStyle = light > .92 ? pearl : light > .69 ? sun : ink;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2 * PI);
        ctx.fill();
      }
      ctx.restore();
    });
    for (const film of [cats, horses]) film.addEventListener("load", animation.refresh);
    return () => {
      for (const film of [cats, horses]) film.removeEventListener("load", animation.refresh);
      animation.stop();
    };
  }, [kind, theme]);
  return <span className="dot-pets" aria-hidden="true"><canvas ref={canvas} /></span>;
}
