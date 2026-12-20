import { ease } from "./petMarks";

export type Feather = {
  x: number; y: number; cover: number; tone: number; luster: number;
  r: number; g: number; b: number;
  accent: number; sky: boolean; cool: number; pale: boolean; fine: boolean; mask: number;
  px: number; py: number; opacity: number;
};

type Pigment = (r: number, g: number, b: number, p: Feather, iridescence: number) => [number, number];
export const pigment: Record<keyof typeof plumage, Pigment> = {
  walnut(r, g, b, { x }) {
    const cheek = ease((r - g - 19) / 52) * ease((r - 106) / 81);
    const yellow = ease((g - b - 8) / 44) * (1 - cheek);
    return [yellow * (1 - .68 * ease((x - 96) / 22)), cheek];
  },
  preen(r, g, b) {
    return [ease((r - g - 12) / 79) * ease((r - 125) / 92), ease((b - r - 10) / 58) * ease((g - r + 14) / 70)];
  },
  duet(r, g, b) {
    const cheek = ease((r - g - 11) / 75) * ease((r - 110) / 104);
    const wing = b > r ? ease((b - r - 8) / 45) * ease((b - g + 15) / 50) * .75
      : ease((g - b - 15) / 68) * ease((r - b) / 22) * (1 - cheek) * .43;
    return [cheek, wing];
  },
  landing(r, g, b) {
    const yellow = ease((r - b - 20) / 83) * ease((r - 70) / 61);
    const orange = ease((r - g - 24) / 105) * yellow;
    return [yellow - orange, orange];
  },
  meet(r, g, b, { y }) {
    const bill = ease((r - g - 42) / 60) * ease((r - 125) / 54) * ease((74 - y) / 5);
    const cheek = ease((r - g - 10) / 56) * ease((r - b - 13) / 28) * (1 - bill);
    return [cheek * (y > 77 ? .5 : 1), bill];
  },
  nectar(r, g, b, _p, iridescence) {
    const copper = ease((r - g - 15) / 57) * ease((r - 47) / 109);
    const green = Math.max(iridescence, ease((g - r + 14) / 43) * ease((g - b - 3) / 35));
    return [green * (1 - .48 * copper), copper * (1 - .46 * green)];
  },
};

type Field = (Feather | undefined)[];
type Shading = (p: Feather, tone: number, luster: number, back: number, belly: number) =>
  { base: number; light: number; density: number; iridescence?: number };

function patch(x: number, y: number) {
  return ease(1 - .65 * (x * x + y * y));
}

function center(field: Field, select: (p: Feather) => number) {
  let x = 0, y = 0, sum = 0;
  for (const p of field) {
    if (!p) continue;
    const w = select(p) * p.cover;
    x += p.x * w;
    y += p.y * w;
    sum += w;
  }
  return sum ? { x: x / sum, y: y / sum } : undefined;
}

function density(gaps: number) {
  return ease((1.14 - gaps) / .98);
}

function cockatiel(feathers: Field): Shading | undefined {
  // 颊斑随头部俯仰，折翼围绕帧内的白色翼斑转动。坐标以原帧像素计。
  const cheek = center(feathers, p => p.accent ** 2);
  if (!cheek) return;
  const { x: cx, y: cy } = cheek;
  const lift = Math.max(0, Math.min(1, (64 - cy) / 28));
  const angle = .23 + .39 * lift;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return (p, tone, luster, back, belly) => {
    const x = p.x - cx, y = p.y - cy;
    const head = ease((16 - Math.hypot(x + 2, y)) / 6);
    const crown = patch((x + 4 - 4 * lift) / 8, (y + 8 + .19 * x - lift) / 4.5);
    const throat = patch((x + 3) / 7, (y - 8) / 6);

    // s 沿折翼指向尾尖，d 沿翼面指向腹部。
    const s = (p.x - 104) * cos + (p.y - 59) * sin;
    const d = (p.y - 59) * cos - (p.x - 104) * sin;
    const collar = patch((s + 24 + .29 * d) / 5.8, (d + 6) / 11) * (1 - head);
    const seam = patch((s + 18 - .53 * d - .055 * d * d) / 3.78, (d - 4.5) / 10.5);
    const down = ease((d - 7) / 12) * (1 - head) * ease((22 - d) / 5);
    const shoulder = patch((s + 14 - 3 * lift) / 8, (d + 10 + .12 * s) / 4.4);
    const scapular = patch((s - 5) / 11, (d + 9 - .17 * s) / 5);
    const flight = ease((s + 17) / 9) * ease((25 - s) / 11) * patch(0, (d - 3) / 8);
    const vane = .5 + .5 * Math.cos(.56 * (s - 1.78 * d + .035 * d * d) + .8 * Math.cos(.25 * s));
    const tip = ease((s - 20) / 14) * ease((luster - .63) / .2);

    const fleck = .5 + .5 * Math.cos(.48 * s - .46 * d + 1.4 * lift + .45 * Math.sin(.51 * s));
    const glint = .465 * crown + (.89 * shoulder + .64 * scapular) * (.43 + .57 * fleck)
      + .49 * flight * vane + .64 * tip;
    const light = ease((glint + 1.27 * (luster - .68) + .2 * back - .25) / .6);
    const gaps = .36 * collar + .97 * seam + .32 * down + .87 * flight * (1 - vane) ** 2;
    const base = .1 + .65 * tone + .12 * head + .14 * p.accent + flight * (.19 * vane - .034)
      + .076 * tip - .097 * belly - .142 * collar - .115 * seam - .117 * down - .16 * throat;
    return { light, base, density: ease((1.1 - gaps) / .94) };
  };
}

