const { PI, sin, cos, min, max } = Math;
const tau = 2 * PI;
export function ease(x: number) {
  const v = max(0, min(1, x));
  return v * v * (3 - 2 * v);
}

export class Pet {
  points: number[] = [];
  x = 0;
  y = 0;
  tapped = -Infinity;

  distance(x: number, y: number) {
    const u = x - this.x, v = y - this.y;
    let nearest = Infinity;
    for (let i = 0; i < this.points.length; i += 2) {
      nearest = min(nearest, (this.points[i] - u) ** 2 + (this.points[i + 1] - v) ** 2);
    }
    return nearest;
  }
}

function stroke(ctx: CanvasRenderingContext2D, x: number, y: number, step: number, level: number) {
  if (!level) {
    const r = step * .09;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    return;
  }
  ctx.beginPath();
  if (level === 4) {
    const r = step * .15;
    ctx.arc(x, y - r, r * .91, 0, tau);
    ctx.moveTo(x + r, y + r);
    ctx.arc(x, y + r, r, 0, tau);
  } else {
    const arms = level === 2 ? 3 : 2;
    const a = level === 3 ? PI / 4 : arms === 3 ? PI / 2 : 0;
    const radius = step * (level === 3 ? .39 : .26);
    for (let j = 0; j < arms; j++) {
      const dx = radius * cos(a + j * PI / arms), dy = radius * sin(a + j * PI / arms);
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
    }
  }
  ctx.stroke();
}

const thresholds = [.15, .29, .415, .594, .76];

export function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, step: number, value: number, alpha: number, highlight: (x: number, y: number, weight: number) => void) {
  let level = 0;
  while (level < thresholds.length && value >= thresholds[level] + .042) level++;
  const blend = level === thresholds.length ? 0 : ease((value - thresholds[level] + .042) / .084);
  ctx.globalAlpha = alpha * (1 - blend);
  if (level < thresholds.length) {
    stroke(ctx, x, y, step, level);
    if (!blend) return;
    ctx.globalAlpha = alpha * blend;
    level++;
  }
  if (level === thresholds.length) highlight(x, y, ease((value - .74) / .24));
  else stroke(ctx, x, y, step, level);
}
