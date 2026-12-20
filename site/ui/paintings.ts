type Point = { x: number; y: number };
const { PI, sin, cos, random } = Math;

function layer(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d")!;
}

function paperGrain() {
  const grain = layer(400, 216);
  const pixels = grain.createImageData(400, 216);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data.fill(random() > .5 ? 255 : 0, i, i + 3);
    pixels.data[i + 3] = random() * 26;
  }
  grain.putImageData(pixels, 0, 0);
  return grain.canvas;
}

// 色带沿连续形变的等值线流动。交互区域把同一光场折射到细小的方格中。
export function flow() {
  const field = layer(144, 78);
  const image = field.createImageData(144, 78);
  const grain = paperGrain();
  const colors = [
    [20, 14, 46], [77, 50, 166], [146, 127, 231], [248, 205, 238],
    [255, 248, 211], [255, 179, 81], [254, 96, 64], [173, 40, 55],
    [104, 38, 97], [58, 37, 86], [20, 14, 46],
  ];
  const spectrum = Array.from({ length: 1000 }, (_, i) => {
    const k = Math.floor(i / 100);
    const a = .5 - .5 * cos(PI * (i % 100) / 100);
    return colors[k].map((c, j) => c + a * (colors[k + 1][j] - c));
  });
  let pointer: Point | null = null;
  const trail: Point[] = [];
  return {
    hover(point: Point | null) { pointer = point; },
    draw(pen: CanvasRenderingContext2D, time: number) {
      const t = time * .45;
      for (let y = 0; y < 78; y++) {
        for (let x = 0; x < 144; x++) {
          const u = x / 144, v = y / 78;
          const a = u + .18 * sin(4 * v + t) - .09 * cos(5 * u - 2 * v + t);
          const b = v + .38 * sin(4 * u - t) + .12 * sin(8 * a + t);
          const phase = .25 + .42 * v + .17 * sin(5 * a - 2 * t) + .11 * cos(9 * u + 3 * b - t) + .12 * sin(5 * b - t);
          const color = spectrum[Math.floor(1000 * (phase - Math.floor(phase)))];
          const i = (y * 144 + x) * 4;
          image.data[i] = color[0];
          image.data[i + 1] = color[1];
          image.data[i + 2] = color[2];
          image.data[i + 3] = 255;
        }
      }
      field.putImageData(image, 0, 0);
      pen.drawImage(field.canvas, 0, 0, 200, 108);
      if (!time) trail.length = 0;
      for (const p of trail) {
        p.x += 1.5 * cos(p.y / 19 + t);
        p.y += 1.7 * sin(p.x / 30 - t);
      }
      if (pointer) trail.unshift({ ...pointer });
      if (trail.length > 7 || !pointer) trail.pop();
      for (let k = trail.length - 1; k >= 0; k--) {
        const { x, y } = trail[k];
        const radius = 24 - k * 2.9;
        for (let i = Math.floor((x - radius) / 4); i * 4 < x + radius; i++) {
          for (let j = Math.floor((y - radius) / 4); j * 4 < y + radius; j++) {
            const dx = i * 4 + 2 - x, dy = j * 4 + 2 - y;
            const strength = 1 - Math.hypot(dx, dy) / radius;
            const jitter = sin(i * 9 + j * 13 + t * 5);
            if (strength < .08 + .16 * jitter) continue;
            const sx = Math.max(0, Math.min(143, Math.round((i * 4 + jitter * 7 - dx * .7 + 13 * cos(dy * .12 + t * 5)) * .72)));
            const sy = Math.max(0, Math.min(77, Math.round((j * 4 + cos(i + j) * 6 - dy + 11 * sin(dx * .15 - t * 5)) * .72)));
            const size = Math.min(4, 1 + strength * 6);
            pen.drawImage(field.canvas, sx, sy, 1, 1, i * 4 + 2 - size / 2, j * 4 + 2 - size / 2, size, size);
          }
        }
      }
      pen.drawImage(grain, 0, 0, 200, 108);
    },
  };
}
