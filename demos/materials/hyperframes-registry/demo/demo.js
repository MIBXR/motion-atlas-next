import {
  h, createRoot, useState, useEffect, useLayoutEffect, useRef, useMemo,
  Button, LinkButton, CopyButton, SearchField, SegmentedControl, Select, ScrollArea, TreeView,
  Drawer, DrawerContent, DrawerTrigger, EmptyState, Slider, Tooltip, Play, Pause, RotateCcw,
  Volume2, VolumeX, Maximize, Minimize, ListFilter, ArrowUpRight, Check,
} from '../../../../site/runtime/material-shell.js';
import '../vendor/@hyperframes/player@0.8.231/dist/hyperframes-player.global.js';

const base = new URL('../', import.meta.url);
const file = name => new URL(name, base).href;
const scrollbars = file('../../../site/runtime/demo-scrollbars.css');
const load = (name, cache) => fetch(file('demo/' + name), { cache }).then(response => {
  if (!response.ok) throw new Error(`${response.status} ${name}`);
  return response.json();
});

const scopes = [
  { value: 'featured', label: '精选' },
  { value: 'templates', label: '模板' },
  { value: 'all', label: '全部' },
];
const scopeOf = item => item.kind === 'template' ? 'templates' : item.local ? 'featured' : 'all';
const initial = new URLSearchParams(location.search).get('demo');
const timeLabel = time => time.toFixed(1) + ' s';
const rates = ['0.5', '1', '1.5', '2'];
const sizes = { size: 'sm', variant: 'secondary' };
const external = { target: '_blank', rel: 'noopener noreferrer', ...sizes };

function Tool({ label, icon, onClick, disabled = false, active = false }) {
  return h(Tooltip, { content: label }, h(Button, {
    size: 'sm', variant: active ? 'primary' : 'secondary', 'aria-label': label, onClick, disabled,
  }, h(icon)));
}

function Directory({ catalog, labels, item, choose }) {
  const [scope, setScope] = useState(scopeOf(item));
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState([item.category]);
  const filter = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const byCategory = new Map();
    for (const entry of catalog) {
      if (scope !== 'all' && scopeOf(entry) !== scope) continue;
      const { name, category } = entry;
      const label = labels.items[name] || name;
      const heading = labels.categories[category] || category;
      if (filter && !(label + ' ' + heading + ' ' + name).toLowerCase().includes(filter)) continue;
      if (!byCategory.has(category)) byCategory.set(category, { id: category, label: heading, children: [] });
      byCategory.get(category).children.push({
        id: name, label: entry.local ? label : label + '（官网）',
        icon: name === item.name ? h(Check, { className: 'hf-current' }) : h(entry.local ? Play : ArrowUpRight),
      });
    }
    return [...byCategory.values()];
  }, [catalog, labels, item, scope, filter]);

  const list = useRef(null);
  useEffect(() => {
    if (filter) return;
    const id = requestAnimationFrame(() => {
      const node = list.current?.querySelector('.hf-current');
      node?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(id);
  }, [item, filter, scope]);

  const expanded = filter ? groups.map(g => g.id) : open;
  const options = useMemo(() => scopes.map(option => ({
    ...option, accessory: h('span', null, option.value === 'all' ? catalog.length : catalog.filter(entry => scopeOf(entry) === option.value).length),
  })), [catalog]);
  return h('nav', { className: 'hf-directory', 'aria-label': '作品目录' },
    h('div', { className: 'hf-brand' },
      h('img', { className: 'hf-day', src: file('demo/brand-light.svg'), alt: 'HeyGen HyperFrames' }),
      h('img', { className: 'hf-night', src: file('demo/brand-dark.svg'), alt: 'HeyGen HyperFrames' }),
      h(LinkButton, { ...external, variant: 'ghost', href: 'https://hyperframes.heygen.com/catalog' }, '官网', h(ArrowUpRight))),
    h(SegmentedControl, {
      label: '浏览范围', className: 'hf-scopes', options, value: scope, onValueChange: value => {
        setScope(value);
        const first = catalog.find(entry => value === 'all' || scopeOf(entry) === value);
        setOpen([value === 'all' || value === scopeOf(item) ? item.category : first.category]);
      },
    }),
    h('div', { className: 'hf-search' }, h(SearchField, {
      label: '搜索目录', placeholder: '搜索名称或分类', value: query, onValueChange: setQuery,
    })),
    h(ScrollArea, { label: '分类与作品', fade: 12, className: 'hf-tree', viewportRef: list },
      groups.length ? h(TreeView, {
        nodes: groups, expandedIds: expanded, onExpandedChange: setOpen,
        onSelect: node => { if (!node.children) choose(node.id); }, 'aria-label': '按分类浏览作品',
      }) : h(EmptyState, { title: '没有匹配的作品', description: '试试其他名称或分类。' })));
}

function Transport({ player, spec, stage, muted, setMuted }) {
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(true);
  const [rate, setRate] = useState('1');
  const [full, setFull] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const update = () => {
      setPaused(player.paused);
      setPosition(Math.min(spec.duration, player.currentTime || 0));
    };
    if (player) {
      for (const type of ['timeupdate', 'pause', 'play', 'ended']) player.addEventListener(type, update, options);
      update();
    }
    const fullscreen = () => setFull(document.fullscreenElement === stage.current);
    fullscreen();
    document.addEventListener('fullscreenchange', fullscreen, options);
    return () => controller.abort();
  }, [player, spec]);
  const ended = position >= spec.duration - .01;
  const disabled = !player;
  function changeRate(value) {
    player.playbackRate = Number(value);
    setRate(value);
  }
  return h('div', { className: 'hf-transport' },
    h(Tool, {
      label: ended ? '重播' : paused ? '播放' : '暂停', icon: ended ? RotateCcw : paused ? Play : Pause,
      active: true, disabled, onClick: () => {
        if (ended) player.currentTime = 0;
        if (paused || ended) player.play();
        else player.pause();
      },
    }),
    h('div', { className: 'hf-slider' }, h(Slider, {
      label: '播放进度', min: 0, max: spec.duration, step: .01, value: position,
      format: timeLabel, showValue: false, disabled,
      onValueChange: value => { player.currentTime = value; setPosition(value); },
    })),
    h('output', { 'aria-live': 'off' }, position.toFixed(1), ' / ', spec.duration, ' s'),
    full ? h(Button, { ...sizes, 'aria-label': '播放速度 ' + rate + '×', onClick: () => {
      changeRate(rates[(rates.indexOf(rate) + 1) % rates.length]);
    } }, rate + '×') : h('div', { className: 'hf-rate' }, h(Select, {
      label: '播放速度', value: rate, disabled, options: rates.map(value => ({ value, label: value + '×' })),
      onValueChange: changeRate,
    })),
    h(Tool, { label: muted ? '开启声音' : '静音', icon: muted ? VolumeX : Volume2, disabled,
      onClick: () => { player.muted = !muted; setMuted(!muted); } }),
    document.fullscreenEnabled && h(Tool, { label: full ? '退出全屏' : '全屏', icon: full ? Minimize : Maximize, disabled,
      onClick: () => full ? document.exitFullscreen() : stage.current.requestFullscreen() }));
}

