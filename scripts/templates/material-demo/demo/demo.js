import {
  h, Fragment, createRoot, useState, useEffect, useRef,
  SegmentedControl, Button, RotateCcw,
} from '../../../../site/runtime/material-shell.js';

const demos = [
  { value: 'pulse', label: '呼吸' },
  { value: 'slide', label: '移动' },
];
const frames = {
  pulse: [{ opacity: 0.4 }, { opacity: 1 }, { opacity: 0.4 }],
  slide: [{ transform: 'translateX(-80px)' }, { transform: 'translateX(80px)' }, { transform: 'translateX(-80px)' }],
};
const valid = id => (Object.hasOwn(frames, id) ? id : null);
const readInitial = () => valid(new URLSearchParams(location.search).get('demo')) ?? 'pulse';

function App() {
  const [active, setActive] = useState(readInitial);
  const sampleRef = useRef(null);
  const activeRef = useRef(active);
  const animRef = useRef(null);
  const tlRef = useRef(null);
  const connRef = useRef(null);

  function mountAnimation(id) {
    animRef.current?.cancel();
    if (!sampleRef.current) return;
    animRef.current = sampleRef.current.animate(frames[id], {
      duration: 2000,
      iterations: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Infinity,
    });
    animRef.current.pause();
  }

  function selectDemo(id, { notify = true } = {}) {
    const next = valid(id);
    if (!next) return false;
    activeRef.current = next;
    setActive(next);
    mountAnimation(next);
    tlRef.current?.redraw();
    if (notify) {
      if (connRef.current) connRef.current.report(next);
      else history.replaceState(history.state, '', `?demo=${encodeURIComponent(next)}`);
    }
    return true;
  }

  useEffect(() => {
    const tl = MotionKit.timeline({
      duration: 2,
      loop: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      render(t) {
        if (animRef.current) animRef.current.currentTime = t * 1000;
      },
    });
    tlRef.current = tl;
    mountAnimation(activeRef.current);
    tl.redraw();

    connRef.current = window.AtlasEmbedDemo?.connect({
      read: () => ({ id: activeRef.current, href: `index.html?demo=${encodeURIComponent(activeRef.current)}` }),
      select(target) {
        return selectDemo(target.query?.demo ?? target.id, { notify: false });
      },
    }) ?? null;

    MotionKit.expose(tl, { title: document.title });
    MotionKit.controls(tl, { orient: false });
    MotionKit.start(tl, { reduced: 2 });

    return () => {
      animRef.current?.cancel();
      connRef.current?.dispose?.();
    };
  }, []);

  return h(Fragment, null,
    h('header', { className: 'material-toolbar' },
      h(SegmentedControl, {
        label: '样例切换',
        options: demos,
        value: active,
        onValueChange: id => selectDemo(id),
      }),
      h(Button, {
        size: 'sm',
        variant: 'ghost',
        disabled: active === 'pulse',
        onClick: () => selectDemo('pulse'),
      }, h(RotateCcw, { 'aria-hidden': true }), '重置')),
    h('section', { className: 'stage', 'data-demo': active },
      h('div', { ref: sampleRef, className: 'sample' }, 'MOTION')));
}

createRoot(document.querySelector('#app')).render(h(App));
