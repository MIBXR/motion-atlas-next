import preeningPair from "./duet.webp";
import finches from "./meet.webp";
import lovebird from "./lovebird.webp";
import sun from "./landing.webp";
import seed from "./walnut.webp";
import nectar from "./nectar.webp";
import { drawMark, ease, type Pet } from "./petMarks";
import { flower, perch } from "./Sprig";

const { min, max, round, floor, sin, abs } = Math;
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
const duet = { ...clip(preeningPair, 16, 192, 144, 124), id: "duet", duration: 8, opening: [1.96, 4.18] } as const;
const meeting = { ...clip(finches, 12, 192, 192, 108), id: "meet", duration: 8.2, opening: [.98, 2.16] } as const;
export const scenes = [grooming, hover, landing, walnut, duet, meeting];

type Scene = typeof scenes[number];

const sample = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
const maxRows = 76;
sample.canvas.width = maxRows * 12;
sample.canvas.height = maxRows * 3;
sample.imageSmoothingQuality = "high";

function ramp(ink: number[], accent: number[]) {
  return Array.from({ length: 12 }, (_, i) => {
    const rgb = ink.map((n, j) => round(n + (accent[j] - n) * i / 11));
    return "rgb(" + rgb.join(",") + ")";
  });
}

function palette(night: number[], day: number[]) {
  return [ramp([239, 239, 239], night), ramp([70, 70, 70], day)];
}

const coral = palette([249, 151, 123], [183, 77, 54]);
const amber = palette([246, 185, 99], [166, 99, 24]);
const blue = palette([142, 188, 220], [65, 117, 157]);
const jade = palette([115, 208, 183], [32, 126, 110]);

type Framing = { height: number; scale: number; facing: number; room: number; airborne: number };