function preening(field: Field): Shading | undefined {
  const face = center(field, p => p.accent ** 2);
  const wing = center(field, p => p.cool * ease((p.y - 40) / 12));
  if (!face || !wing) return;
  return (p, tone, luster, back, belly) => {
    const x = p.x - face.x, y = p.y - face.y;
    const u = p.x - wing.x, v = p.y - wing.y;
    const plume = p.cool * ease((p.y - 40) / 16);
    const ribs = .5 + .5 * Math.cos(.56 * u + .39 * v + .003 * v * v);
    const seam = patch((u + .44 * v - 19) / 6, v / 28);
    const bib = patch((x - 2) / 19, (y - 11) / 15);
    const neck = patch((x - 2) / 26, (y - 25 + .27 * x) / 6);
    const brow = patch((x + 7) / 13, (y + 17) / 9);
    const shoulder = patch((u - 8) / 14, (v + 21) / 16);
    const gaps = .7 * seam + .55 * neck + .26 * belly + plume * (.095 + .64 * ribs);
    const light = ease((luster + .26 * brow + .04 * bib + .63 * shoulder * (1 - ribs) + .105 * back - .758) / .31)
      * (.73 + .27 * Math.cos(.39 * x - .18 * y));
    const breast = patch((p.x - 77) / 14, (p.y - 78) / 19);
    const base = .16 + .6 * tone + .19 * plume * (1 - ribs) + .08 * shoulder + .17 * breast - .12 * belly - .16 * gaps;
    return { base, light: light * (1 - .49 * bib), density: density(gaps) };
  };
}

function lovebirds(field: Field): Shading | undefined {
  const red = center(field, p => p.sky ? 0 : p.accent ** 2);
  const blue = center(field, p => p.x > 72 && p.y < 52 ? Math.max(0, p.tone - .7) : 0);
  if (!red || !blue) return;
  return (p, tone, luster, back, belly) => {
    const right = p.x > (red.x + blue.x) / 2 && (p.sky || p.accent < .16);
    const face = right ? blue : red;
    const x = (p.x - face.x) * (right ? -1 : 1), y = p.y - face.y;
    const centerX = right ? 104 : 46;
    const side = (p.x - centerX) * (right ? -1 : 1);
    const brow = patch(x / 10, (y + 11) / 8);
    const cheek = patch((x + 4) / 9, y / 8);
    const nape = patch((x + 12) / 14, (y - 10 - .35 * x) / 6);
    const shoulder = patch((side + 15) / 11, (p.y - 46 - .3 * x) / 15);
    const drape = patch((side + 12 + (p.y - 65) * .14) / 4.2, (p.y - 68) / 23);
    const bib = patch((side - 2) / 14, (p.y - 61) / 14);
    const tips = ease((p.y - 70) / 20);
    const vane = .5 + .5 * Math.cos(.57 * side - .1 * y);
    const gaps = .68 * drape + .5 * nape + .28 * tips + .19 * belly + .45 * vane * ease((-side - 7) / 9);
    const light = ease((.79 * luster + .24 * brow + .09 * cheek + .49 * shoulder + .15 * back - .67) / .28)
      * (.74 + .26 * vane);
    const base = .158 + .6 * tone + .098 * (bib + cheek) + .135 * shoulder - .12 * belly - .185 * gaps
      + .035 * Math.cos(.45 * y + .023 * x * x);
    return { base, light, density: density(gaps) };
  };
}

