type Pen = CanvasRenderingContext2D;
const { PI, cos, sin, min, max, sqrt, hypot } = Math;

function ease(t: number) {
  const p = max(0, min(1, t));
  return p * p * (3 - 2 * p);
}

function ellipse(ctx: Pen, x: number, y: number, w: number, h: number, angle: number, ink: string) {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, angle, 0, 2 * PI);
  ctx.fill();
}

function line(ctx: Pen, path: string, ink: string, width: number) {
  ctx.strokeStyle = ink;
  ctx.lineWidth = width;
  ctx.stroke(new Path2D(path));
}

function fill(ctx: Pen, path: string, ink: string) {
  ctx.fillStyle = ink;
  ctx.fill(new Path2D(path));
}

// 前腿的肘向后，后腿的膝向前。脚掌触地时由肩、髋到落脚点的距离解出关节位置。
function leg(ctx: Pen, x: number, y: number, front: boolean, far: boolean, travel: number, moving: number, stretch: number, sit: number, lift: number) {
  const cycle = travel / 68 + (far ? .5 : 0) + (front ? .74 : 0);
  const phase = cycle - Math.floor(cycle);
  const swing = ease((phase - .6) / .4);
  const reach = (.3 - phase + swing) * 68;
  const stride = (reach * moving + (far ? -5 : 1) * (1 - moving)) * (1 - sit) * (1 - stretch);
  const px = (front ? 104 : 55) + stride + (front ? 21 : -5) * stretch + (front ? -8 : 14) * sit;
  const py = 89 - 11 * sin(swing * PI) * moving * (1 - max(sit, stretch)) - lift * 33;
  const dx = px - x, dy = py - y, length = max(1, hypot(dx, dy));
  const bend = (front ? -1 : 1) * min(18, sqrt(max(0, 24 * 24 - length * length / 4)));
  const kx = x + dx * .52 + dy * bend / length;
  const ky = y + dy * .52 - dx * bend / length;
  const fur = far ? "#636363" : "#c7c7c7";
  line(ctx, `M${x} ${y} Q${kx} ${ky - 7} ${kx} ${ky}`, fur, front ? 12 : 16);
  line(ctx, `M${kx} ${ky} Q${px - (front ? 1 : 8)} ${py - 10} ${px} ${py}`, fur, 7);
  ellipse(ctx, px + 2, py, 5.8, 3, lift * -.55, far ? "#aaa" : "#fff");
}

export function catPose(ctx: Pen, travel: number, step: number, time: number, stretch: number, sit: number, groom: number) {
  const swing = sin(travel * PI / 17) * step;
  const breath = sin(time * 3.7);
  const haunch = 52 + sit * 19 - stretch * 9 + swing * 1.4;
  const shoulder = 52 - sit * 9 + stretch * 23 - swing * 1.4 + breath;
  const rump = 55 + sit * 4 - stretch * 8;
  const chest = 101 - sit * 15 - stretch * 6;
  const licking = groom * (.5 + .5 * cos(time * 8.4));
  const raised = groom * (1 - .25 * licking);
  ctx.clearRect(0, 0, 160, 96);
  ctx.lineCap = ctx.lineJoin = "round";

  // 尾根与臀部相连，尾尖的动作稍晚于尾根。
  const wave = sin(time * 2.15);
  const curl = sin(time * 2.15 - 1.1);
  const tx = 13 + 6 * curl + 22 * sit;
  const ty = 17 + 6 * wave + 13 * step + 58 * sit + stretch * 15;
  const tail = `M${rump} ${haunch - 5} C${14 + wave * 3} ${haunch - 2} ${36 - 9 * wave - 32 * sit} ${ty - 24 + sit * 44} ${tx} ${ty}`;
  line(ctx, tail, "#ababab", 8);
  ellipse(ctx, tx, ty, 4.5, 4.5, 0, "#efefef");
  leg(ctx, rump, haunch, false, true, travel, step, stretch, sit, 0);
  leg(ctx, chest, shoulder, true, true, travel, step, stretch, sit, 0);

  const back = (haunch + shoulder) / 2 - 21 - 12 * sit;
  fill(ctx, `M${rump - 14} ${haunch} Q${rump - 12} ${haunch - 20} ${rump + 6} ${haunch - 18}
    C${rump + 22} ${back} ${chest - 13} ${shoulder - 12} ${chest + 8} ${shoulder - 16}
    Q${chest + 21} ${shoulder + 13} ${chest - 5} ${shoulder + 15}
    C${chest - 26} ${shoulder + 18} ${rump + 17} ${haunch + 8} ${rump} ${haunch + 14}
    Q${rump - 14} ${haunch + 12} ${rump - 14} ${haunch}`, "#dedede");
  ellipse(ctx, rump, haunch + 1, 15 + 3 * sit, 18, -.38, "#cecece");
  leg(ctx, rump, haunch, false, false, travel, step, stretch, sit, 0);
  const hx = chest + 14 - 11 * sit + 3 * stretch;
  const hy = shoulder - 16 - 4 * sit + 8 * stretch + 2 * swing + 14 * groom + 6 * licking;
  line(ctx, `M${chest} ${shoulder} L${hx} ${hy + 2}`, "#ededed", 24);
  for (let i = 0; i < 3; i++) {
    const u = .23 + i * .153;
    const x = rump + (chest - rump) * u;
    const y = haunch + (shoulder - haunch) * u - 15 - 5 * sit;
    fill(ctx, `M${x - 4} ${y} l5 0 l-1 13Z`, "#797979");
  }
  leg(ctx, chest, shoulder, true, false, travel, step, stretch, sit, raised);

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(.1 + stretch * .38 + groom * .38 + .15 * licking + swing * .035);
  fill(ctx, "M-12 1 L-16 -21 L-4 -12 Q2 -14 7 -11 L15 -20 L13 -3 L17 3 Q12 16 -2 13 Q-13 12 -12 1", "#f3f3f3");
  fill(ctx, "M-13 -16 L-11 -5 L-6 -10 M12 -14 L8 -9 L12 -6", "#ff5000");
  const look = 5 * (1 - sit) + 1.8 * sin(time * 1.4);
  const blink = max(.35, 3 - 2.7 * max(licking, cos(time * 2.25) ** 60));
  for (const side of [-1, 1]) {
    ellipse(ctx, look + side * 6, -1, 2.65, blink, .14 * side, "#181818");
    for (const rise of [0, 4]) line(ctx, `M${side * 9} 5 l${side * 14} ${rise}`, "#bfbfbf", 1.4);
  }
  ellipse(ctx, look + 1, 5, 2.2, 1.6, 0, "#ff5000");
  if (licking > .15) ellipse(ctx, 0, 12, 2.5, 6 * licking, .2, "#ff5000");
  ctx.restore();
}
