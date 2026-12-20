import { ease } from "./petMarks";

export type Feather = {
  x: number; y: number; cover: number; tone: number; luster: number;
  accent: number; sky: boolean; fine: boolean; mask: number;
  px: number; py: number; opacity: number;
};

type Field = (Feather | undefined)[];
type Shading = (p: Feather, tone: number, luster: number, back: number, belly: number) =>
  { base: number; light: number; density: number };

function patch(x: number, y: number) {
  return ease(1 - .65 * (x * x + y * y));
}

export function cockatiel(feathers: Field): Shading | undefined {
  // 颊斑随头部俯仰，折翼围绕帧内的白色翼斑转动。坐标以原帧像素计。
  let cx = 0, cy = 0, weight = 0;
  for (const p of feathers) {
    if (!p) continue;
    const n = p.cover * p.accent ** 2;
    cx += n * p.x;
    cy += n * p.y;
    weight += n;
  }
  if (!weight) return;
  cx /= weight;
  cy /= weight;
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
    const base = .13 + .68 * tone + .073 * head + .06 * p.accent + flight * (.165 * vane - .075)
      + .076 * tip - .097 * belly - .142 * collar - .115 * seam - .117 * down - .16 * throat;
    return { light, base, density: ease((1.1 - gaps) / .94) };
  };
}