function hummingbird(field: Field): Shading | undefined {
  const upperLight = (p: Feather) => p.y < 45 ? p.luster ** 6 : 0;
  const upper = center(field, upperLight);
  const lower = center(field, p => p.y > 50 ? p.luster ** 3 : 0);
  if (!upper || !lower) return;
  // 排除快速掠过的翼尖反光，避免喉斑跟着扇翼左右跳动。
  const neck = center(field, p => upperLight(p) * ease((30 - Math.abs(p.x - upper.x)) / 17)) ?? upper;
  // 喉斑和腹侧亮羽之间的轴随悬停、俯身转动。
  const ax = lower.x - neck.x, ay = lower.y - neck.y;
  const length = Math.hypot(ax, ay);
  return (p, tone, luster, back, belly) => {
    const x = p.x - neck.x, y = p.y - neck.y;
    const dx = p.x - lower.x, dy = p.y - lower.y;
    const cross = (x * ay - y * ax) / length;
    const along = (x * ax + y * ay) / (length * length);
    const collar = patch((along - .42 + .009 * cross) / .19, cross / 14);
    const flight = ease((x - 6 - .47 * y) / 16) * ease((20 - y) / 9);
    const rays = .5 + .5 * Math.cos(22 * Math.atan2(y - 4, x - 10));
    const throat = patch((x + 2) / 9, (y - 1) / 6);
    const flank = patch(dx / 15, (dy + 2) / 7);
    const wrist = patch((x - 14) / 10, (y - 6) / 8);
    const gaps = flight * (.056 + .645 * rays) + .47 * wrist + .31 * belly + .53 * collar;
    const head = patch((x + 4) / 16, (y + 2) / 12);
    const mantle = patch((along - .87) / .7, (cross - 11) / 9);
    const iridescence = Math.max(.88 * head, throat, mantle);
    // 喉斑与肩背分开取光，翼面掠过头部时由原片明暗控制反光。
    const gorget = patch((x - 2) / 8, (y - 2 + .44 * x) / 4.5);
    const shoulder = patch((along - .48) / .28, (cross - 11) / 6.5);
    const fleck = .5 + .5 * Math.cos(.46 * cross - 8 * along);
    const light = ease((luster + .08 * throat + .09 * flank + .22 * back - .73 - .29 * collar) / .29)
      * (.61 + .39 * fleck);
    const reflection = Math.max(gorget, shoulder, mantle * back) * ease((luster - .29) / .28);
    const wing = flight * ease((cross - 10) / 13) * ease((luster - .31) / .225) * (.6 + .4 * back) * (1 - .55 * rays);
    const base = .16 + .62 * tone + .087 * mantle + .15 * flight * (1 - rays)
      - .096 * belly - .17 * gaps - .123 * collar;
    return { base, light: Math.max(light, reflection, wing), density: density(gaps), iridescence };
  };
}

function conure(field: Field): Shading | undefined {
  const body = center(field, p => p.accent ** 2);
  if (!body) return;
  return (p, tone, luster, back, belly) => {
    const x = Math.abs(p.x - body.x), y = p.y - body.y;
    const fan = ease((x - 13) / 22);
    const arms = .5 + .5 * Math.cos(20 * Math.atan2(y + 6, x - 11) - .055 * x);
    const wrist = patch((x - 21) / 12, (y + 10) / 15);
    const mantle = patch(x / 10, (y + 13) / 8);
    const keel = patch((x - 6) / 5, y / 9);
    const fold = patch((x - 12) / 4, (y - 2) / 13);
    const gaps = .72 * fan * arms + .63 * fold + .31 * ease((y - 3) / 12);
    const light = ease((.92 * luster + .145 * mantle + .195 * wrist + .176 * back - .686) / .27)
      * (.76 + .24 * Math.cos(.46 * x + .32 * y));
    const flight = patch((x - 40) / 17, (y + 16) / 14) * fan;
    const base = .17 + .63 * tone + .127 * keel + .18 * fan * (1 - arms) - .17 * gaps - .09 * belly;
    return { base, light: Math.max(light, flight * ease((luster - .41) / .39)), density: density(gaps) };
  };
}

function finches(field: Field): Shading | undefined {
  const dark = center(field, p => !p.pale && p.y < 78 ? 1 : 0);
  const pale = center(field, p => p.pale && p.y < 78 ? ease((p.luster - .52) / .14) : 0);
  if (!dark) return;
  return (p, tone, luster, back, belly) => {
    const white = p.pale;
    const body = white && pale ? pale : dark;
    const x = (p.x - body.x) * (white ? -1 : 1), y = p.y - body.y;
    const crown = patch((x - 11) / 6, (y + 7) / 5);
    const shoulder = patch((x + 5) / 9, (y + 3 + x * .28) / 5);
    const fold = patch(x / 14, (y - 2 + .29 * x) / 2.7);
    const nape = patch((x - 5 - .22 * y) / 4, (y + 6) / 6);
    const gaps = .76 * fold + .33 * belly + .42 * nape;
    const light = ease((luster + .26 * crown + .21 * shoulder + .18 * back - (white ? .85 : .73)) / .26)
      * (.8 + .2 * Math.cos(.52 * x - .28 * y)) * (1 - .87 * nape);
    const bill = ease((p.r - p.g - 44) / 57) * ease((p.r - 120) / 55);
    const base = .16 + .66 * tone + .045 * back - .1 * belly - .155 * gaps + .073 * shoulder + .15 * bill;
    return { base, light, density: density(gaps) };
  };
}

export const plumage = {
  walnut: cockatiel,
  preen: preening,
  duet: lovebirds,
  nectar: hummingbird,
  landing: conure,
  meet: finches,
};
