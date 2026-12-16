export interface CardBounds {
  card: DOMRect;
  crop: DOMRect;
  zoom: number;
  focus: number;
  ratio: number;
}

export interface CardMotion {
  anchor: HTMLAnchorElement;
  progress(): number;
  cancel(): void;
}

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
export const canAnimate = () => !reduced.matches && typeof Element.prototype.animate === "function";
export const fitWholeCover = (imageRatio: number, frameRatio: number) =>
  Math.max(imageRatio / frameRatio, frameRatio / imageRatio) > 1.55;

const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const range = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)));
const transform = (x: number, y: number, sx = 1, sy = 1) =>
  `translate3d(${x}px,${y}px,0) scale(${sx},${sy})`;

export function measureCard(link: HTMLAnchorElement, zoom?: number): CardBounds | null {
  if (!link.isConnected) return null;
  const image = link.querySelector("img");
  if (!image?.naturalWidth) return null;
  const crop = image.parentElement!.getBoundingClientRect();
  if (crop.width < 1 || crop.bottom <= 0 || crop.top >= innerHeight) return null;
  return {
    card: link.getBoundingClientRect(),
    crop,
    zoom: zoom ?? image.getBoundingClientRect().width / crop.width,
    focus: parseFloat(getComputedStyle(image).objectPosition) / 100,
    ratio: image.naturalWidth / image.naturalHeight,
  };
}

type Animate = (node: Element, at: (p: number) => Keyframe, steps?: number) => Animation;

function animateTopbar(animate: Animate, opening: boolean) {
  for (const slot of document.querySelectorAll("#detail-breadcrumb, #detail-tools")) {
    animate(slot, p => ({ opacity: range(p, 0, .84), transform: `translateY(${(1 - p) * -4}px)` }), 5);
  }
  if (opening) return;
  const title = document.querySelector("#detail-breadcrumb + span");
  const label = document.querySelector("#detail-breadcrumb a");
  if (!title || !label) return;
  if (label.textContent === title.textContent) animate(label, () => ({ opacity: 0 }));
  else animate(title, p => ({ opacity: 1 - range(p, .02, .28) }), 10);
}

