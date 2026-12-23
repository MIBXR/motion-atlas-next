(() => {
  'use strict';
  const root = new URL('../../', document.currentScript?.src || document.baseURI);
  const registry = globalThis.MotionAtlasAssetSources || { assets: {} };
  const sources = registry.assets || {};
  const hasSources = Object.keys(sources).length > 0;
  const baseMirror = typeof registry.baseUrl === 'string' ? registry.baseUrl : '';
  const skipScheme = /^(?:data:|blob:|#|mailto:|tel:|javascript:)/i;

  const nativeFetch = globalThis.fetch.bind(globalThis);
  const nativeSetAttribute = Element.prototype.setAttribute;
  const nativeInnerHTML = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');

  function mediaInfo(key) {
    if (baseMirror && Object.hasOwn(sources, key)) {
      return { url: baseMirror + key.split('/').map(encodeURIComponent).join('/'), bytes: sources[key] };
    }
  }
  const resolve = (value, base = document.baseURI) => {
    if (typeof value !== 'string' || !value || skipScheme.test(value)) return value;
    try {
      const url = new URL(value, base);
      if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return value;
      const asset = mediaInfo(decodeURIComponent(url.pathname.slice(root.pathname.length)));
      return asset ? asset.url + url.search + url.hash : value;
    } catch {
      return value;
    }
  };
  const elemBase = el => {
    try { return el?.ownerDocument?.baseURI || document.baseURI; } catch { return document.baseURI; }
  };
  const sourceSet = (value, base = document.baseURI) => {
    if (typeof value !== 'string' || !value || value.includes('data:')) return value;
    return value.split(',').map(part => {
      const [url, ...descriptor] = part.trim().split(/\s+/);
      return [resolve(url, base), ...descriptor].join(' ');
    }).join(', ');
  };
  const isMirrorUrl = url => {
    if (!baseMirror || location.protocol === 'file:' || typeof url !== 'string' || !url.startsWith(baseMirror)) return false;
    try { return new URL(url).origin !== location.origin; } catch { return false; }
  };
  // Drop only our own CORS setting when a player switches away from the mirror.
  const mirroredMedia = new WeakSet();
  const ensureMirrorCors = (el, target, isSrcset = false) => {
    if (el?.localName === 'source') {
      const parent = el.parentElement;
      if (isSrcset) el = parent?.localName === 'picture' && parent.querySelector('img');
      else {
        if (!parent?.matches('video:not([src]),audio:not([src])') || !isMirrorUrl(target)) return;
        el = parent;
      }
    }
    if (!el || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
    const media = el.localName === 'video' || el.localName === 'audio';
    if (!media && el.localName !== 'img') return;
    const needsCors = isSrcset
      ? typeof target === 'string' && !target.includes('data:') && target.split(',').some(part => isMirrorUrl(part.trim().split(/\s+/)[0]))
      : isMirrorUrl(target);
    if (media && !needsCors && mirroredMedia.delete(el)) {
      if (el.getAttribute('crossorigin') === 'anonymous') el.removeAttribute('crossorigin');
    }
    if (!needsCors || el.hasAttribute('crossorigin')) return;
    el.crossOrigin = 'anonymous';
    if (media) mirroredMedia.add(el);
    return true;
  };
  const css = (value, base = document.baseURI) => {
    if (typeof value !== 'string' || !/url\s*\(/i.test(value)) return value;
    return value.replace(/url\s*\(\s*(['"]?)(.*?)\1\s*\)/gi, (all, quote, url) => {
      const trimmed = url.trim();
      const next = resolve(trimmed, base);
      return next === trimmed ? all : `url("${next}")`;
    });
  };
  const fetchAsset = (input, options) => {
    const original = input instanceof Request ? input.url : input instanceof URL ? input.href : String(input);
    const target = resolve(original);
    return nativeFetch(target === original ? input : input instanceof Request ? new Request(target, input) : target, options);
  };
  const info = (value, base = document.baseURI) => {
    try {
      const url = new URL(value, base);
      if (baseMirror && url.href.startsWith(baseMirror)) return mediaInfo(decodeURIComponent(url.href.slice(baseMirror.length).split(/[?#]/, 1)[0]));
      if (url.origin === root.origin && url.pathname.startsWith(root.pathname)) return mediaInfo(decodeURIComponent(url.pathname.slice(root.pathname.length)));
    } catch {
      return undefined;
    }
  };
  globalThis.MotionAtlasAssets = Object.freeze({ resolve, fetch: fetchAsset, info });
  globalThis.fetch = fetchAsset;

  // Resolve and attach CORS before native setters start loading, including detached preload images.
  for (const [prototype, attribute] of [
    [HTMLImageElement.prototype, 'src'],
    [HTMLImageElement.prototype, 'srcset'],
    [HTMLMediaElement.prototype, 'src'],
    [HTMLSourceElement.prototype, 'src'],
    [HTMLVideoElement.prototype, 'poster'],
  ]) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, attribute);
    if (!descriptor?.set) continue;
    Object.defineProperty(prototype, attribute, { ...descriptor, set(value) {
      const raw = value == null ? '' : String(value);
      const base = elemBase(this);
      const target = attribute === 'srcset' ? sourceSet(raw, base) : resolve(raw, base);
      if (attribute === 'src' || attribute === 'srcset') ensureMirrorCors(this, target, attribute === 'srcset');
      descriptor.set.call(this, target);
    } });
  }
  Element.prototype.setAttribute = function (name, value) {
    const raw = String(value);
    const base = elemBase(this);
    if (/^(?:img|video|audio|source)$/i.test(this.localName) && /^(?:src|srcset|poster)$/i.test(name)) {
      const isSrcset = /^srcset$/i.test(name);
      const target = isSrcset ? sourceSet(raw, base) : resolve(raw, base);
      if (/^(?:src|srcset)$/i.test(name)) ensureMirrorCors(this, target, isSrcset);
      return nativeSetAttribute.call(this, name, target);
    }
    if (this.localName === 'a' && /^href$/i.test(name)) {
      return nativeSetAttribute.call(this, name, resolve(raw, base));
    }
    if (/^style$/i.test(name) && /url\s*\(/i.test(raw)) {
      return nativeSetAttribute.call(this, name, css(raw, base));
    }
    return nativeSetAttribute.call(this, name, value);
  };
  const STYLE_TARGETS_KEY = Symbol.for('atlas.assetRuntime.styleTargets');
  function sameOriginRoot(win) {
    let cur = win;
    while (cur && cur.parent && cur.parent !== cur) {
      try {
        void cur.parent.document;
        cur = cur.parent;
      } catch {
        break;
      }
    }
    return cur;
  }
  function getSharedStyleTargets() {
    try {
      const rootWin = sameOriginRoot(globalThis);
      let existing = rootWin?.[STYLE_TARGETS_KEY];
      if (typeof existing?.get === 'function' && typeof existing?.set === 'function') return existing;
      if (rootWin?.opener) {
        try {
          void rootWin.opener.document;
          const openerRoot = sameOriginRoot(rootWin.opener);
          const openerMap = openerRoot?.[STYLE_TARGETS_KEY];
          if (typeof openerMap?.get === 'function' && typeof openerMap?.set === 'function') existing = openerMap;
        } catch {}
      }
      const map = existing || new WeakMap();
      if (rootWin) Object.defineProperty(rootWin, STYLE_TARGETS_KEY, { value: map, configurable: true });
      return map;
    } catch {
      return new WeakMap();
    }
  }
  const styleProxies = new WeakMap();
  const styleTargets = getSharedStyleTargets();
  const styleEntry = value => (value && (typeof value === 'object' || typeof value === 'function') ? styleTargets.get(value) : undefined);
  const unwrapStyle = value => {
    const entry = styleEntry(value);
    return entry ? entry.target : value;
  };
  const styleBase = value => {
    try { return styleEntry(value)?.element?.ownerDocument?.baseURI || document.baseURI; } catch { return document.baseURI; }
  };
  const wrappedStyleProtos = new Set();
  for (const seed of [
    document.documentElement?.style && Object.getPrototypeOf(document.documentElement.style),
    globalThis.CSSStyleProperties?.prototype,
    globalThis.CSSStyleDeclaration?.prototype,
  ]) {
    for (let proto = seed; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
      if (wrappedStyleProtos.has(proto)) continue;
      wrappedStyleProtos.add(proto);
      for (const key of Reflect.ownKeys(proto)) {
        if (key === 'constructor') continue;
        const desc = Object.getOwnPropertyDescriptor(proto, key);
        if (!desc || !desc.configurable) continue;
        if (typeof desc.value === 'function') {
          const orig = desc.value;
          const wrapped = key === 'setProperty'
            ? function (...args) {
                if (typeof args[1] === 'string' && /url\s*\(/i.test(args[1])) {
                  args[1] = css(args[1], styleBase(this));
                }
                return orig.apply(unwrapStyle(this), args);
              }
            : function (...args) {
                return orig.apply(unwrapStyle(this), args);
              };
          Object.defineProperty(proto, key, { ...desc, value: wrapped });
        } else if (desc.get || desc.set) {
          const origGet = desc.get;
          const origSet = desc.set;
          Object.defineProperty(proto, key, {
            ...desc,
            ...(origGet ? {
              get() {
                return origGet.call(unwrapStyle(this));
              },
            } : {}),
            ...(origSet ? {
              set(value) {
                const next = typeof value === 'string' && /url\s*\(/i.test(value) ? css(value, styleBase(this)) : value;
                origSet.call(unwrapStyle(this), next);
              },
            } : {}),
          });
        }
      }
    }
  }
  const styleProxyHandler = {
    get(target, prop) {
      return target[prop];
    },
    set(target, prop, value) {
      if (typeof prop === 'string' && typeof value === 'string' && /url\s*\(/i.test(value)) {
        value = css(value, styleBase(target));
      }
      target[prop] = value;
      return true;
    },
  };
  for (const Ctor of [globalThis.HTMLElement, globalThis.SVGElement, globalThis.MathMLElement]) {
    const proto = Ctor?.prototype;
    if (!proto) continue;
    const desc = Object.getOwnPropertyDescriptor(proto, 'style');
    if (!desc?.get || desc.configurable === false) continue;
    Object.defineProperty(proto, 'style', {
      ...desc,
      get() {
        const nativeStyle = desc.get.call(this);
        if (!nativeStyle || typeof nativeStyle !== 'object') return nativeStyle;
        let proxy = styleProxies.get(nativeStyle);
        if (!proxy) {
          proxy = new Proxy(nativeStyle, styleProxyHandler);
          styleProxies.set(nativeStyle, proxy);
          const entry = { target: nativeStyle, element: this };
          styleTargets.set(proxy, entry);
          styleTargets.set(nativeStyle, entry);
        }
        return proxy;
      },
      ...(desc.set ? {
        set(value) {
          const next = typeof value === 'string' && /url\s*\(/i.test(value) ? css(value, elemBase(this)) : value;
          desc.set.call(this, next);
        },
      } : {}),
    });
  }
  if (typeof FontFace === 'function') {
    globalThis.FontFace = new Proxy(FontFace, { construct(Target, args, NewTarget) {
      if (typeof args[1] === 'string') args[1] = css(args[1]);
      return Reflect.construct(Target, args, NewTarget);
    } });
  }
  if (nativeInnerHTML?.set && nativeInnerHTML?.get) {
    Object.defineProperty(Element.prototype, 'innerHTML', {
      ...nativeInnerHTML,
      set(value) {
        if (hasSources && this?.namespaceURI === 'http://www.w3.org/1999/xhtml' && typeof value === 'string' && /(?:<(?:img|video|audio|source)\b|url\s*\()/i.test(value)) {
          const base = elemBase(this);
          const tpl = document.createElement('template');
          nativeInnerHTML.set.call(tpl, value);
          let changed = false;
          for (const el of tpl.content.querySelectorAll('img,video,audio,source,[style]')) {
            if (/^(?:img|video|audio|source)$/i.test(el.localName)) {
              for (const attr of ['src', 'srcset', 'poster']) {
                const raw = el.getAttribute(attr);
                if (!raw) continue;
                const next = attr === 'srcset' ? sourceSet(raw, base) : resolve(raw, base);
                if (attr !== 'poster' && ensureMirrorCors(el, next, attr === 'srcset')) changed = true;
                if (next !== raw) {
                  nativeSetAttribute.call(el, attr, next);
                  changed = true;
                }
              }
            }
            const style = el.getAttribute('style');
            if (/url\s*\(/i.test(style)) {
              const next = css(style, base);
              if (next !== style) {
                nativeSetAttribute.call(el, 'style', next);
                changed = true;
              }
            }
          }
          if (changed) value = nativeInnerHTML.get.call(tpl);
        }
        nativeInnerHTML.set.call(this, value);
      },
    });
  }
  const prepare = (scope, descendants = true) => {
    const elements = scope.nodeType === 1 ? [scope] : [];
    if (descendants && scope.querySelectorAll) elements.push(...scope.querySelectorAll('img,video,audio,source,a[href],[style]'));
    for (const element of elements) {
      for (const attribute of ['src', 'srcset', 'poster']) {
        if (!/^(?:img|video|audio|source)$/i.test(element.localName) || !element.hasAttribute(attribute)) continue;
        const value = element.getAttribute(attribute);
        const target = attribute === 'srcset' ? sourceSet(value) : resolve(value);
        if (attribute === 'src' || attribute === 'srcset') ensureMirrorCors(element, target, attribute === 'srcset');
        if (value !== target) nativeSetAttribute.call(element, attribute, target);
      }
      if (element.localName === 'a' && element.hasAttribute('href')) {
        const value = element.getAttribute('href'), target = resolve(value);
        if (value !== target) nativeSetAttribute.call(element, 'href', target);
      }
      const style = element.getAttribute('style');
      if (/url\s*\(/i.test(style)) {
        const target = css(style);
        if (target !== style) nativeSetAttribute.call(element, 'style', target);
      }
    }
  };
  new MutationObserver(rows => {
    for (const row of rows) {
      if (row.type === 'attributes') prepare(row.target, false);
      else for (const node of row.addedNodes) if (node.nodeType === 1) prepare(node);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset', 'poster', 'style', 'href'] });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => prepare(document), { once: true });
  else prepare(document);
})();
