// 按内嵌 Demo 自身画布明暗同步默认滚动条的滑块与轨道色；不覆写 Demo 自定义滚动条。
let colorCtx: CanvasRenderingContext2D | null | undefined;

function toRgba(value: string): [number, number, number, number] | null {
  if (!value || value === "transparent") return null;
  if (colorCtx === undefined) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      colorCtx = canvas.getContext("2d", { willReadFrequently: true });
    } catch {
      colorCtx = null;
    }
  }
  if (!colorCtx) return null;
  colorCtx.clearRect(0, 0, 1, 1);
  colorCtx.fillStyle = "rgba(0, 0, 0, 0)";
  colorCtx.fillStyle = value;
  colorCtx.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = colorCtx.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a];
}

function luminance(r: number, g: number, b: number) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function resolveDemoSurface(doc: Document): { dark: boolean; track: string } {
  const win = doc.defaultView;
  const root = doc.documentElement;
  const body = doc.body;
  if (!win || !root) return { dark: false, track: "rgb(255, 255, 255)" };

  const rootStyle = win.getComputedStyle(root);
  const bodyStyle = body ? win.getComputedStyle(body) : null;
  const bg = [rootStyle.backgroundColor, bodyStyle?.backgroundColor]
    .map(c => (c ? toRgba(c) : null))
    .find(rgba => rgba && rgba[3] >= 128);

  if (bg) {
    const [r, g, b] = bg;
    return { dark: luminance(r, g, b) < 0.5, track: `rgb(${r}, ${g}, ${b})` };
  }

  const scheme = rootStyle.colorScheme.trim().split(/\s+/);
  if (scheme.length === 1 && scheme[0] === "dark") {
    return { dark: true, track: "rgb(17, 17, 17)" };
  }
  const text = toRgba(bodyStyle?.color || rootStyle.color);
  if (text && text[3] >= 128 && luminance(text[0], text[1], text[2]) > 0.6) {
    return { dark: true, track: "rgb(17, 17, 17)" };
  }
  return { dark: false, track: "rgb(255, 255, 255)" };
}

export function syncDemoScrollbars(doc: Document) {
  const root = doc.documentElement;
  if (!root) return;
  if (root.getAttribute("data-demo-scrollbars") === "original") {
    root.style.removeProperty("--atlas-scrollbar-thumb");
    root.style.removeProperty("--atlas-scrollbar-track");
    return;
  }
  const { dark, track } = resolveDemoSurface(doc);
  const thumb = dark ? "rgba(255, 255, 255, 0.24)" : "rgba(0, 0, 0, 0.22)";
  if (root.style.getPropertyValue("--atlas-scrollbar-thumb") !== thumb) {
    root.style.setProperty("--atlas-scrollbar-thumb", thumb);
  }
  if (root.style.getPropertyValue("--atlas-scrollbar-track") !== track) {
    root.style.setProperty("--atlas-scrollbar-track", track);
  }
}

export function bindDemoScrollbars(doc: Document, { injectStylesheet = false } = {}): () => void {
  const win = doc.defaultView;
  const root = doc.documentElement;
  if (!win || !root) return () => {};

  if (injectStylesheet && root.getAttribute("data-demo-scrollbars") !== "original" &&
      doc.head && !doc.querySelector('link[href$="/demo-scrollbars.css"]')) {
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("site/runtime/demo-scrollbars.css", document.baseURI).href;
    doc.head.prepend(link);
  }

  let raf = 0;
  let settle = 0;
  let disposed = false;

  const run = () => {
    if (disposed) return;
    try { syncDemoScrollbars(doc); } catch { /* 忽略已卸载文档。 */ }
  };
  const schedule = (withSettle = false) => {
    if (disposed) return;
    if (!raf) {
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        run();
      });
    }
    if (withSettle) {
      window.clearTimeout(settle);
      settle = window.setTimeout(run, 260);
    }
  };

  const attrs = ["class", "style", "data-theme", "data-mode", "data-color-scheme", "data-palette", "data-demo-scrollbars"];
  let observedBody: HTMLElement | null = null;
  const observer = new MutationObserver(records => {
    if (records.some(r => r.type === "attributes" && (r.attributeName !== "style" || r.target === doc.body))) {
      schedule(true);
    } else if (records.some(r => r.type === "attributes" && r.attributeName === "style")) {
      schedule(false);
    }
    if (doc.body && doc.body !== observedBody) {
      observedBody = doc.body;
      observer.observe(observedBody, { attributes: true, attributeFilter: attrs });
      schedule(false);
    }
  });

  observer.observe(root, { attributes: true, attributeFilter: attrs });
  if (doc.body) {
    observedBody = doc.body;
    observer.observe(observedBody, { attributes: true, attributeFilter: attrs });
  } else {
    observer.observe(root, { childList: true });
  }

  const onTheme = () => schedule(true);
  const onLoad = () => schedule(true);
  const colorSchemeMedia = win.matchMedia?.("(prefers-color-scheme: dark)");
  colorSchemeMedia?.addEventListener?.("change", onTheme);
  win.addEventListener("atlas-theme-change", onTheme);
  win.addEventListener("load", onLoad);
  doc.addEventListener("DOMContentLoaded", onLoad);
  schedule(true);

  return () => {
    disposed = true;
    window.cancelAnimationFrame(raf);
    window.clearTimeout(settle);
    observer.disconnect();
    try {
      colorSchemeMedia?.removeEventListener?.("change", onTheme);
      win.removeEventListener("atlas-theme-change", onTheme);
      win.removeEventListener("load", onLoad);
      doc.removeEventListener("DOMContentLoaded", onLoad);
    } catch { /* 忽略已关闭窗口。 */ }
  };
}
