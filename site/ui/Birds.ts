import preeningPair from "./duet.webp";
import finches from "./meet.webp";
import lovebird from "./lovebird.webp";
import sun from "./landing.webp";
import seed from "./walnut.webp";
import nectar from "./nectar.webp";
import { drawMark, ease, type Pet } from "./petMarks";
import { pigment, plumage, type Feather } from "./plumage";
import { flower, perch } from "./Sprig";

const { min, max, round, floor, abs } = Math;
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
const perchTop = .795, perchBottom = .887;
export const scenes = [grooming, hover, landing, walnut, duet, meeting];

type Scene = typeof scenes[number];

const sample = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
sample.canvas.width = 648;
sample.canvas.height = 180;
sample.imageSmoothingQuality = "high";

type RGB = readonly [number, number, number];
type Dye = readonly [RGB, RGB];
const coral: Dye = [[252, 125, 91], [210, 79, 49]];
const jade: Dye = [[84, 224, 188], [14, 132, 111]];
const gold: Dye = [[251, 226, 83], [185, 132, 20]];
const orange: Dye = [[255, 119, 45], [222, 81, 24]];
const sage: Dye = [[184, 218, 94], [103, 138, 44]];
const dyes: Record<Scene["id"], [Dye, Dye]> = {
  walnut: [gold, orange],
  preen: [coral, jade],
  duet: [coral, [[122, 191, 248], [58, 116, 182]]],
  meet: [[[246, 160, 77], [186, 101, 43]], [[255, 96, 67], [211, 65, 43]]],
  nectar: [jade, [[252, 155, 78], [198, 95, 35]]],
  landing: [gold, orange],
};

// 固有色跟随原片的羽色分布，反光只提亮所在羽区。
function featherColor(primary: RGB, secondary: RGB, a: number, b: number, value: number, paper: boolean) {
  const shine = ease((value - .75) / .24);
  const gray = paper ? 77 - 24 * value + 57 * shine : 173 + 78 * value;
  const total = a + b, neutral = max(0, 1 - total);
  const channel = (i: number) => round(gray * neutral + (primary[i] * a + secondary[i] * b) / max(1, total));
  return `rgb(${channel(0)},${channel(1)},${channel(2)})`;
}

const glow = document.createElement("canvas");
glow.width = glow.height = 40;
const brush = glow.getContext("2d")!;
const halo = brush.createRadialGradient(20, 20, 0, 20, 20, 20);
halo.addColorStop(0, "rgba(255,255,250,.52)");
halo.addColorStop(.34, "rgba(249,243,226,.094)");
halo.addColorStop(1, "rgba(240,235,220,0)");
brush.fillStyle = halo;
brush.fillRect(0, 0, 40, 40);

