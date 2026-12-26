const MK = MotionKit, CONFIG = window.CONFIG;
const stage = MK.stage({ orients: ['landscape'], background: '#e8e5e1' });
const frame = document.createElement('iframe');
frame.title = '滚动数字与文字';
frame.width = 1920;
frame.height = 1080;
stage.root.append(frame);

const fps = 60;
let buffer, current = -1, manual = false, rebuilding = false;

async function reset() {
  rebuilding = true;
  const ready = MK.waitForFrame(frame, 'film');
  frame.src = 'mechanism/frame.html';
  const win = await ready;
  for (let i = 0; i < 4; i++) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    win.__clock.step();
    await Promise.resolve();
  }
  for (const [t, key] of CONFIG.events) {
    win.setTimeout(() => win.__navigate(key), (Math.round(t * fps) + 1) * 1000 / fps);
  }
  current = -1;
  manual = false;
  rebuilding = false;
}

const initial = reset();
const audioReady = MK.load.audio('../../cases/archive-os/audio/film-audio.ogg').then(value => { buffer = value; });
MK.preload([{ label: '滚轮与字体', run: () => initial }, { label: '档案声音', run: () => audioReady }]);

async function render(t, reason) {
  if (manual && !tl.playing && reason !== 'seek') return false;
  const target = Math.round(t * fps);
  if (manual || target < current) await reset();
  while (current < target) {
    frame.contentWindow.__clock.step();
    current++;
    await Promise.resolve();
    await Promise.resolve();
  }
}

const tl = MK.timeline({
  duration: CONFIG.duration, fps, serializeRender: true, render,
  markers: CONFIG.events.map(([t, key]) => ({ t, label: key.includes('Right') || key.includes('Left') ? '切换列' : '切换档案' })),
});

window.__rollingInput = key => {
  if (rebuilding || document.documentElement.dataset.motionReady !== '1') return;
  tl.pause();
  frame.contentWindow.__clock.setMode('realtime');
  frame.contentWindow.__navigate(key);
  manual = true;
};

MK.audio.attach(tl, [{
  t: 0, dur: CONFIG.duration, resume: true, bus: 'music',
  voice(ctx, out, when, p) {
    const offset = p.offset || 0;
    const duration = CONFIG.duration - offset;
    MK.audio.dsp.sample(ctx, out, when, buffer, { offset: CONFIG.caseStart + offset, duration, gain: CONFIG.soundGain });
    return when + duration;
  },
}]);
MK.expose(tl);
MK.controls(tl);
MK.start(tl, { reduced: 0 });
