import { drawMark } from "./petMarks";

type Pen = CanvasRenderingContext2D;
type Point = [number, number];
const { cos, sin, hypot, PI, ceil } = Math;

const bark = ["#a88063", "#d6ac7b", "#f1d4a5"];
const foliage = ["#439389", "#73b888", "#c1d793"];
const bloom = ["#ce463e", "#ff784e", "#ffbd74"];

export function sprig(ctx: Pen, x: number, y: number, scale: number, facing: number, paper: boolean, time: number, scene: "landing" | "preen" | "nectar", tap = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);
  const stem = paper ? ["#75533e", "#98603a", "#b5763d"] : bark;
  const leaves = paper ? ["#176e67", "#458465", "#729442"] : foliage;
  const petals = paper ? ["#a93942", "#df4536", "#f18030"] : bloom;
  const alpha = ctx.globalAlpha;
  const step = scale < .7 ? 2.18 : 1.76;
  ctx.lineWidth = step * .27;
  function spark(px: number, py: number) {
    ctx.fillRect(px - step * .355, py - step * .355, step * .71, step * .71);
  }
  function stroke(a: Point, mid: Point, b: Point, width: number, colors: string[], leaf = false) {
    const length = hypot(b[0] - a[0], b[1] - a[1]);
    const count = ceil(length / step);
    for (let i = 0; i <= count; i++) {
      const t = i / count, s = 1 - t;
      const px = s*s*a[0] + 2*s*t*mid[0] + t*t*b[0];
      const py = s*s*a[1] + 2*s*t*mid[1] + t*t*b[1];
      const dx = s*(mid[0]-a[0]) + t*(b[0]-mid[0]);
      const dy = s*(mid[1]-a[1]) + t*(b[1]-mid[1]);
      const taper = length > 75 && a[0] < 0 ? .34 + .66 * Math.min(1, t * 6) : 1;
      const r = width * (leaf ? sin(t * PI) ** .78 : (1 - .72 * t) * taper);
      const n = hypot(dx, dy) || 1;
      for (let k = -Math.floor(r / step); k <= r / step; k++) {
        const offset = k * step;
        const sheen = .12 * sin(i * 2.42 + k * 3.18) + .07 * sin(time + i * .43);
        const value = (k === 0 ? .78 : k > 0 ? .4 : .61) + sheen;
        ctx.strokeStyle = ctx.fillStyle = colors[value > .81 ? 2 : value > .51 ? 1 : 0];
        drawMark(ctx, px - dy * offset / n, py + dx * offset / n, step, value, alpha * (leaf ? .91 : .75), spark);
      }
    }
  }
  const wind = sin(time * 2.1) * 1.6;
  if (scene === "landing") {
    stroke([-91, -6], [-55, 2], [0, 0], 4.12, stem);
    stroke([0, 0], [37, -1], [92, 7 + wind], 2.74, stem);
    stroke([-68, -2], [-80, -10], [-81, -24 + wind], 3.2, leaves, true);
    stroke([-70, -3], [-64, 8], [-49, 9 + wind], 3.6, leaves, true);
    stroke([52, 2], [58, -10], [66, -16 + wind], 1.8, stem);
    stroke([60, -7], [67, -14], [87, -12 + wind], 4.4, leaves, true);
    stroke([64, -12], [59, -22], [65, -31 + wind], 4.3, leaves, true);
    ctx.restore();
    return;
  }
  stroke([-94, 9], [-48, -4], [0, 0], 3.85, stem);
  stroke([0, 0], [44, 2], [78, -13 + wind], 2.52, stem);
  stroke([43, -3], [58, -4], [71, 6 + wind], 1.45, stem);
  stroke([59, -7], [61, -20], [78, -25 + wind], 4.8, leaves, true);
  stroke([65, -8], [78, -5], [91, -15 + wind], 4.1, leaves, true);
  stroke([60, 1], [68, 10], [82, 8 + wind], 4, leaves, true);
  if (scene === "nectar") {
    ctx.save();
    ctx.translate(22, 0);
    const open = tap ? sin(8 * tap) * Math.exp(-1.65 * tap) * 7 : 0;
    stroke([-86, 6], [-72, -2], [-57, -7], 1.94, leaves);
    stroke([-82, 5], [-89, -2], [-90, -18 + wind], 4.5, leaves, true);
    stroke([-79, 5], [-70, 15], [-56, 9 + wind], 4, leaves, true);
    stroke([-66, -3], [-62, -19], [-63 - open, -25 + wind], 4.3, petals, true);
    stroke([-65, -3], [-60, -11], [-51, -22], 6.2, petals, true);
    stroke([-65, -2], [-51, -4], [-44 + open, -12 + open], 4.6, petals, true);
    stroke([-61, -9], [-53, -13], [-49, -18], 1, petals);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = paper ? "#bb5806" : "#ffe5a0";
      ctx.globalAlpha = alpha * (.76 + .24 * cos(4 * time + i));
      spark(-57 + 2 * i, -16 - sin(PI * i / 4) * (3.5 + open));
    }
    ctx.restore();
  } else {
    stroke([-66, 3], [-62, -13], [-46, -21 + wind], 5, leaves, true);
    stroke([-66, 2], [-79, -2], [-88, -13 + wind], 3.8, leaves, true);
  }
  ctx.restore();
}