function paint(ctx: CanvasRenderingContext2D, pet: Pet, film: Scene, frame: number, height: number, opacity: number, facing: number, paper: boolean) {
  if (!film.image.naturalWidth || opacity < .01) return;
  const [first, second] = dyes[film.id];
  const theme = paper ? 1 : 0;
  const pitch = film === hover || film === meeting ? 3.44 : 3.72;
  const rows = min(60, max(23, round(height / pitch)));
  const cols = round(rows * film.width / film.height);
  const spacing = height / rows;
  const index = floor(frame), f = frame - index;
  const w = cols * 3, h = rows * 3;
  const bias = film === duet ? .08 : film === walnut ? -.024 : .055;
  const stride = cols + 2;
  const depth = round(rows * .15);
  const feathers = new Array<Feather | undefined>(stride * rows);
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
  ctx.lineWidth = min(spacing * .18, max(paper ? .61 : .56, spacing * .158));
  ctx.lineCap = "round";
  let glint = 0, saturation = 0;
  function solid(x: number, y: number, weight: number) {
    const shine = weight * (.22 + .78 * glint);
    const side = spacing * (.52 + .177 * weight + .066 * shine);
    const alpha = ctx.globalAlpha;
    if (!paper && shine > 0) {
      const radius = spacing * (1.2 + .34 * shine);
      ctx.globalAlpha = alpha * shine * .87;
      ctx.drawImage(glow, x - radius, y - radius, radius * 2, radius * 2);
      ctx.globalAlpha = alpha;
    }
    ctx.fillRect(x - side / 2, y - side / 2, side, side);
    if (shine > 0) {
      const core = side * (paper ? .36 : .79);
      const offset = core * (paper ? .74 : .5);
      ctx.fillStyle = "#fffdf7";
      ctx.globalAlpha = alpha * shine * (paper ? 1 : 1 - .67 * saturation);
      ctx.fillRect(x - offset, y - offset, core, core);
    }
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
      const rod = film === landing && v > perchTop && v < perchBottom;
      if (rod && (abs(u - .51) > .07 || frame < 77 || frame >= 185)) continue;
      if (film === landing && v > .77 && v < .896 && abs(u - .51) > .16) continue;
      const nut = film === walnut && u < .37 && v > .64 && v < .77 && (r - b > 25 || v > .7);
      const branch = film === walnut && v > .72 && lum < .42;
      if (film === walnut && ((v > .66 && u < .235) || (branch && u > .61))) continue;
      if (film === meeting && v > .736 && v < .835 && (u < .2 || u > .755 || (lum < .43 && abs(r - g) < 28))) continue;
      const prop = nut || branch || rod;
      const px = (u - .5) * cols * spacing * facing;
      const tail = film === landing && v >= perchBottom ? .057 : 0;
      const py = (v - .5 - tail) * rows * spacing;
      const rim = film === meeting ? ease((pet.y + py) / (height * .09)) : 1;
      if (prop) {
        const level = nut ? .14 + .47 * lum : .125 + .32 * lum;
        const wood = branch && !nut ? 1 - ease((abs(v - .78 - .43 * (u - .45) ** 2) - .01) / .03) : 1;
        const alpha = opacity * (nut ? .64 : .42) * wood * ease(cover * 1.95);
        ctx.fillStyle = ctx.strokeStyle = paper ? "#646464" : "#d2d2d2";
        drawMark(ctx, px, py, spacing, level, alpha, solid);
        if (nut && alpha > .12) pet.points.push(px, py);
        continue;
      }

      const beak = film === hover && v < .53 && u < .64 && lum < .32;
      const tint = film === landing ? min(r - b, g - b + 42) : film === hover ? r - b : r - g;
      const sky = film === duet && b > r;
      const accent = beak ? 0 : ease(((sky ? b - r : tint) - 20) / (sky ? 66 : 78));
      const white = film === meeting && (u > .52 || v < .45);
      const cool = film === grooming ? ease((b - r + 6) / 45) : 0;
      const luster = lum + .13 * accent + (film === meeting && !white ? .146 : 0);
      const tone = clamp(.46 + 1.18 * (lum - .54) + .26 * accent + (white ? -.113 : bias));
      const foot = v > .715 && cover < .68;
      const mask = ease((cover - .36) / .48) * (1 - ease((v - .68) / .105));
      feathers[row * stride + col + 1] = {
        px, py, x: u * film.width, y: v * film.height,
        r, g, b, cover, luster, tone, accent, sky, mask, cool, pale: white, fine: beak || foot,
        opacity: opacity * rim * ease(cover * (beak ? 6.8 : 2.17)),
      };
    }
  }

  // 栖枝遮住的尾羽用两端可见的羽点衔接，落枝时沿纵向，玄凤沿斜向。
  function joinTail(start: number, end: number) {
    const a = feathers[start], b = feathers[end];
    if (!a || !b) return;
    const dx = b.px - a.px, dy = b.py - a.py;
    const steps = round(max(abs(dx), abs(dy)) / spacing);
    const x0 = start % stride, y0 = floor(start / stride);
    for (let j = 1; j < steps; j++) {
      const t = j / steps;
      const col = round(x0 + (end % stride - x0) * t);
      const row = round(y0 + (floor(end / stride) - y0) * t);
      feathers[row * stride + col] ??= {
        ...b, px: a.px + dx * t, py: a.py + dy * t, opacity: min(a.opacity, b.opacity), fine: true,
      };
    }
  }
  if (film === landing) {
    const top = Math.ceil(perchTop * rows - .5) - 1;
    const bottom = Math.ceil(perchBottom * rows - .5);
    for (let col = 1; col <= cols; col++) joinTail(top * stride + col, bottom * stride + col);
  } else if (film === walnut) {
    let last = -1;
    for (let col = Math.ceil(cols * .61); col <= cols; col++) {
      for (let row = rows - 1; row >= rows * .71; row--) {
        const k = row * stride + col;
        const p = feathers[k];
        if (!p || p.cover < .14) continue;
        if (last !== -1 && row > floor(last / stride)) joinTail(last, k);
        last = k;
        break;
      }
    }
  }

  const shade = plumage[film.id](feathers);
  for (let k = 0; k < feathers.length; k++) {
    const p = feathers[k];
    if (!p) continue;
    const { px, py, cover } = p;
    // 按 3×3 邻域的覆盖率归并羽色明暗，保留喙尖和飞羽的原始轮廓。
    let weight = 0, lusterSum = 0, toneSum = 0, red = 0, green = 0, blue = 0;
    for (let r = -1; r <= 1; r++) {
      for (let c = -1; c <= 1; c++) {
        const q = feathers[k + r * stride + c];
        if (!q) continue;
        const factor = (r ? 1 : 2) * (c ? 1 : 2) * q.cover;
        lusterSum += q.luster * factor;
        toneSum += q.tone * factor;
        red += q.r * factor;
        green += q.g * factor;
        blue += q.b * factor;
        weight += factor;
      }
    }
    const tone = .24 * p.tone + .76 * toneSum / weight;
    const localLight = lusterSum / weight;
    const contrast = p.luster - localLight;
    const luster = localLight + .32 * contrast;
    // 眼部、羽缝等孤立的深色采样以周围羽色为参照，两种主题共用中间点形。
    const shadow = ease((-contrast - .045) / .18) * ease((cover - .45) / .45);

    // 沿同一片羽区向上下量厚度，遇到空隙即止。下方较厚处靠近背缘，反之靠近腹缘。
    let up = 1, down = 1, slope = 0;
    for (let j = 1; j <= depth; j++) {
      up *= feathers[k - stride * j]?.cover ?? 0;
      down *= feathers[k + stride * j]?.cover ?? 0;
      slope += down - up;
    }
    const back = ease(slope / depth);
    const belly = ease(-slope / depth);
    const ink = p.fine ? undefined : shade?.(p, tone, luster, back, belly);
    const density = ink?.density ?? 1;
    const pinprick = ease((contrast - .055) / .21);
    glint = (ink?.light ?? 0) * p.mask * (1 - shadow) * (1 - .55 * pinprick);
    // 疏处以小加号为下限，透明度随轮廓覆盖率和出入场变化。
    const level = clamp(ink?.base ?? .15 + .7 * tone);
    const inner = .22 + max(0, level - .22) * density;
    const base = p.fine ? .44 : (inner + (.46 - inner) * shadow) * (.65 + .35 * cover);
    const value = base + (1 - base) * glint * .84;
    const alpha = p.opacity * clamp((paper ? .66 : .6) + .79 * value);
    if (alpha > .12) pet.points.push(px, py);
    const r = .72 * p.r + .28 * red / weight;
    const g = .72 * p.g + .28 * green / weight;
    const b = .72 * p.b + .28 * blue / weight;
    const [primary, secondary] = pigment[film.id](r, g, b, p, ink?.iridescence ?? 0);
    const alternate = film === duet && b <= r ? sage : second;
    saturation = clamp(primary + secondary) * (1 - (ink?.iridescence ?? 0));
    ctx.strokeStyle = ctx.fillStyle = featherColor(first[theme], alternate[theme], primary, secondary, value, paper);
    const size = spacing * (.9 + .18 * ease(value * 1.64));
    drawMark(ctx, px, py, size, value, alpha, solid);
  }
  ctx.restore();
}