function Registry({ catalog, labels, playable, setPhase }) {
  const [item, setItem] = useState(() => catalog.find(e => e.name === initial) || catalog.find(e => e.name === 'product-turntable'));
  const [attempt, setAttempt] = useState(0);
  const [muted, setMuted] = useState(true);
  const [active, setActive] = useState(null);
  const [failed, setFailed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [directoryKey, setDirectoryKey] = useState(0);
  const [wide, setWide] = useState(() => matchMedia('(min-width: 1050px)').matches);
  const selected = useRef(item);
  const stage = useRef(null);
  const playerHost = useRef(null);
  const connection = useRef(null);
  const { name, kind } = item;
  const spec = playable[name];
  const title = labels.items[name] || name;
  const type = kind === 'template' ? '项目模板' : kind === 'block' ? '独立场景' : '场景组件';
  const category = labels.categories[item.category] || item.category;
  const command = kind === 'template' ? 'npx hyperframes init <项目> --example ' + name : 'npx hyperframes add ' + name;

  function stateOf(entry) {
    return { id: entry.name, href: 'index.html?demo=' + encodeURIComponent(entry.name), title: labels.items[entry.name] || entry.name };
  }
  function choose(id, report = true) {
    const next = catalog.find(entry => entry.name === id);
    if (!next) return false;
    setDrawer(false);
    if (next === selected.current) return true;
    selected.current = next;
    setActive(null);
    setAttempt(0);
    setFailed(false);
    setItem(next);
    if (report) connection.current?.report(stateOf(next));
    else setDirectoryKey(n => n + 1);
    return true;
  }
  useEffect(() => {
    const mq = matchMedia('(min-width: 1050px)');
    const resize = () => { setWide(mq.matches); setDrawer(false); };
    mq.addEventListener('change', resize);
    connection.current = window.AtlasEmbedDemo.connect({
      read: () => stateOf(selected.current),
      select: target => choose(target.query?.demo ?? target.id, false),
    });
    return () => {
      mq.removeEventListener('change', resize);
      connection.current.dispose();
    };
  }, []);
  useLayoutEffect(() => {
    if (!spec) { setPhase('ready'); return; }
    const controller = new AbortController();
    const { signal } = controller;
    const host = playerHost.current;
    let player;
    function fail() {
      if (signal.aborted) return;
      player?.pause();
      setFailed(true);
      setPhase('ready');
    }
    async function start() {
      setPhase('download');
      const src = file(spec.src);
      const response = await fetch(src, { signal, cache: attempt ? 'reload' : 'default' });
      if (!response.ok) throw new Error('无法加载 ' + name);
      const html = await response.text();
      if (signal.aborted) return;
      setPhase('frame');
      player = document.createElement('hyperframes-player');
      player.muted = muted;
      player.setAttribute('width', spec.width);
      player.setAttribute('height', spec.height);
      player.setAttribute('runtime-src', file('vendor/@hyperframes/core@0.8.231/dist/hyperframe.runtime.iife.js'));
      player.setAttribute('srcdoc', html.replace(/<head\b[^>]*>/i, tag => tag + '<base href="' + src + '"><link rel="stylesheet" href="' + scrollbars + '">'));
      player.addEventListener('error', fail, { once: true, signal });
      player.addEventListener('ready', () => {
        setActive(player);
        if (!matchMedia('(prefers-reduced-motion:reduce)').matches) player.play();
        requestAnimationFrame(() => requestAnimationFrame(() => { if (!signal.aborted) setPhase('ready'); }));
      }, { once: true, signal });
      host.replaceChildren(player);
    }
    start().catch(fail);
    return () => {
      controller.abort();
      player?.pause();
      player?.remove();
    };
  }, [item, attempt]);

  const directory = h(Directory, { key: directoryKey, catalog, labels, item, choose });
  const source = h(LinkButton, { ...external, href: item.url }, kind === 'template' ? '模板源码' : '官网示例', h(ArrowUpRight));
  return h('div', { className: 'hf-layout' },
    wide && h('aside', { className: 'hf-aside' }, directory),
    h('div', { className: 'hf-main', style: { '--hf-ratio': spec ? spec.width / spec.height : 1 } },
      h('div', { className: 'hf-heading' },
        !wide && h(Drawer, { open: drawer, onOpenChange: setDrawer },
          h(DrawerTrigger, { asChild: true }, h(Button, sizes, h(ListFilter), '作品目录')),
          h(DrawerContent, { title: '作品目录', side: 'left', className: 'hf-drawer' }, directory)),
        h('h1', { 'aria-live': 'polite' }, title),
        h('span', { className: 'hf-meta' }, category, ' · ', type,
          spec && ' · ' + spec.width + ' × ' + spec.height)),
      failed ? h(EmptyState, { title: '画面加载中断', description: title,
        action: h(Button, { ...sizes, onClick: () => { setActive(null); setFailed(false); setAttempt(n => n + 1); } }, '重试') })
        : spec ? h('div', { className: 'hf-player', ref: stage },
          h('div', { className: 'hf-stage', ref: playerHost }),
          h(Transport, { key: name, player: active, spec, stage, muted, setMuted }))
          : h(EmptyState, { title: item.local ? '源码与官方演示' : '官网演示', description: category + ' · ' + type, action: source }),
      item.local && h('section', { className: 'hf-info' },
        h('code', null, command),
        h(CopyButton, { label: '复制命令', value: command }),
        spec && source)));
}

export async function mountRegistry(root) {
  const view = createRoot(root);
  let ready = false;
  function setPhase(phase) {
    if (ready) return;
    document.documentElement.dataset.motionLoading = phase === 'ready' ? 'done' : phase;
    ready = phase === 'ready';
    registryHost.load(ready ? { type: 'motion:ready' } : { type: 'motion:loading', phase });
  }

  async function mount(retry = false) {
    let data;
    try {
      data = await Promise.all(['catalog-index.json', 'local-items.json', 'labels.json']
        .map(name => load(name, retry ? 'reload' : 'default')));
    } catch {
      view.render(h(EmptyState, { title: '目录加载失败', description: 'HyperFrames Registry',
        action: h(Button, { ...sizes, onClick: () => mount(true) }, '重试') }));
      setPhase('ready');
      return;
    } finally {
      root.inert = false;
      root.classList.remove('hf-pending');
    }
    const [catalog, playable, labels] = data;
    view.render(h(Registry, { catalog, playable, labels, setPhase }));
  }
  setPhase('download');
  await mount();
}
