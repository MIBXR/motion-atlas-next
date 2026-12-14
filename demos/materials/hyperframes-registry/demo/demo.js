import '../vendor/@hyperframes/player@0.8.231/dist/hyperframes-player.global.js';

const base = new URL('../', import.meta.url);
const file = name => new URL(name, base).href;
const scrollbars = file('../../../site/runtime/demo-scrollbars.css');
const load = (name, cache) => fetch(file('demo/' + name), { cache }).then(response => {
  if (!response.ok) throw new Error(`${response.status} ${name}`);
  return response.json();
});

function retryPanel(host, message, retry, note) {
  const status = document.createElement('p');
  status.setAttribute('role', 'alert');
  status.textContent = message;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'hf-command';
  button.textContent = '重试';
  button.onclick = retry;
  host.append(status);
  if (note) {
    const description = document.createElement('p');
    description.textContent = note;
    host.append(description);
  }
  host.append(button);
}

export async function mountRegistry(root, retry = false) {
  let ready = retry;
  function setPhase(phase) {
    if (ready) return;
    document.documentElement.dataset.motionLoading = phase === 'ready' ? 'done' : phase;
    ready = phase === 'ready';
    registryHost.load(ready ? { type: 'motion:ready' } : { type: 'motion:loading', phase });
  }
  setPhase('download');
  let catalog, playable, labels;
  try {
    [catalog, playable, labels] = await Promise.all(['catalog-index.json', 'local-items.json', 'labels.json']
      .map(name => load(name, retry ? 'reload' : 'default')));
  } catch {
    root.classList.remove('hf-pending');
    root.inert = false;
    root.replaceChildren();
    retryPanel(root, '样例目录未能加载', () => {
      prepareHyperFramesRegistry(root);
      void mountRegistry(root, true);
    });
    setPhase('ready');
    return;
  }
  root.innerHTML = `<div class="hf-layout">
    <aside class="hf-aside">
      <button type="button" class="hf-toggle" aria-expanded="false" aria-controls="hf-tree"></button>
      <div class="hf-brandline"><span class="hf-mark" role="img" aria-label="HeyGen HyperFrames"><img class="hf-day" src="${file('demo/brand-light.svg')}" alt=""><img class="hf-night" src="${file('demo/brand-dark.svg')}" alt=""></span><a href="https://hyperframes.heygen.com/catalog" target="_blank" rel="noopener">官网</a></div>
      <div class="hf-range" role="group" aria-label="浏览范围">
        <button type="button">精选 ${catalog.filter(item => item.local && item.kind !== 'template').length}</button>
        <button type="button">模板 ${catalog.filter(item => item.kind === 'template').length}</button>
        <button type="button">全部 ${catalog.length}</button>
      </div>
      <input hidden class="hf-search" type="search" aria-label="搜索目录" placeholder="搜索名称或分类">
      <nav class="hf-tree" id="hf-tree" aria-label="作品目录"></nav>
    </aside>
    <div class="hf-main"><div class="hf-stage"></div><section class="hf-info" aria-live="polite"></section></div></div>`;
  const aside = root.querySelector('.hf-aside');
  const toggle = root.querySelector('.hf-toggle');
  const range = root.querySelector('.hf-range');
  const tabs = [...range.querySelectorAll('button')];
  const tree = root.querySelector('.hf-tree');
  const filter = root.querySelector('.hf-search');
  const stage = root.querySelector('.hf-stage');
  const info = root.querySelector('.hf-info');
  const standalone = location.pathname.startsWith(base.pathname);
  const initial = standalone && catalog.find(item => item.name === new URL(location.href).searchParams.get('demo'));
  const scopeOf = item => (item.kind === 'template' ? 1 : item.local ? 0 : 2);
  let scope = initial ? scopeOf(initial) : 0;
  let selection = initial?.name || 'product-turntable';
  let sampleRequest = 0, sampleAbort, muted = true;
  let demoConn = null;

  function stateOf(name) {
    return {
      id: name,
      href: `index.html?demo=${encodeURIComponent(name)}`,
      title: labels.items[name] || name,
    };
  }
  function updateToggle() {
    const open = aside.classList.contains('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '收起作品目录' : '作品目录 · ' + (labels.items[selection] || selection || '全部条目');
  }
  function renderDirectory() {
    range.style.setProperty('--scope', String(scope));
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === scope)));
    filter.hidden = scope === 1;
    const query = scope === 1 ? '' : filter.value.trim().toLowerCase();
    const groups = new Map();
    tree.replaceChildren();
    for (const item of catalog) {
      if (scope === 0 && (!item.local || item.kind === 'template')) continue;
      if (scope === 1 && item.kind !== 'template') continue;
      const category = labels.categories[item.category] || item.category;
      const title = labels.items[item.name] || item.name;
      if (query && !(title + ' ' + category + ' ' + item.name).toLowerCase().includes(query)) continue;
      if (!groups.has(category)) {
        const group = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = category;
        group.append(summary);
        group.open = !!query;
        tree.append(group);
        groups.set(category, group);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.name = item.name;
      button.textContent = title + (item.local ? '' : '（官网）');
      button.setAttribute('aria-current', String(item.name === selection));
      groups.get(category).append(button);
    }
    const current = [...tree.querySelectorAll('button')].find(button => button.dataset.name === selection) || tree.querySelector('button');
    if (current) current.parentElement.open = true;
    else {
      const empty = document.createElement('p');
      empty.className = 'hf-empty';
      empty.textContent = '没有匹配的条目';
      tree.append(empty);
    }
  }
  function ensureVisibleInDirectory(item) {
    const inCurrentScope = scope === 2 || (scope === 1 ? item.kind === 'template' : (item.local && item.kind !== 'template'));
    let button = [...tree.querySelectorAll('button')].find(node => node.dataset.name === item.name);
    if (!inCurrentScope || !button) {
      if (!inCurrentScope) scope = scopeOf(item);
      if (filter.value) filter.value = '';
      renderDirectory();
      button = [...tree.querySelectorAll('button')].find(node => node.dataset.name === item.name);
    }
    if (button) {
      button.parentElement.open = true;
      button.scrollIntoView({ block: 'nearest' });
    }
  }
  async function show(name, retry = false, { signal, reveal = false } = {}) {
    const item = catalog.find(entry => entry.name === name);
    if (!item) return false;
    const request = ++sampleRequest;
    sampleAbort?.abort();
    const controller = new AbortController();
    sampleAbort = controller;
    if (signal) {
      if (signal.aborted) { controller.abort(signal.reason); return false; }
      signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
    }
    let failed = false;
    const current = () => request === sampleRequest && root.isConnected && !failed && !controller.signal.aborted;
    const fail = () => {
      if (!current()) return;
      failed = true;
      stage.querySelector('hyperframes-player')?.pause();
      retryPanel(info, ready ? '画面加载中断' : '页面未能加载', () => { void show(name, true); }, ready ? '请点击重试重新载入。' : undefined);
      setPhase('ready');
    };
    setPhase('download');
    selection = name;
    if (reveal) ensureVisibleInDirectory(item);
    for (const button of tree.querySelectorAll('button')) button.setAttribute('aria-current', String(button.dataset.name === name));
    updateToggle();
    const previous = stage.querySelector('hyperframes-player');
    if (previous) {
      muted = previous.muted;
      previous.pause();
    }
    stage.replaceChildren();
    const spec = playable[name];
    stage.hidden = !spec;
    if (spec) root.style.setProperty('--hf-ratio', String(spec.width / spec.height));
    info.replaceChildren();
    if (standalone && !demoConn) {
      const url = new URL(location.href);
      url.searchParams.set('demo', name);
      history.replaceState(null, '', url);
    }
    const meta = document.createElement('p');
    meta.className = 'hf-meta';
    meta.textContent = [labels.categories[item.category] || item.category, item.kind === 'template' ? '项目模板' : item.kind === 'block' ? '独立场景' : '场景组件', name, ...(spec ? [spec.duration + ' 秒', spec.width + ' × ' + spec.height] : [])].join(' · ');
    const actions = document.createElement('div');
    actions.className = 'hf-actions';
    if (item.local) {
      const command = item.kind === 'template' ? 'npx hyperframes init <项目> --example ' + name : 'npx hyperframes add ' + name;
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'hf-command';
      const code = document.createElement('code');
      const state = document.createElement('span');
      code.textContent = command;
      state.textContent = '复制命令';
      copy.append(code, state);
      copy.onclick = async () => {
        if (window.Site) return window.Site.copy(command, '命令已复制');
        try { await navigator.clipboard.writeText(command); state.textContent = '已复制'; } catch { state.textContent = '复制失败'; }
      };
      actions.append(copy);
    }
    const link = document.createElement('a');
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = item.kind === 'template' ? '查看模板源码' : '查看官网示例';
    actions.append(link);
    info.append(meta, actions);
    if (!spec) {
      setPhase('ready');
      return true;
    }
    const src = file(spec.src);
    const html = await fetch(src, { signal: controller.signal, cache: retry ? 'reload' : 'default' }).then(response => {
      if (!response.ok) throw new Error(`${response.status} ${src}`);
      return response.text();
    }).catch(error => {
      if (error?.name !== 'AbortError' && !controller.signal.aborted) fail();
      return null;
    });
    if (html === null || !current()) return !controller.signal.aborted;
    setPhase('frame');
    const player = document.createElement('hyperframes-player');
    player.setAttribute('controls', '');
    player.muted = muted;
    player.setAttribute('width', spec.width);
    player.setAttribute('height', spec.height);
    player.setAttribute('runtime-src', file('vendor/@hyperframes/core@0.8.231/dist/hyperframe.runtime.iife.js'));
    player.setAttribute('srcdoc', html.replace(/<head\b[^>]*>/i, tag => tag + '<base href="' + src + '"><link rel="stylesheet" href="' + scrollbars + '">'));
    const settled = new Promise(resolve => {
      let done = false;
      // 避免远端大媒体首帧较慢时触发宿主 8s 超时冷重载整个目录页。
      const softTimer = setTimeout(() => finish(true), 6000);
      const finish = value => {
        if (done) return;
        done = true;
        clearTimeout(softTimer);
        resolve(value);
      };
      controller.signal.addEventListener('abort', () => finish(false), { once: true });
      player.addEventListener('error', () => {
        fail();
        finish(true);
      }, { once: true });
      player.addEventListener('ready', () => {
        if (!current()) { finish(false); return; }
        if (!matchMedia('(prefers-reduced-motion:reduce)').matches) player.play();
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (current()) setPhase('ready');
          finish(true);
        }));
      }, { once: true });
    });
    stage.replaceChildren(player);
    return settled;
  }
  toggle.onclick = () => { aside.classList.toggle('open'); updateToggle(); };
  tree.onclick = event => {
    const button = event.target.closest('button[data-name]');
    if (!button) return;
    const name = button.dataset.name;
    const wasOpen = aside.classList.contains('open');
    aside.classList.remove('open');
    void show(name);
    demoConn?.report(stateOf(name));
    if (wasOpen) toggle.focus({ preventScroll: true });
  };
  tabs.forEach((tab, index) => {
    tab.onclick = () => {
      scope = index;
      renderDirectory();
    };
  });
  filter.oninput = renderDirectory;
  renderDirectory();
  demoConn = window.AtlasEmbedDemo?.connect({
    read: () => stateOf(selection),
    select(target, { signal }) {
      const requested = target.query?.demo ?? target.id;
      if (!requested || !catalog.some(item => item.name === requested)) return false;
      if (selection === requested) {
        ensureVisibleInDirectory(catalog.find(item => item.name === requested));
        return true;
      }
      return show(requested, false, { signal, reveal: true });
    },
  }) ?? null;
  void show(selection);
  root.classList.remove('hf-pending');
  root.inert = false;
}