function paint(ctx: CanvasRenderingContext2D, pet: Pet, film: Scene, frame: number, opacity: number, paper: boolean, framing: Framing) {
  const { height, scale, facing, room, airborne } = framing;
  if (!film.image.naturalWidth || opacity < .01) return;
  const tones = (film === hover ? jade : film === landing ? amber : coral)[paper ? 1 : 0];
  const companion = blue[paper ? 1 : 0];
  const dot = film === meeting ? 4.25 : film === landing || film === hover ? 4.1 : 3.98;
  const rows = min(maxRows, max(22, round(height / dot)));
  const cols = round(rows * film.width / film.height);
  const launch = film === landing ? ease((frame - 185) / 6) : 0;

  const spacing = height * scale * (1 - .48 * launch) / rows;
  const exit = min(.38 * height, .225 * room) * launch;
  const approach = (1 - airborne) * max(0, min(.26 * height, (room - height * 1.16) * .44));
  const index = floor(frame), f = frame - index;
  const w = cols * 3, h = rows * 3;
  const bias = film === meeting || film === duet ? .061 : film === walnut ? -.058 : .032;
  function read(i: number, x: number) {
    const sx = i % film.columns * film.width;
    const sy = floor(i / film.columns) * film.height;
    sample.drawImage(film.image, sx, sy, film.width, film.height, x, 0, w, h);
  }
  sample.clearRect(0, 0, w * 2, h);
  read(index, 0);
  read(min(index + 1, film.frames - 1), w);
  const pixels = sample.getImageData(0, 0, w * 2, h).data;
  ctx.save();
  ctx.translate(pet.x, pet.y);
  let glyphSize = spacing;
  const strokeWidth = (s: number) => min(s * .18, max(paper ? .64 : .56, s * (paper ? .147 : .131)));
  ctx.lineWidth = strokeWidth(spacing);
  function solid(x: number, y: number, weight: number) {
    const side = glyphSize * (.562 + .24 * weight);
    ctx.fillRect(x - side / 2, y - side / 2, side, side);
  }

  // 九个子采样点同时决定覆盖率和重心，让喙尖和飞羽在格点之间连续移动。
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let r = 0, g = 0, b = 0, mass = 0, dx = 0, dy = 0;
      for (let j = 0; j < 3; j++) {
        let a = ((row * 3 + j) * w * 2 + col * 3) * 4;
        for (let i = 0; i < 3; i++, a += 4) {
          const n = a + w * 4;
          const left = pixels[a + 3] * (1 - f), right = pixels[n + 3] * f;
          const weight = left + right;
          if (!weight) continue;
          r += pixels[a] * left + pixels[n] * right;
          g += pixels[a + 1] * left + pixels[n + 1] * right;
          b += pixels[a + 2] * left + pixels[n + 2] * right;
          mass += weight;
          dx += (i - 1) * weight;
          dy += (j - 1) * weight;
        }
      }
      const cover = mass / (255 * 9);
      if (cover < .055) continue;
      r /= mass;
      g /= mass;
      b /= mass;
      const u = (col + .5 + dx / (3 * mass)) / cols;
      const v = (row + .5 + dy / (3 * mass)) / rows;
      const lum = (.26 * r + .62 * g + .12 * b) / 255;
      const onPerch = film === landing && v > .796 && v < .891;
      if (onPerch && (abs(u - .51) > .066 || frame < 77 || frame >= 185 || (g > b + 22 && r > g + 19))) continue;
      if (film === landing && v > .768 && v < .897 && abs(u - .51) > .16) continue;
      const nut = film === walnut && u < .382 && v > .636;
      const branch = film === walnut && v > .72 && lum < .42;
      if (film === walnut && ((v > .66 && u < .235) || (branch && u > .61))) continue;
      if (film === meeting && v > .74 && v < .83 && (u < .19 || u > .77 || (lum < .42 && abs(r - g) < 20))) continue;
      const prop = nut || branch || onPerch;
      // 同伴在高处时透视缩小，停在枝上的草雀始终保持原有大小。
      const flight = airborne < 1 && (u > (frame < 46 ? .54 : .513) || (v < .48 && frame < 162));
      const pitch = flight ? spacing * airborne : spacing;
      if (glyphSize !== pitch) {
        glyphSize = pitch;
        ctx.lineWidth = strokeWidth(pitch);
      }
      const offset = flight ? approach : 0;
      const px = ((u - .5) * cols * pitch + offset + exit) * facing;
      // 帧表里的横杆比页面上的细栖枝厚，合拢横杆遮住的尾羽间隙。
      const tail = film === landing && v >= .891 ? .066 : 0;
      const py = (v - .5 - tail) * rows * pitch + (spacing - pitch) * rows * .277 - height * .29 * launch;
      if (prop) {
        const square = spacing * (nut ? .28 + .38 * lum : .36);
        ctx.globalAlpha = opacity * (nut ? .6 : .37) * ease(cover * 1.95);
        ctx.fillStyle = paper ? "#555" : "#ddd";
        ctx.fillRect(px - square / 2, py - square / 2, square, square);
        if (nut && ctx.globalAlpha > .12) pet.points.push(px, py);
        continue;
      }

      const beak = film === hover && v < .53 && u < .69 && lum < .32;
      const tint = film === landing ? min(r - b, g - b + 42) : film === hover ? r - b : r - g;
      const sky = film === duet && b > r;
      const accent = beak ? 0 : ease(((sky ? b - r : tint) - 20) / (sky ? 66 : 78));
      const density = beak ? .76 : .48 + 1.28 * (lum - .54) + .235 * accent + bias;
      const value = clamp(max(.171, density) * (.61 + .39 * cover));
      const strength = clamp((paper ? .64 : .5) + .87 * value);
      const alpha = opacity * strength * ease(cover * (beak ? 5.4 : 1.95));
      if (alpha > .12) pet.points.push(px, py);
      ctx.strokeStyle = ctx.fillStyle = (sky ? companion : tones)[round(11 * accent)];
      drawMark(ctx, px, py, pitch * (.86 + .29 * ease(value * 1.64)), value, alpha, solid);
    }
  }
  ctx.restore();
}

