export async function prepare() {
  await MotionKit.load.prepare({
    styles: ["fonts/fonts.css","film/style.css"],
    modules: ["./film/setup.js"],
    images: Array.from({ length: 240 }, (_, i) => `assets/frames/${String(i).padStart(4, '0')}.webp`),
    data: ["film/cues.json"],
    audio: ["audio/film.m4a"],
  });
  await MotionKit.load.module('./film/setup.js');
}
