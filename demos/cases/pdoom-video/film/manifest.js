export async function prepare() {
  await MotionKit.load.prepare({
    styles: ['fonts/fonts.css'],
    data: [
      'film/index.html',
      'film/src/cast.js',
      'film/src/ch/c01_lab.js',
      'film/src/ch/c02_chorus1.js',
      'film/src/ch/c03_takeoff.js',
      'film/src/ch/c04_chorus2.js',
      'film/src/ch/c05_obsolete.js',
      'film/src/ch/c06_chorus3.js',
      'film/src/ch/c07_scale.js',
      'film/src/ch/c08_chorus4.js',
      'film/src/ch/c09_finale.js',
      'film/src/clawd.js',
      'film/src/core.js',
      'film/src/lyrics.js',
      'film/src/props.js',
      'film/src/timeline.js',
      'vendor/p5@2.3.3/p5.min.js',
      'vendor/p5.brush@2.2.3/p5.brush.js',
    ],
    audio: ['audio/pdoom.mp3'],
  });
}
