type Track = number[][];
// 每行对应一次步态采样。四个数分别是膝或跗关节和蹄尖的横纵坐标。
const hind: Track = [
  [90,128,146,156], [99,133,159,160], [117,146,165,175], [118,151,149,184], [94,154,112,184],
  [74,151,75,184], [60,145,38,184], [58,143,24,173], [49,137,15,154], [35,143,10,148],
  [46,134,23,155], [67,126,30,145], [69,124,40,150], [67,119,68,152], [74,124,91,162],
];
const fore: Track = [
  [162,151,135,157], [169,153,131,141], [184,154,154,135], [199,147,173,141], [220,135,188,154],
  [231,130,213,163], [237,126,232,162], [239,131,250,166], [242,138,267,166], [242,149,274,171],
  [229,151,255,184], [206,154,218,184], [179,155,181,184], [165,156,144,184], [147,150,107,184],
];

function at(poses: Track, phase: number) {
  const index = Math.floor(phase);
  const mix = phase - index;
  const a = poses[index % poses.length], b = poses[(index + 1) % poses.length];
  return a.map((v, i) => v + (b[i] - v) * mix);
}

export function horsePose(ctx: CanvasRenderingContext2D, travel: number) {
  const phase = travel / 37;
  const [rump, neck, nose] = at([[87,96,81],[88,97,83],[91,101,87],[94,104,91],[97,105,96],
    [98,105,99],[98,104,103],[99,103,105],[97,100,104],[96,99,105],
    [95,100,101],[94,101,97],[92,101,91],[90,100,87],[88,98,84]], phase);
  ctx.clearRect(0, 0, 300, 200);
  ctx.lineCap = "round";
  function stroke(path: string, width: number, color: string) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(path));
  }
  function fill(path: string, color: string) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  function legs(far: boolean) {
    const ink = far ? "#939393" : "#e6e6e6";
    const [h, k, x, y] = at(hind, phase + (far ? 13 : 0));
    const [a, b, u, v] = at(fore, phase + (far ? 3 : 0));
    const stifle = 78 + h * .37;
    stroke(`M103 ${rump} Q${stifle + 18} ${rump + 25} ${stifle} ${rump + 25}`, 25, ink);
    stroke(`M${stifle} ${rump + 25} L${h} ${k}`, 10, ink);
    stroke(`M${h} ${k} L${x} ${y - 4} l4 3`, 6, ink);
    stroke(`M184 ${neck} Q${a - 11} ${b - 6} ${a} ${b}`, 11, ink);
    stroke(`M${a} ${b} L${u} ${v - 4} l4 3`, 6, ink);
  }
  legs(true);
  const wave = 6 * Math.sin(phase * Math.PI * 2 / 15);
  fill(`M96 ${rump - 14} C66 ${rump + wave} 58 ${rump - 17} 22 ${rump - 5}
    L31 ${rump - 1} L19 ${rump + 11} Q48 ${rump + wave} 96 ${rump - 7}`, "#aaa");
  fill(`M82 ${rump} Q84 ${rump - 25} 117 ${rump - 23} Q170 ${neck - 24} 192 ${neck - 31}
    Q220 ${nose - 51} 242 ${nose - 38} L237 ${nose - 49} L254 ${nose - 35}
    L275 ${nose - 6} Q276 ${nose + 5} 263 ${nose} L234 ${nose - 14}
    C209 ${nose - 9} 224 ${neck + 30} 185 ${neck + 29} Q161 ${neck + 29} 126 ${rump + 19}
    Q83 ${rump + 27} 82 ${rump}`, "#d8d8d8");
  for (let i = 0; i < 8; i++) {
    const y = nose - 36 + i * 2.7;
    stroke(`M${235 - i * 4} ${y} l-21 ${wave - 3 + 4 * Math.sin(i + phase * .4)}`, 4, "#ff8000");
  }
  stroke(`M249 ${nose - 24}l1 0`, 6, "#111");
  legs(false);
}
