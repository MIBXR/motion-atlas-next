const frames = {
  pulse: [{ opacity: 0.4 }, { opacity: 1 }, { opacity: 0.4 }],
  slide: [{ transform: 'translateX(-80px)' }, { transform: 'translateX(80px)' }, { transform: 'translateX(-80px)' }],
};
const sample = document.querySelector('#sample');
const links = [...document.querySelectorAll('nav a[data-demo]')];
const valid = id => (Object.hasOwn(frames, id) ? id : null);
let active = valid(new URLSearchParams(location.search).get('demo')) ?? 'pulse';
let animation = null;
let demoConn = null;

function mountAnimation(id) {
  animation?.cancel();
  animation = sample.animate(frames[id], {
    duration: 2000,
    iterations: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Infinity,
  });
  animation.pause();
}

const tl = MotionKit.timeline({
  duration: 2,
  loop: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  render(t) {
    if (animation) animation.currentTime = t * 1000;
  },
});

function selectDemo(id, { notify = true } = {}) {
  const next = valid(id);
  if (!next) return false;
  active = next;
  mountAnimation(active);
  for (const link of links) {
    link.setAttribute('aria-current', link.dataset.demo === active ? 'page' : 'false');
  }
  tl.redraw();
  if (notify) {
    if (demoConn) demoConn.report(active);
    else history.replaceState(history.state, '', `?demo=${encodeURIComponent(active)}`);
  }
  return true;
}

for (const link of links) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectDemo(link.dataset.demo);
  });
}

selectDemo(active, { notify: false });
demoConn = window.AtlasEmbedDemo?.connect({
  read: () => ({ id: active, href: `index.html?demo=${encodeURIComponent(active)}` }),
  select(target) {
    return selectDemo(target.query?.demo ?? target.id, { notify: false });
  },
}) ?? null;

MotionKit.expose(tl, { title: document.title });
MotionKit.controls(tl, { orient: false });
MotionKit.start(tl, { reduced: 2 });
