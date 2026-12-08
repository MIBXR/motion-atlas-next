(() => {
  'use strict';
  let base, serviceWorker;
  if (window.isSecureContext) {
    try {
      base = new URL('../../', document.currentScript.src);
      serviceWorker = navigator.serviceWorker;
    } catch { /* 受限文档使用下方的不可用状态。 */ }
  }
  const unavailable = Object.freeze({ available: false, files: 0, bytes: 0 });
  let registration;
  const activeWorker = () => serviceWorker?.controller || registration?.active;
  const ready = serviceWorker
    ? Promise.resolve().then(() => serviceWorker.register(new URL('asset-cache-worker.js', base), { scope: base.pathname, updateViaCache: 'none' }))
      .then(result => {
        registration = result;
        if (serviceWorker.controller) return true;
        return new Promise(resolve => {
          const finish = () => {
            clearTimeout(timeout);
            serviceWorker.removeEventListener('controllerchange', finish);
            resolve(Boolean(activeWorker()));
          };
          const timeout = setTimeout(finish, 4000);
          serviceWorker.addEventListener('controllerchange', finish, { once: true });
        });
      }).catch(() => false)
    : Promise.resolve(false);

  function assetUrls(urls) {
    return urls.map(value => {
      const url = new URL(window.MotionAtlasAssets?.resolve(value) ?? value, document.baseURI);
      url.hash = '';
      return url.href;
    });
  }

  async function request(type, urls) {
    if (!activeWorker()) await ready;
    const worker = activeWorker();
    if (!worker) return unavailable;
    return new Promise(resolve => {
      const channel = new MessageChannel();
      const finish = result => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(result);
      };
      const timeout = setTimeout(() => finish(unavailable), 4000);
      channel.port1.onmessage = event => finish(event.data);
      try {
        worker.postMessage({ type, urls }, [channel.port2]);
      } catch {
        channel.port2.close();
        finish(unavailable);
      }
    });
  }

  window.AtlasAssetCache = Object.freeze({
    ready,
    status: () => request('atlas-cache-status'),
    clear: () => {
      window.MotionKit?.load?._store?.clear();
      return request('atlas-cache-clear');
    },
    evict: urls => request('atlas-cache-evict', assetUrls(urls)),
    remember: async urls => {
      const assets = assetUrls(urls).filter(url => !/\.(mp4|webm|m4v|mov|m3u8)(\?|$)/i.test(url));
      if (!assets.length) return;
      if (!activeWorker()) await ready;
      activeWorker()?.postMessage({ type: 'atlas-cache-remember', urls: assets });
    }
  });
})();