export function drawBird(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, age: number, visit: number, time: number, pet: Pet, paper: boolean) {
  const duration = scene.duration;
  const facing = visit % 2 ? -1 : 1;
  const tap = pet.tapped < 0 ? 0 : time - pet.tapped;
  const start = age - tap;
  const inset = min(w * .24, max(0, (2.15 * h - w) * .55));
  const room = w - inset;
  const center = (w + inset) / 2;
  const middle = h * .5;
  // 取景按每组帧中实际可见的鸟身和翼展计算。
  let base = h, scale = 1, airborne = 1;
  const p = age / duration;
  const opacity = ease(age / .56) * ease((duration - age) / .66);
  const settle = ease(age / .32) * ease((duration - age) / .32);
  const shake = tap ? sin(12 * tap) * Math.exp(-3 * tap) : 0;
  const frameCount = scene.frames - 1;
  let frame = p * frameCount;
  pet.x = center;
  pet.y = middle;
  if (scene === duet || scene === meeting) {
    const together = scene === duet;
    base = together ? min(1.07 * h, room / .97) : min(2.09 * h, w * .90);
    const ground = middle + (together ? base * .228 : h * .173);
    if (tap > 0) {
      const origin = start * frameCount / duration;
      const cues = together ? [79, 151, 182] : [68, 121, 160];
      const cue = cues.find(point => point > origin + 7) ?? frameCount;
      const advance = min(40, cue - origin);
      frame += advance * ease(tap / 1.14) * (frameCount - frame) / (frameCount - origin);
    }
    if (together) {
      pet.y = ground - base * .246;
      perch(ctx, center, ground, base * .70, paper, settle);
    } else {
      const close = ease((frame - 57) / 13) - ease((frame - 144) / 8);
      const far = min(1, h * .807 / base, w * .393 / base);
      airborne = far + (1 - far) * close;
      pet.x = w / 2 + inset * .13 + facing * base * .063;
      pet.y = ground - base * .277;
      perch(ctx, pet.x, ground, base * .737, paper, settle);
    }
  } else if (scene === hover) {
    if (tap > 0 && start < 7.6) {
      const extra = min(.96, duration - start - 1);
      frame += extra * ease(tap / .77) * (frameCount - frame) / (duration - start);
    }
    const depth = 1 - ease(p / .193) + ease((p - .924) / .076);
    const sip = ease((frame - 95) / 68) - ease((frame - 233) / 37);
    base = min(1.26 * h, room / 1.285);
    const near = min(base, .974 * h);
    scale = (near + (base - near) * sip) / base * (1 - .28 * depth);
    // 花心固定在喙尖落点，伸喙时围绕这个位置调整取景。
    const x = center - facing * base * .424;
    const y = middle - .034 * near;
    const reach = .55 * base * scale;
    const travel = min(.64 * h, max(0, room * .5 - base * .58));
    const wing = .94 - .45 * ease((frame - 17) / 61);
    pet.x = x + facing * min(reach + travel * depth, room * .5 + base * .424 - scale * base * wing - 2);
    pet.y = y + .038 * base * scale;
    const bloom = min(1, base / 163, room / 182);
    flower(ctx, x, y, bloom, facing, paper, settle, tap, pet);
  } else if (scene === landing) {
    const departure = 7;
    const lead = max(0, departure - start);
    const beat = age + lead * .84 * ease(tap / 1.56) * (duration - age) / (duration - start);
    frame = beat < departure ? beat * 24 : 168 + (beat - departure) * 23 / (duration - departure);
    const folded = ease((frame - 91) / 28) - ease((frame - 154) / 24);
    const glide = 1 - ease((frame - 30) / 29);
    const spread = min(.944 * h, room / 1.49);
    base = min(1.53 * h, room / .78);
    const takeoff = ease((frame - 175) / 11);
    const course = spread + (base - spread) * folded;
    scale = (course + .37 * spread * glide - takeoff * max(0, spread - room * .532)) / base;
    pet.y += .017 * h - .205 * base * folded;
    const ground = pet.y + .316 * course;
    perch(ctx, center, ground, min(.56 * h, course * .46), paper, settle);
  } else if (scene === walnut) {
    base = min(h * 1.09, room / 1.29);
    pet.x -= facing * .136 * base;
    pet.y -= .048 * base;
    if (tap && start < 2.1) frame += 24 * ease(tap / .69) * (1 - p);
    if (tap && start >= 2.1) {
      const dip = ease(tap / .68) - ease((tap - .97) / .83);
      frame += (31 - frame) * dip;
    }
  } else {
    base = min(h * .972, room / .87);
    pet.y = middle + base * shake * .016;
    perch(ctx, pet.x, pet.y + base * .452, base * .56, paper, settle);
    if (tap > 0) {
      const atTap = start * frameCount / duration;
      const target = atTap < 34 ? 42 : atTap < 91 ? 99 : 121;
      frame += max(0, target - atTap) * ease(tap / .7) * (frameCount - frame) / (frameCount - atTap);
      if (atTap > 122) frame = min(frameCount, 103 + tap * 27);
    }
  }
  paint(ctx, pet, scene, frame, opacity, paper, {
    height: base, scale, facing, airborne, room: scene === meeting ? w - inset * .26 : room,
  });
}
