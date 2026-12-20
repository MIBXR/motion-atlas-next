import macaw from "./macaw.webp";
import lovebird from "./lovebird.webp";
import rufous from "./rufous.webp";
import { drawMark, ease, type Pet } from "./petMarks";

const { min, max, round, floor } = Math;
const clamp = (v: number) => min(1, max(0, v));

function clip(src: string, columns: number, frames: number, width: number, height: number) {
  const image = new Image();
  image.src = src;
  return { image, columns, frames, width, height };
}

const flight = clip(macaw, 12, 192, 144, 116);
const grooming = clip(lovebird, 14, 168, 132, 132);
const hover = clip(rufous, 15, 150, 168, 108);
export const films = [flight.image, grooming.image, hover.image];
const sample = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
sample.imageSmoothingQuality = "high";

const glow = document.createElement("canvas");
glow.width = glow.height = 32;
const brush = glow.getContext("2d")!;
const light = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
light.addColorStop(0, "rgba(255,248,228,.42)");
light.addColorStop(.36, "rgba(255,200,121,.09)");
light.addColorStop(1, "rgba(255,199,115,0)");
brush.fillStyle = light;
brush.fillRect(0, 0, 32, 32);

const inks = new Map<number, string>();
function feather(r: number, g: number, b: number, paper: boolean) {
  const key = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4) | (paper ? 4096 : 0);
  const cached = inks.get(key);
  if (cached) return cached;
  const red = (r >> 4) * 17, green = (g >> 4) * 17, blue = (b >> 4) * 17;
  const peak = max(red, green, blue), low = min(red, green, blue);
  const warmth = clamp((low - 119) / 125);
  const gain = paper ? 176 / max(peak, 166) : 227 / max(peak, 110);
  const channel = (v: number, tint: number) => round(255 * clamp((paper
    ? (v - low) * gain + low * .33 + 19 + warmth * tint
    : v * gain * .92 + 49 + warmth * 24) / 255));
  const color = "rgb(" + channel(red, 52) + "," + channel(green, -10) + "," + channel(blue, -39) + ")";
  inks.set(key, color);
  return color;
}

function paint(ctx: CanvasRenderingContext2D, pet: Pet, film: typeof flight, frame: number, height: number, opacity: number, facing: number, paper: boolean, turquoise: boolean, retreat: number) {
  if (!film.image.naturalWidth || opacity < .01) return;
  const rows = min(52, max(33, round(height / 2.04)));
  const cols = round(rows * film.width / film.height);
  const step = height / rows * (1 - .32 * retreat);
  const index = floor(frame), f = frame - index;
  function read(i: number, x: number) {
    const sx = i % film.columns * film.width;
    const sy = floor(i / film.columns) * film.height;
    sample.drawImage(film.image, sx, sy, film.width, film.height, x, 0, cols, rows);
  }
  sample.clearRect(0, 0, cols * 2, rows);
  read(index, 0);
  read(min(index + 1, film.frames - 1), cols);
  const pixels = sample.getImageData(0, 0, cols * 2, rows).data;
  ctx.save();
  ctx.translate(pet.x, pet.y);
  ctx.lineWidth = min(step * .222, max(paper ? .55 : .52, step * (paper ? .175 : .149)));
  function tip(x: number, y: number, weight: number) {
    const side = step * (.596 + .158 * weight);
    if (!paper && weight > .16) ctx.drawImage(glow, x - step * 1.6, y - step * 1.6, step * 3.2, step * 3.2);
    ctx.fillRect(x - side / 2, y - side / 2, side, side);
    if (weight > 0) {
      ctx.globalAlpha *= weight * (paper ? .72 : .96);
      ctx.fillStyle = "#fffbea";
      const glint = side * (paper ? .36 : .57);
      ctx.fillRect(x - glint * .6, y - glint * .6, glint, glint);
    }
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = (y * cols * 2 + x) * 4, b = a + cols * 4;
      const first = pixels[a + 3] * (1 - f), second = pixels[b + 3] * f;
      const sum = first + second;
      if (sum < 15) continue;
      const cover = sum / 255;
      let r = (pixels[a] * first + pixels[b] * second) / sum;
      const g = (pixels[a + 1] * first + pixels[b + 1] * second) / sum;
      let blueValue = (pixels[a + 2] * first + pixels[b + 2] * second) / sum;
      const peak = max(r, g, blueValue) / 255, lum = (.245 * r + .61 * g + .145 * blueValue) / 255;
      if (turquoise) {
        const tint = ease((g - blueValue) / 48) * ease((g - r + 64) / 65);
        blueValue += (min(255, g * 1.27) - blueValue) * tint;
        r *= 1 - .5 * tint;
      } else if (film === hover && g > r) {
        const sheen = ease((g - r) / 23);
        blueValue += (g - blueValue) * sheen;
        r *= 1 - .51 * sheen;
      }
      const contrast = peak - lum;
      const pigment = .11 + .42 * peak + .41 * lum + (film === flight ? .46 : .276) * contrast;
      const value = clamp(pigment * (.66 + .34 * cover));
      const alpha = opacity * ease(cover * 2.32) * clamp((paper ? .67 : .53) + value * .79);
      const px = (x + .5 - cols / 2) * step * facing;
      const py = (y + .5 - rows / 2) * step;
      if (alpha > .14) pet.points.push(px, py);
      if (film === hover && y < rows * .43 && peak < .31) {
        ctx.globalAlpha = opacity * ease(cover * 3);
        ctx.fillStyle = paper ? "#504257" : "#ffe2ad";
        ctx.fillRect(px - step * .29, py - step * .29, step * .58, step * .58);
        continue;
      }
      ctx.fillStyle = ctx.strokeStyle = feather(r, g, blueValue, paper);
      drawMark(ctx, px, py, step * 1.1, value, alpha, tip);
    }
  }
  if (film === grooming) eyes(ctx, frame, height, facing, opacity);
  ctx.restore();
}

