import { ease } from "./petMarks";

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

export function flower(ctx: Pen, x: number, y: number, size: number, facing: number, paper: boolean, opacity: number, tap: number) {
  const open = Math.sin(tap * 9) * Math.exp(-tap * 2);
  ctx.save();
  ctx.translate(x - facing * size * .29, y + size * .23);
  ctx.scale(facing * size, size);
  ctx.fillStyle = gray(paper);
  for (let petal = 0; petal < 5; petal++) {
    const angle = petal * Math.PI * .4 - .31 + .11 * open;
    const length = .83 + .13 * open;
    for (let i = 0; i < 5; i++) {
      const t = (i - 2) * .98;
      const u = length * (.67 + .33 * Math.cos(t));
      const v = .22 * Math.sin(t);
      const px = u * Math.cos(angle) - v * Math.sin(angle);
      const py = v * Math.cos(angle) + u * Math.sin(angle);
      ctx.globalAlpha = opacity * (i === 2 ? .56 : .41);
      ctx.fillRect(px - .075, py - .075, .15, .15);
    }
  }
  ctx.globalAlpha = opacity * .65;
  ctx.fillRect(-.094, -.094, .188, .188);
  ctx.restore();
}
