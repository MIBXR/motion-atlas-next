/* Lightweight opt-in theme helper for embedded and standalone Atlas demos.
 * Embedded mode follows the host protocol (data-atlas-theme + v:1 theme postMessage).
 * Standalone/exported mode resolves URL ?theme= -> optional per-tab session override
 * -> same-origin workbench theme -> prefers-color-scheme. */
(() => {
  const root = document.documentElement;
  const script = document.currentScript;
  const attrName = script?.getAttribute('data-theme-attr') ?? 'data-theme';
  const className = script?.getAttribute('data-theme-class') || '';
  const syncColorScheme = script?.hasAttribute('data-color-scheme') ?? false;
  const sessionKey = script?.getAttribute('data-session-key') || '';
  const workbenchKey = 'atlas-workbench-theme';
  const systemMedia = matchMedia('(prefers-color-scheme: dark)');
  const listeners = new Set();

  const valid = value => (value === 'light' || value === 'dark' ? value : null);
  const queryTheme = valid(new URLSearchParams(location.search).get('theme'));

  function frameElement() {
    try { return window.frameElement; } catch { return null; }
  }

  function frameSession() {
    const raw = frameElement()?.getAttribute('data-atlas-session');
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  function readFrameTheme() {
    const frame = frameElement();
    return frame ? valid(frame.getAttribute('data-atlas-theme')) : null;
  }

  function readHostFlag() {
    const frame = frameElement();
    return Boolean(frame && (
      frame.hasAttribute('data-atlas-theme') ||
      frame.hasAttribute('data-atlas-host') ||
      frame.hasAttribute('data-atlas-shell-host')
    ));
  }

  function readSessionOverride() {
    if (!sessionKey) return null;
    try { return valid(sessionStorage.getItem(sessionKey)); } catch { return null; }
  }

  function writeSessionOverride(value) {
    if (!sessionKey) return;
    try {
      if (value) sessionStorage.setItem(sessionKey, value);
      else sessionStorage.removeItem(sessionKey);
    } catch { /* Ignore storage restrictions. */ }
  }

  function readWorkbenchPref() {
    try { return localStorage.getItem(workbenchKey); } catch { return null; }
  }

  let hostTheme = readFrameTheme();
  let hosted = readHostFlag() || hostTheme !== null;
  let manualOverride = hosted ? null : readSessionOverride();
  let currentTheme = null;
  let currentSource = 'system';

  function compute() {
    if (manualOverride) return { theme: manualOverride, source: 'manual' };
    if (hosted && hostTheme) return { theme: hostTheme, source: 'host' };
    if (!hosted) {
      if (queryTheme) return { theme: queryTheme, source: 'query' };
      const pref = readWorkbenchPref();
      if (pref === 'light' || pref === 'dark') return { theme: pref, source: 'storage' };
    }
    return { theme: systemMedia.matches ? 'dark' : 'light', source: 'system' };
  }

  function apply(forceNotify = false) {
    const next = compute();
    const changed = next.theme !== currentTheme || next.source !== currentSource;
    currentTheme = next.theme;
    currentSource = next.source;

    if (attrName && attrName !== 'none') root.setAttribute(attrName, currentTheme);
    if (className) root.classList.toggle(className, currentTheme === 'dark');
    if (syncColorScheme) root.style.colorScheme = currentTheme;

    if (changed || forceNotify) {
      const detail = { theme: currentTheme, hosted, source: currentSource };
      for (const fn of listeners) {
        try { fn(currentTheme, detail); } catch { /* Isolate subscriber errors. */ }
      }
      window.dispatchEvent(new CustomEvent('atlas-theme-change', { detail }));
    }
    return currentTheme;
  }

  apply();

  window.addEventListener('message', event => {
    if (window.parent === window || event.source !== window.parent) return;
    if (location.origin !== 'null' && event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.v !== 1 || data.type !== 'theme') return;
    const expected = frameSession();
    if (expected && data.session && data.session !== expected) return;
    const next = valid(data.theme);
    if (!next) return;
    hosted = true;
    hostTheme = next;
    // Host theme changes take precedence so an embedded demo never stays stuck opposite the host.
    manualOverride = null;
    apply();
  });

  systemMedia.addEventListener('change', () => apply());

  window.addEventListener('storage', event => {
    if (hosted) return;
    if (event.key === workbenchKey || event.key === null) {
      manualOverride = null;
      writeSessionOverride(null);
      apply();
    }
  });

  if (hosted && !hostTheme && window.parent !== window && location.origin !== 'null') {
    try {
      window.parent.postMessage({ v: 1, session: frameSession(), type: 'theme-request' }, location.origin);
    } catch { /* Ignore when parent cannot receive messages. */ }
  }

  window.AtlasEmbedTheme = {
    get theme() { return currentTheme; },
    get hosted() { return hosted; },
    get source() { return currentSource; },
    setManual(next) {
      const value = valid(next);
      manualOverride = value;
      if (!hosted) writeSessionOverride(value);
      return apply();
    },
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    resolve() {
      const attr = readFrameTheme();
      if (attr) { hosted = true; hostTheme = attr; }
      return apply();
    },
  };
})();