export function drawBird(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, age: number, visit: number, time: number, pet: Pet, paper: boolean) {
  const duration = scene.duration;
  const facing = visit % 2 ? -1 : 1;
  const tap = pet.tapped < 0 ? 0 : time - pet.tapped;
  const start = age - tap;
  const inset = min(w * .22, max(0, (2.15 * h - w) * .55));
  const room = w - inset;
  const center = (w + inset) / 2;
  const middle = h / 2;
  const p = age / duration;
  const opacity = ease(age / .56) * ease((duration - age) / .66);
  const settle = ease(age / .32) * ease((duration - age) / .32);
  const frameCount = scene.frames - 1;
  let frame = p * frameCount;
  let height: number;
  pet.x = center;
  pet.y = middle;
  if (scene === duet || scene === meeting) {
    const together = scene === duet;
    if (tap > 0) {
      const origin = start * frameCount / duration;
      const cues = together ? [79, 151, 182] : [68, 121, 160];
      const cue = cues.find(point => point > origin + 7) ?? frameCount;
      const advance = min(40, cue - origin);
      frame += advance * ease(tap / 1.14) * (frameCount - frame) / (frameCount - origin);
    }
    if (together) {
      height = min(1.07 * h, room / .97);
      pet.y = middle - height * .018;
      perch(ctx, center, pet.y + height * .246, height * .7, paper, settle);
    } else {
      height = min(h * 1.58, w * .885);
      const ground = h * .782;
      pet.x = w / 2 + inset * .1 + facing * height * .063;
      pet.y = ground - height * .277;
      perch(ctx, pet.x, ground, height * .728, paper, settle);
    }
  } else if (scene === hover) {
    height = min(.98 * h, room / 1.83);
    pet.x -= facing * height * .012;
    const x = pet.x - facing * height * .55;
    const y = middle - .038 * height;
    flower(ctx, x, y, height, facing, paper, settle, tap, pet);
    if (tap > 0 && start < 7.6) {
      const extra = min(.96, duration - start - 1);
      frame += extra * ease(tap / .77) * (frameCount - frame) / (duration - start);
    }
  } else if (scene === landing) {
    height = min(h * .985, room / 1.77);
    perch(ctx, center, middle + height * .333, height * .46, paper, settle);
    const departure = 7;
    const lead = max(0, departure - start);
    const beat = age + lead * .84 * ease(tap / 1.56) * (duration - age) / (duration - start);
    frame = beat < departure ? beat * 24 : 168 + (beat - departure) * 23 / (duration - departure);
  } else if (scene === walnut) {
    height = min(h * 1.09, room / 1.29);
    pet.x -= facing * .136 * height;
    pet.y -= .048 * height;
    if (tap && start < 2.1) frame += 24 * ease(tap / .69) * (1 - p);
    if (tap && start >= 2.1) {
      const dip = ease(tap / .68) - ease((tap - .97) / .83);
      frame += (31 - frame) * dip;
    }
  } else {
    height = min(h * .972, room / .87);
    perch(ctx, pet.x, middle + height * .452, height * .56, paper, settle);
    if (tap > 0) {
      const atTap = start * frameCount / duration;
      const target = atTap < 34 ? 42 : atTap < 91 ? 99 : 121;
      frame += max(0, target - atTap) * ease(tap / .7) * (frameCount - frame) / (frameCount - atTap);
      if (atTap > 122) frame = min(frameCount, 103 + tap * 27);
    }
  }
  paint(ctx, pet, scene, frame, height, opacity, facing, paper);
}
