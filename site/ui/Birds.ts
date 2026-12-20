import lovebird from "./lovebird.webp";
import sun from "./landing.webp";
import seed from "./walnut.webp";
import nectar from "./nectar.webp";
import { drawMark, ease, type Pet } from "./petMarks";
import { sprig } from "./Sprig";

const { min, max, round, floor, sin, cos, PI } = Math;
const clamp = (v: number) => min(1, max(0, v));

function clip(src: string, columns: number, frames: number, width: number, height: number) {
  const image = new Image();
  image.src = src;
  return { image, columns, frames, width, height };
}

const grooming = { ...clip(lovebird, 14, 168, 132, 132), id: "preen", duration: 7.6, opening: [1, 4.2] } as const;
const hover = { ...clip(nectar, 16, 320, 180, 100), id: "nectar", duration: 9.2, opening: [1.35, 5.2] } as const;
const landing = { ...clip(sun, 12, 192, 192, 108), id: "landing", duration: 8.5, opening: [1.18, 3.58] } as const;
const walnut = { ...clip(seed, 12, 144, 192, 108), id: "walnut", duration: 5.5, opening: [.62, 2.61] } as const;
export const scenes = [grooming, hover, landing, walnut];

type Scene = typeof scenes[number];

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

function paint(ctx: CanvasRenderingContext2D, pet: Pet, film: Scene, frame: number, height: number, opacity: number, facing: number, paper: boolean, time: number, scale: number) {
  if (!film.image.naturalWidth || opacity < .01) return;
  const rows = min(44, max(25, round(height / (film === hover || film === landing ? 2.39 : 2.76))));
  const cols = round(rows * film.width / film.height);
  const step = height * scale / rows;
  // 起飞后只让离枝的轮廓向远处缩小。
  const launch = film === landing ? ease((frame - 185) / 6) : 0;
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
  ctx.lineWidth = min(step * .205, max(paper ? .57 : .49, step * (paper ? .151 : .127)));
  function tip(x: number, y: number, weight: number) {
    const side = step * (1 - .48 * launch) * (.57 + .19 * weight);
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
      let g = (pixels[a + 1] * first + pixels[b + 1] * second) / sum;
      let blueValue = (pixels[a + 2] * first + pixels[b + 2] * second) / sum;
      const peak = max(r, g, blueValue) / 255, lum = (.245 * r + .61 * g + .145 * blueValue) / 255;
      if (film === hover && g > r) {
        const sheen = ease((g - r) / 24);
        blueValue += (g - blueValue) * sheen;
        r *= 1 - .6 * sheen;
      }
      const u = x / cols, v = y / rows;
      const fold = sin(35 * u + 13 * v + 1.3 * sin(8 * v + 3 * u));
      const beam = cos(18 * u + 9 * v - time * 2.7 + .64 * fold);
      const flash = max(0, beam) ** 6 * (.45 + .55 * max(0, fold));
      const timber = film === walnut && v > .74 && peak < .31;
      if (film === landing && v > .767 && v < .88 && (Math.abs(u - .51) > .07 || frame < 78 || frame >= 185)) continue;
      if (film === walnut) {
        if (u < .39 && v > .58) {
          r = min(255, r * 1.34);
          g *= .87;
          blueValue *= .6;
        } else if (blueValue > .83 * r) {
          r *= .79;
          g *= .91;
          blueValue = min(255, blueValue * 1.09);
        }
      }
      const pigment = timber ? .36 + .41 * lum : .15 + .42 * peak + .345 * lum + .16 * (peak - lum);
      const density = pigment + .116 * fold + .26 * flash;
      const value = clamp(density * (.57 + .43 * cover));
      const alpha = opacity * ease(cover * 2.1) * clamp((paper ? .62 : .43) + value * .94);
      const px = ((x + .5 - cols / 2) * step * (1 - .48 * launch) + height * .42 * launch) * facing;
      const py = (y + .5 - rows / 2) * step * (1 - .48 * launch) - height * .29 * launch;
      if (!timber && alpha > .14) pet.points.push(px, py);
      if (film === hover && v < .53 && u < .69 && peak < .38) {
        ctx.globalAlpha = opacity * ease(cover * 4);
        ctx.fillStyle = paper ? "#504257" : "#ffe2ad";
        ctx.fillRect(px - step * .32, py - step * .32, step * .64, step * .64);
        continue;
      }
      ctx.fillStyle = ctx.strokeStyle = timber ? (paper ? "#8d664c" : "#dab185") : feather(r, g, blueValue, paper);
      drawMark(ctx, px, py, step * 1.075 * (1 - .48 * launch), value, alpha, tip);
    }
  }
  ctx.restore();
}

