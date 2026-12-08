/* Lightweight opt-in demo sync helper for embedded and standalone Atlas demos.
 * Embedded mode follows the direct host protocol (data-atlas-demo-host + v:1 demo-* postMessage)
 * without polluting browser joint session history.
 * Standalone mode keeps the page fully self-contained and optionally updates its own URL. */
(() => {
  const script = document.currentScript;
  const defaultParam = script?.getAttribute('data-param') || 'demo';
  const defaultStandaloneHistory = script?.getAttribute('data-standalone-history') === 'push' ? 'push' : 'replace';

  const documentId = typeof crypto?.randomUUID === 'function'
    ? crypto.randomUUID()
    : `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  function frameElement() {
    try { return window.frameElement; } catch { return null; }
  }

  function frameSession() {
    const raw = frameElement()?.getAttribute('data-atlas-session');
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  function hostSession() {
    if (window.parent === window || location.origin === 'null' || !frameElement()?.hasAttribute('data-atlas-demo-host')) return null;
    return frameSession();
  }

  function currentFileName(url) {
    const pathname = url.pathname || '';
    const last = pathname.slice(pathname.lastIndexOf('/') + 1);
    return last || 'index.html';
  }

  function buildUrl(demoValue, extraParams, options = {}) {
    const param = options.param ?? defaultParam;
    let url;
    try {
      url = new URL(options.path ?? location.href, location.href);
    } catch {
      const qs = demoValue ? `?${encodeURIComponent(param)}=${encodeURIComponent(demoValue)}` : '';
      return `index.html${qs}`;
    }
    if (param) {
      if (demoValue == null || demoValue === '') url.searchParams.delete(param);
      else url.searchParams.set(param, String(demoValue));
    }
    if (extraParams && typeof extraParams === 'object') {
      for (const [key, value] of Object.entries(extraParams)) {
        if (value == null || value === '') url.searchParams.delete(key);
        else url.searchParams.set(key, String(value));
      }
    }
    if (options.hash !== undefined) {
      url.hash = options.hash ? (options.hash.startsWith('#') ? options.hash : `#${options.hash}`) : '';
    }
    const base = options.path ? options.path.split(/[?#]/)[0] : currentFileName(url);
    return `${base}${url.search}${url.hash}`;
  }

  function normalizeState(input, param) {
    if (typeof input === 'string') {
      return { id: input, href: buildUrl(input, undefined, { param }) };
    }
    if (!input || typeof input !== 'object') return null;
    const id = input.id === undefined ? null : (input.id === null ? null : String(input.id));
    let href = typeof input.href === 'string' && input.href.trim() ? input.href.trim() : '';
    if (!href) {
      href = id != null ? buildUrl(id, undefined, { param }) : `${currentFileName(new URL(location.href))}${location.search}${location.hash}`;
    }
    const state = { id, href };
    if (typeof input.title === 'string' && input.title.trim()) state.title = input.title.trim();
    return state;
  }

  function stateKey(state) {
    if (!state) return '';
    return `${state.id ?? ''}\u0000${state.href}\u0000${state.title ?? ''}`;
  }

  let seq = 0;
  let activeConnection = null;
  let inFlight = null;
  let lastSentKey = '';

  function post(type, payload) {
    const session = hostSession();
    if (session === null) return false;
    try {
      window.parent.postMessage({ v: 1, session, type, payload }, location.origin);
      return true;
    } catch {
      return false;
    }
  }

  function syncLocation(conn, state) {
    if (!state?.href || location.origin === 'null') return;
    const hosted = hostSession() !== null;
    const shouldSync = hosted ? conn.syncEmbeddedUrl : conn.syncStandaloneUrl;
    if (!shouldSync) return;
    try {
      const target = new URL(state.href, location.href);
      if (target.origin !== location.origin) return;
      if (target.href === location.href) return;
      const next = `${target.pathname}${target.search}${target.hash}`;
      // Embedded mode never calls pushState so the parent tab's Back/Forward history stays clean.
      if (!hosted && conn.standaloneHistory === 'push') history.pushState(history.state, '', next);
      else history.replaceState(history.state, '', next);
    } catch { /* Ignore history restrictions (e.g. sandboxed or opaque URLs). */ }
  }

  function readState(conn) {
    if (!conn) return null;
    if (typeof conn.read === 'function') {
      try {
        const value = conn.read();
        const normalized = normalizeState(value, conn.param);
        if (normalized) conn.latestState = normalized;
        return normalized;
      } catch {
        return conn.latestState;
      }
    }
    return conn.latestState;
  }

  function emitReady(conn) {
    if (!conn || hostSession() === null) return;
    const state = readState(conn);
    if (state) {
      lastSentKey = stateKey(state);
      syncLocation(conn, state);
    }
    post('demo-ready', {
      documentId,
      seq: ++seq,
      capabilities: {
        select: typeof conn.select === 'function',
        report: true,
      },
      state: state || { id: null, href: `${currentFileName(new URL(location.href))}${location.search}${location.hash}` },
    });
  }

  function emitState(conn, nextState) {
    const normalized = normalizeState(nextState, conn.param);
    if (!normalized) return;
    conn.latestState = normalized;
    syncLocation(conn, normalized);

    if (hostSession() === null) return;
    // Absorb reports fired synchronously/during an active host-initiated select to prevent echo races.
    if (inFlight && inFlight.conn === conn && inFlight.session === hostSession()) {
      inFlight.reported = normalized;
      return;
    }
    const key = stateKey(normalized);
    if (key === lastSentKey) return;
    lastSentKey = key;
    post('demo-state', {
      documentId,
      seq: ++seq,
      state: normalized,
    });
  }

  function handleSelect(conn, payload, session) {
    const { reqId, target, source } = payload;
    if (inFlight) {
      const previous = inFlight;
      inFlight = null;
      previous.controller.abort(new DOMException('Superseded', 'AbortError'));
      if (previous.session === session) post('demo-ack', {
        documentId,
        reqId: previous.reqId,
        status: 'rejected',
        reason: 'superseded',
      });
    }
    const controller = new AbortController();
    const flight = { conn, session, reqId, controller, reported: null };
    inFlight = flight;

    const finish = (ok, reason) => {
      if (inFlight !== flight) return;
      inFlight = null;
      if (hostSession() !== session) return;
      if (!ok) {
        post('demo-ack', {
          documentId,
          reqId,
          status: 'rejected',
          reason: reason || 'error',
        });
        return;
      }
      const finalState = flight.reported || readState(conn);
      if (finalState) {
        conn.latestState = finalState;
        lastSentKey = stateKey(finalState);
        syncLocation(conn, finalState);
      }
      post('demo-ack', {
        documentId,
        reqId,
        status: 'done',
        state: finalState || undefined,
      });
    };

    let result;
    try {
      result = conn.select(target, { signal: controller.signal, reqId, source });
    } catch {
      finish(false, 'error');
      return;
    }

    if (result && typeof result.then === 'function') {
      post('demo-ack', { documentId, reqId, status: 'accepted' });
      result.then(
        value => {
          if (controller.signal.aborted || inFlight !== flight) return;
          finish(value !== false, value === false ? 'unknown-demo' : undefined);
        },
        () => {
          if (controller.signal.aborted || inFlight !== flight) return;
          finish(false, 'error');
        },
      );
    } else {
      finish(result !== false, result === false ? 'unknown-demo' : undefined);
    }
  }

  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    const session = hostSession();
    if (session === null) return;
    const data = event.data;
    if (!data || data.v !== 1 || data.session !== session) return;

    if (data.type === 'demo-request') {
      if (activeConnection) emitReady(activeConnection);
      return;
    }

    if (data.type === 'demo-select') {
      const payload = data.payload;
      if (!payload || payload.documentId !== documentId || typeof payload.reqId !== 'number') return;
      const conn = activeConnection;
      if (!conn || typeof conn.select !== 'function') {
        post('demo-ack', { documentId, reqId: payload.reqId, status: 'rejected', reason: 'no-handler' });
        return;
      }
      handleSelect(conn, payload, session);
    }
  });

  window.addEventListener('pageshow', event => {
    if (event.persisted && activeConnection) emitReady(activeConnection);
  });

  function connect(options = {}) {
    if (activeConnection) activeConnection.dispose();
    const param = options.param ?? defaultParam;
    const initial = options.state !== undefined
      ? normalizeState(options.state, param)
      : options.demo !== undefined
        ? normalizeState(options.demo, param)
        : null;

    const conn = {
      param,
      read: typeof options.read === 'function' ? options.read : null,
      select: typeof options.select === 'function' ? options.select : null,
      syncStandaloneUrl: options.syncStandaloneUrl ?? true,
      syncEmbeddedUrl: options.syncEmbeddedUrl ?? true,
      standaloneHistory: options.standaloneHistory ?? defaultStandaloneHistory,
      latestState: initial,
      disposed: false,
      dispose() {
        if (conn.disposed) return;
        conn.disposed = true;
        if (inFlight?.conn === conn) {
          inFlight.controller.abort(new DOMException('Disposed', 'AbortError'));
          inFlight = null;
        }
        if (activeConnection === conn) activeConnection = null;
      },
    };

    activeConnection = conn;
    if (hostSession() !== null) {
      emitReady(conn);
    } else if (conn.latestState) {
      syncLocation(conn, conn.latestState);
    }

    return {
      changed() {
        if (conn.disposed) return;
        const next = readState(conn);
        if (next) emitState(conn, next);
      },
      report(next) {
        if (conn.disposed) return;
        emitState(conn, next);
      },
      dispose() {
        conn.dispose();
      },
    };
  }

  window.AtlasEmbedDemo = {
    get hosted() { return hostSession() !== null; },
    get session() { return hostSession(); },
    get documentId() { return documentId; },
    get state() { return activeConnection ? readState(activeConnection) : null; },
    connect,
    buildUrl,
  };
})();