// 头部在点阵下采样之前保留瞳孔位置，眨眼时没有足够的暗点就不绘制。
function eyes(ctx: CanvasRenderingContext2D, frame: number, size: number, facing: number, opacity: number) {
  const index = round(frame), { image, width, height, columns } = grooming;
  const sx = index % columns * width + 48, sy = floor(index / columns) * height + 11;
  sample.clearRect(0, 0, 66, 25);
  sample.drawImage(image, sx, sy, 66, 25, 0, 0, 66, 25);
  const mask = sample.getImageData(0, 0, 66, 25).data;
  const scale = size / height;
  let sxSum = 0, sySum = 0, n = 0, last = -1;
  for (let x = 0; x <= 66; x++) {
    if (n && (x > last + 3 || x === 66)) {
      if (n >= 4) {
        const cx = (sxSum / n + 48.5 - width / 2) * scale * facing;
        const cy = (sySum / n + 11.5 - height / 2) * scale;
        const r = max(1.16, scale * 2.83);
        ctx.globalAlpha = opacity * min(1, n / 6);
        ctx.fillStyle = "#ffeac9";
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.21, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#271f26";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff8e4";
        ctx.fillRect(cx - r * .48, cy - r * .55, r * .61, r * .61);
      }
      sxSum = sySum = n = 0;
    }
    for (let y = 0; y < 25 && x < 66; y++) {
      const k = (y * 66 + x) * 4;
      if (mask[k + 3] < 240 || max(mask[k], mask[k + 1], mask[k + 2]) > 85) continue;
      sxSum += x;
      sySum += y;
      n++;
      last = x;
    }
  }
}

const scenes = [
  { film: flight, duration: 7.1, delay: 1.82, room: 3.69, spans: [5.56, 5.28] },
  { film: grooming, duration: 8.6, delay: .98, room: 2.7, spans: [8.6, 6.88] },
  { film: hover, duration: 4.9, delay: 1.16, room: 2.66, spans: [3.86, 3.74] },
];
const cycle = scenes.reduce((sum, scene) => sum + scene.duration, 0);

export function birdScene(time: number) {
  let age = time % cycle;
  for (const scene of scenes) {
    if (age < scene.duration) return { ...scene, age };
    age -= scene.duration;
  }
  return { ...scenes[0], age: 0 };
}

// 将转头或抖羽提前。随后逐渐回到原来的进度，脚爪始终落在同一高度。
function groom(p: number, second: boolean, elapsed: number, span: number) {
  const first = second ? 46 : 0;
  const last = grooming.frames - 1;
  const frame = first + (last - first) * p;
  if (!elapsed) return frame;
  const atTap = frame - elapsed * (last - first) / span;
  if (atTap >= 123) return min(last, 103 + elapsed * 30);
  const next = atTap < 34 ? 42 : atTap < 91 ? 99 : 121;
  const jump = max(0, next - atTap);
  return frame + jump * ease(elapsed / .62) * (last - frame) / (last - atTap);
}

export function drawBirds(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, scene: ReturnType<typeof birdScene>, birds: Pet[], paper: boolean) {
  const { film, duration, delay, age, room, spans } = scene;
  const direction = floor(time / cycle) % 2 ? -1 : 1;
  const pair = w >= h * room;
  for (let i = pair ? 1 : 0; i >= 0; i--) {
    const pet = birds[i];
    const t = age - i * delay, span = pair ? spans[i] : duration;
    if (t <= 0 || t >= span) continue;
    const reaction = pet.tapped < 0 ? 0 : time - pet.tapped;
    const rush = film === grooming ? 0 : ease(reaction / .35) * reaction;
    const p = clamp((t + rush * 1.58) / span);
    const retreat = ease(rush / 1.1);
    const opacity = ease(t / .69) * ease((1 - p) * span / .78);
    const size = min(w * (film === grooming && !pair ? .5 : .74), h * (i ? .8 : 1));
    let frame = p * (film.frames - 1);
    let facing = direction;
    if (film === flight) {
      pet.x = w / 2 + direction * (p - .5) * (w - size * .96);
      pet.y = h * (i ? .56 + .13 * retreat : .5 - .14 * retreat);
    } else if (film === grooming) {
      if (i) facing = -direction;
      pet.x = pair ? w / 2 - facing * h * .55 : w - size * .54;
      pet.y = h * .96 - size * .47;
      frame = groom(p, i === 1, reaction, span);
    } else {
      const lead = pair ? (i - .5) * min(w * .46, h * 1.46) : 0;
      pet.x = w / 2 + direction * (lead + (.5 - p) * min(w * .27, h * .83));
      pet.y = h * (i ? .57 + .115 * retreat : .51 - .11 * retreat);
    }
    paint(ctx, pet, film, frame, size, opacity, facing, paper, i === 1 && film === grooming, retreat);
  }
}
