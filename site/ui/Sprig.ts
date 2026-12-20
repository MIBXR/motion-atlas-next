import { ease, type Pet } from "./petMarks";

type Pen = CanvasRenderingContext2D;
const gray = (paper: boolean) => paper ? "#555" : "#ddd";

export function perch(ctx: Pen, x: number, y: number, length: number, paper: boolean, opacity: number) {
  const steps = Math.max(6, Math.round(length / 2.5));
  const side = Math.min(1.66, length / steps * .62);
  ctx.save();
  ctx.fillStyle = gray(paper);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const taper = ease(Math.min(t, 1 - t) * 4);
    const size = side * (.64 + .36 * taper);
    ctx.globalAlpha = opacity * (.25 + .27 * taper);
    ctx.fillRect(x + (t - .5) * length - size / 2, y + (t - .36) ** 2 * length * .08, size, size);
  }
  ctx.restore();
}

// 花瓣的外缘、瓣脉和花喉共用点阵，负空间分开前后两层花瓣。
function corolla() {
  const surface = document.createElement("canvas");
  surface.width = 28;
  surface.height = 26;
  const g = surface.getContext("2d")!;
  g.translate(17, 9);
  g.scale(.5, .5);
  g.lineJoin = "round";
  function petal(outline: string, vein: string, tone: string) {
    const path = new Path2D(outline);
    g.lineWidth = 4;
    g.strokeStyle = "#000";
    g.stroke(path);
    g.fillStyle = tone;
    g.fill(path);
    g.lineWidth = 1.7;
    g.strokeStyle = "#fff";
    g.stroke(path);
    g.strokeStyle = "#111";
    g.lineWidth = 2.4;
    g.stroke(new Path2D(vein));
  }
  petal("M-9 6 C-15 -3 -15 -10 -9 -13 Q-6 -14 -4 -10 Q4 -10 -7 4Z", "M-10 2 Q-10 -6 -7 -9", "#888");
  petal("M-7 6 Q6 -5 12 4 Q17 10 8 13 Q2 16 -7 6Z", "M-3 7 Q4 6 9 9", "#888");
  petal("M-10 7 Q-28 9 -28 -3 Q-20 -13 -15 -4Z", "M-14 5 Q-19 -2 -24 -2", "#aaa");
  petal("M-7 10 C-4 11 11 12 7 22 Q4 22 3 27 C-3 29 -9 18 -7 10Z", "M-6 12 Q0 16 2 22", "#a5a5a5");
  petal("M-11 10 C-12 18 -19 28 -27 23 Q-29 17 -32 18 Q-32 11 -11 10Z", "M-13 13 Q-18 13 -26 20", "#999");
  const mask = g.getImageData(0, 0, surface.width, surface.height).data;
  const points = [];
  for (let i = 0; i < mask.length; i += 4) {
    const value = mask[i] * mask[i + 3] / 65025;
    if (value < .12) continue;
    const x = i / 4 % surface.width, y = Math.floor(i / 4 / surface.width);
    points.push({ x: x * 2 - 33, y: y * 2 - 17, value });
  }
  return points;
}

const petals = corolla();

export function flower(ctx: Pen, x: number, y: number, size: number, facing: number, paper: boolean, opacity: number, tap: number, pet: Pet) {
  const open = Math.sin(tap * 8) * Math.exp(-tap * 1.9);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * size, size);
  const angle = open * .13;
  ctx.rotate(angle);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  ctx.fillStyle = gray(paper);
  for (const point of petals) {
    const side = .46 + 1.23 * point.value;
    const px = point.x * (1 + .14 * open), py = point.y;
    ctx.globalAlpha = opacity * (.25 + .59 * point.value);
    ctx.fillRect(px - side / 2, py - side / 2, side, side);
    if (ctx.globalAlpha > .24) {
      pet.points.push(x - pet.x + facing * size * (px * cos - py * sin), y - pet.y + size * (px * sin + py * cos));
    }
  }
  for (let k = -1; k <= 1; k++) {
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const side = i === 5 ? 2.4 : 1.2;
      const px = -9 + t * (10 + k * 3);
      const py = 8 - t * (9 - k * 3 + open);
      ctx.globalAlpha = opacity * (i === 5 ? .94 : .57);
      ctx.fillRect(px - side / 2, py - side / 2, side, side);
    }
  }
  ctx.restore();
}