export function drawBird(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, age: number, visit: number, time: number, pet: Pet, paper: boolean) {
  const duration = scene.duration;
  const facing = visit % 2 ? -1 : 1;
  const tap = pet.tapped < 0 ? 0 : time - pet.tapped;
  const start = age - tap;
  const inset = min(w * .24, max(0, (2.65 * h - w) * .51));
  const base = min(h, (w - inset) / (scene === hover ? 2.32 : 1.98));
  const center = (w + inset) / 2;
  const middle = h * .5 - inset * .22;
  const p = age / duration;
  const opacity = ease(age / .56) * ease((duration - age) / .66);
  const settle = ease(age / .32) * ease((duration - age) / .32);
  const shake = tap ? sin(12 * tap) * Math.exp(-3 * tap) : 0;
  const frameCount = scene.frames - 1;
  let frame = p * frameCount;
  pet.x = center;
  pet.y = middle;
  let scale = 1;
  if (scene === hover) {
    const approach = 1 - ease(p / .193);
    const leave = ease((p - .924) / .076);
    const depth = approach + leave;
    scale = .97 - .36 * depth;
    const lean = w < h * 2.6 ? facing * base * .035 : 0;
    pet.x += lean;
    pet.x += facing * min(h * .62, (w - inset - base * 1.77) / 2) * depth;
    pet.y -= base * .134 * depth;
    ctx.globalAlpha = settle;
    sprig(ctx, center + lean - facing * base * .218, middle + base * (.09 + shake * .016), base * .0097, facing, paper, time, "nectar", tap);
    pet.points.push(center + lean - facing * base * .534 - pet.x, middle - base * .049 - pet.y);
    if (tap > 0 && start < 7.6) {
      const extra = min(.96, duration - start - 1);
      frame += extra * ease(tap / .77) * (frameCount - frame) / (duration - start);
    }
  } else if (scene === landing) {
    ctx.globalAlpha = settle;
    sprig(ctx, center, middle + base * .335, base / 100, facing, paper, time, "landing");
    const departure = 7;
    const lead = max(0, departure - start);
    const beat = age + lead * .84 * ease(tap / 1.56) * (duration - age) / (duration - start);
    frame = beat < departure ? beat * 24 : 168 + (beat - departure) * 23 / (duration - departure);
  } else if (scene === walnut) {
    if (tap && start < 2.1) frame += 24 * ease(tap / .69) * (1 - p);
    if (tap && start >= 2.1) {
      const dip = ease(tap / .68) - ease((tap - .97) / .83);
      frame += (31 - frame) * dip;
    }
  } else {
    scale = .87;
    pet.y = middle - base * (.058 - shake * .016);
    ctx.globalAlpha = settle;
    sprig(ctx, pet.x, pet.y + base * .393, base / 100, facing, paper, time, "preen");
    if (tap > 0) {
      const atTap = start * frameCount / duration;
      const target = atTap < 34 ? 42 : atTap < 91 ? 99 : 121;
      frame += max(0, target - atTap) * ease(tap / .7) * (frameCount - frame) / (frameCount - atTap);
      if (atTap > 122) frame = min(frameCount, 103 + tap * 27);
    }
  }
  ctx.globalAlpha = 1;
  paint(ctx, pet, scene, frame, base, opacity, facing, paper, time, scale);
}
