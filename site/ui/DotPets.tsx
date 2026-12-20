import { useEffect, useRef } from "react";
import type { Kind } from "@/core/types";
import { useEffectiveTheme } from "@/core/store";
import { animateMiniature } from "./miniature";
import { horsePose } from "./Horse";
import { catPose } from "./Cat";

const { min, max, floor, cos, PI } = Math;

function transition(t: number, duration: number) {
  return .5 - .5 * cos(PI * min(1, max(0, t / duration)));
}

export function DotPets({ kind }: { kind?: Kind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useEffectiveTheme();
  useEffect(() => {
    const pose = document.createElement("canvas");
    pose.width = 160;
    pose.height = 96;
    const run = document.createElement("canvas");
    run.width = 300;
    run.height = 200;
    const horse = run.getContext("2d", { willReadFrequently: true })!;
    const pen = pose.getContext("2d", { willReadFrequently: true })!;
    const dark = theme === "dark";
    return animateMiniature(canvas.current!, 60, (ctx, w, h, time) => {
      const scale = min(w * .7 / 160, h / 102, .98);
      const distance = max(0, min(w / scale - 166, 340));
      const pace = kind === "cases" ? 98 : 80;
      const walking = distance / pace;
      const duration = 7 + walking;
      const gallopTime = kind ? 2.4 : 2.15;
      const lap = duration + (w < 175 ? 0 : gallopTime);
      const now = time + (kind === "cases" && w >= 175 ? duration + 1.4 : 1.55);
      const pass = floor(now / lap);
      const t = now % lap;
      const gallop = t >= duration;
      const act = (pass + (kind === "patterns" ? 1 : kind === "materials" ? 2 : 0)) % 3;
      const delay = act === 0 ? 4.35 : act === 1 ? 5.7 : .55;
      const local = t - delay;
      const travel = min(distance, max(0, local * pace));
      const step = transition(local, .18) - transition(local - walking + .18, .18);
      const stretch = act === 0 ? transition(t - .58, 1) - transition(t - 2.84, .96) : 0;
      const rest = act === 2 ? t - walking - 1 : t;
      const sit = act === 0 ? 0 : transition(rest - .26, .76) - transition(rest - 4.63, .8);
      const groom = act === 1 ? transition(t - 1.42, .72) - transition(t - 3.87, .6) : 0;
      const size = gallop ? min(h / 176, w / 760) : scale;
      const dx = gallop ? w / size - 300 : distance;
      const progress = gallop ? dx * (t - duration) / gallopTime : travel;
      if (gallop) horsePose(horse, progress);
      else catPose(pen, travel, step, time, stretch, sit, groom);

      const source = gallop ? horse : pen;
      const { width, height } = source.canvas;
      const pixels = source.getImageData(0, 0, width, height).data;
      const spacing = gallop ? 4 : scale < .6 ? 4 : 3;
      const unit = size * spacing;
      const opacity = gallop ? transition(t - duration, .55) * transition(lap - t, .55)
        : transition(t, .65) * transition(duration - t, .8);
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (pass % 2 !== Number(gallop)) ctx.scale(-1, 1);
      ctx.translate((progress - dx / 2 - width / 2) * size, -(gallop ? 109 : 48) * size);
      for (let y = 1; y < height; y += spacing) {
        for (let x = 1; x < width; x += spacing) {
          const i = (width * y + x) * 4;
          const tone = pixels[i] / 255;
          const alpha = pixels[i + 3] / 255;
          if (!alpha || tone < .15) continue;
          const warm = pixels[i] > pixels[i + 1] || tone > .94;
          ctx.globalAlpha = opacity * alpha * (.44 + tone * .56);
          ctx.fillStyle = warm ? dark ? "#ffc783" : "#bf541a" : dark ? "#eeeae2" : "#2d2724";
          const r = unit * (.18 + .24 * tone);
          if (warm) {
            ctx.fillRect(x * size - r, y * size - r, 2 * r, 2 * r);
          } else {
            ctx.beginPath();
            ctx.arc(x * size, y * size, r, 0, PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }).stop;
  }, [kind, theme]);
  return <span className="dot-pets" aria-hidden="true"><canvas ref={canvas} /></span>;
}
