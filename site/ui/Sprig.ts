import source from "./cyrtanthus.webp";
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

export const blossom = new Image();
blossom.src = source;

const plate = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
let sampled = 0;
let petals: { x: number; y: number; value: number }[] = [];
function sampleFlower(n: number) {
  plate.clearRect(0, 0, n, n);
  plate.imageSmoothingQuality = "high";
  plate.drawImage(blossom, 0, 0, n, n);
  const pixels = plate.getImageData(0, 0, n, n).data;
  petals = [];
  for (let i = 0; i < n * n; i++) {
    const value = (pixels[i * 4 + 3] / 255) * (.12 + .88 * pixels[i * 4] / 255);
    if (value > .095) petals.push({ x: (i % n + .5) / n - .5, y: (Math.floor(i / n) + .5) / n - .5, value });
  }
  sampled = n;
}

export function flower(ctx: Pen, x: number, y: number, height: number, facing: number, paper: boolean, opacity: number, tap: number, pet: Pet) {
  if (!blossom.naturalWidth) return;
  const size = height * .44;
  const n = Math.max(18, Math.round(size / 1.75));
  if (sampled !== n) sampleFlower(n);
  const sway = Math.sin(tap * 8) * Math.exp(-tap * 2);
  const angle = .13 * sway;
  const c = Math.cos(angle), s = Math.sin(angle);
  ctx.save();
  ctx.fillStyle = gray(paper);
  for (const p of petals) {
    const px = x + facing * size * (p.x * c - p.y * s - .206);
    const py = y + size * (p.x * s + p.y * c + .069);
    const d = size / n * (.21 + .61 * p.value);
    ctx.globalAlpha = opacity * (.25 + .54 * p.value);
    ctx.fillRect(px - d / 2, py - d / 2, d, d);
    if (ctx.globalAlpha > .2) pet.points.push(px - pet.x, py - pet.y);
  }
  ctx.restore();
}