export function animateCard(
  layer: HTMLElement, base: HTMLElement, anchor: HTMLAnchorElement, start: CardBounds | null,
  opening: boolean, progress: number | undefined, finished: () => void,
): CardMotion | null {
  if (!start || document.hidden) return null;
  const bounds = layer.getBoundingClientRect();
  const top = bounds.top;
  const panel = layer.querySelector<HTMLElement>(".detail-page");
  const frame = layer.querySelector<HTMLElement>(".demo-frame, .player-screen, .material-frame");
  const poster = frame?.querySelector<HTMLImageElement>(".stage-cover");
  const dest = frame?.getBoundingClientRect();
  const startScroll = window.scrollY;
  const scroll = layer.scrollTop;
  const { card, crop, ratio, focus, zoom } = start;
  if (!panel || bounds.width < 2 || bounds.height < 2) return null;
  if (dest ? dest.bottom <= top + 20 || dest.top >= innerHeight - 16 : scroll > bounds.height / 2) return null;
  if (crop.bottom <= top + 4 || crop.top >= innerHeight - 6 || card.right <= bounds.left || card.left >= bounds.right) return null;

  const from = progress ?? (opening ? 0 : 1);
  const to = opening ? 1 : 0;
  const duration = (opening ? 348 : 292) * Math.sqrt(Math.abs(to - from));
  if (duration < 10) return null;
  const style: KeyframeAnimationOptions = {
    duration, fill: "both", easing: opening ? "cubic-bezier(.24,.76,.24,1)" : "cubic-bezier(.24,.68,.24,1)",
  };
  const animations: Animation[] = [];
  const animate: Animate = (node, at, steps = 1) => {
    const frames = Array.from({ length: steps + 1 }, (_, i) => at(mix(from, to, i / steps)));
    const track = node.animate(frames, style);
    animations.push(track);
    return track;
  };

  base.dataset.revealed = "";
  layer.dataset.moving = "";
  const left = Math.max(0, card.left - bounds.left);
  const right = Math.min(bounds.width, card.right - bounds.left);
  const upper = Math.max(0, card.top - top);
  const lower = Math.min(bounds.height, card.bottom - top);
  const startZoom = Math.min(1, Math.max(.64, card.width / bounds.width, card.height / bounds.height));
  const geometry = (p: number) => {
    const x = left * (1 - p), y = upper * (1 - p);
    const sx = mix((right - left) / bounds.width, 1, p);
    const sy = mix((lower - upper) / bounds.height, 1, p);
    const z = mix(startZoom, 1, p);
    return { x, y, sx, sy, z, dx: (1 - z) * (left + right) / 2, dy: (1 - z) * (upper + lower) / 2 };
  };

  // 外层移动裁切边界，正文抵消横纵方向的比例差，始终按目标宽度排版。
  const mask = animate(layer, p => {
    const { x, y, sx, sy } = geometry(p);
    return { transform: transform(x, y, sx, sy) };
  });
  animate(panel, p => {
    const { x, y, sx, sy, z, dx, dy } = geometry(p);
    return { transform: transform((dx - x) / sx, (dy - y + scroll * (sy - z)) / sy, z / sx, z / sy) };
  }, 32);
  const sheet = layer.querySelector<HTMLElement>(".page-surface")!;
  sheet.style.transform = `translateY(${scroll}px)`;
  animate(sheet, p => ({ opacity: range(p, 0, .18) }), 14);

  if (frame && dest?.width && poster) {
    const ready = !!frame.querySelector("iframe:not([inert])");
    const fit = fitWholeCover(ratio, dest.width / dest.height);
    const startWidth = Math.max(crop.width, crop.height * ratio);
    const endWidth = (fit ? Math.min : Math.max)(dest.width, dest.height * ratio);
    poster.toggleAttribute("data-fit", fit);
    const sourceImage = anchor.querySelector("img");
    if (sourceImage && poster.naturalWidth) animate(sourceImage, p => ({ opacity: 1 - range(p, 0, .09) }), 16);

    const imageBox = (p: number) => {
      const w = mix(crop.width, dest.width, p), h = mix(crop.height, dest.height, p);
      return { w, h, rx: w / dest.width, ry: h / dest.height };
    };
    animate(frame, p => {
      const { z, dx, dy } = geometry(p);
      const { rx, ry } = imageBox(p);
      const x = (mix(crop.left, dest.left, p) - bounds.left - dx) / z - (dest.left - bounds.left);
      const y = (mix(crop.top, dest.top, p) - top - dy) / z - (dest.top - top);
      return { transform: transform(x, y, rx / z, ry / z) };
    }, 20);
    // 封面从卡片当前的裁切焦点和悬停比例出发，真实演示保持固有画幅。
    animate(poster, p => {
      const { w, h, rx, ry } = imageBox(p);
      const width = mix(startWidth * zoom, endWidth, p);
      const x = mix((crop.width - startWidth) * focus + startWidth * (1 - zoom) * .5,
        (dest.width - endWidth) * (fit ? .5 : focus), p) / rx;
      const y = mix((crop.height - startWidth * zoom / ratio) * .5,
        (dest.height - endWidth / ratio) * (fit ? .12 : .5), p) / ry;
      const cover = fit ? 1 - range(p, .52, .79) : 1 - range(p, .13, .32);
      return {
        transform: transform(x, y, width / w, width / ratio / h),
        ...(ready ? { opacity: 1, maskPosition: `0% ${cover * 100}%` } : {}),
      };
    }, 24);
    const camera = frame.querySelector(".stage-camera");
    if (camera) animate(camera, p => {
      const { rx, ry } = imageBox(p);
      const s = Math.max(rx, ry);
      return { transform: `scale(${s / rx},${s / ry})`, ...(ready && fit ? { opacity: range(p, .57, .73) } : {}) };
    }, 24);
  }

  const head = layer.querySelector(".detail-head");
  if (head) animate(head, p => {
    const { x, y, z, dx, dy } = geometry(p);
    return { opacity: range(p, .31, .87), transform: transform(Math.max(0, x - dx) / z, Math.max(0, y - dy) / z) };
  }, 14);
  for (const node of layer.querySelectorAll(".detail-content, .stage-tools-slot, .locate-note, .timeline, .player-bar, .gallery-stage")) {
    animate(node, p => ({ opacity: range(p, .18, .79), transform: `translateY(${(1 - p) * 10}px)` }), 9);
  }
  animateTopbar(animate, opening);

  // 所有轨道共用起点，后台标签恢复时文档时间可能还停在上一帧。
  const epoch = Math.max(Number(document.timeline.currentTime), performance.now() - 6);
  for (const track of animations) track.startTime = epoch;
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => {
    controller.abort();
    for (const track of animations) track.cancel();
    sheet.style.removeProperty("transform");
    delete base.dataset.revealed;
    delete layer.dataset.moving;
  };
  const end = () => {
    cancel();
    finished();
  };
  window.addEventListener("resize", end, { signal });
  window.addEventListener("pointerdown", event => {
    if (event.target instanceof Element && event.target.closest(".sidebar-toggle, .theme-control")) end();
  }, { capture: true, signal });
  reduced.addEventListener("change", end, { signal });
  document.addEventListener("visibilitychange", end, { signal });
  window.addEventListener("scroll", () => {
    if (Math.abs(window.scrollY - startScroll) > 1) end();
  }, { signal, passive: true });
  mask.addEventListener("finish", end, { signal });
  return { anchor, progress: () => mix(from, to, mask.effect?.getComputedTiming().progress ?? 0), cancel };
}
