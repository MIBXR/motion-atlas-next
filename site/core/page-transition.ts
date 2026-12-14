import { flushSync } from "react-dom";
import { KINDS, type Kind } from "./types";
import type { Route } from "./router";

function detail(route: Route) {
  return route.segs.length === 2 && KINDS.includes(route.segs[0] as Kind);
}

function card(path: string) {
  const links = document.querySelectorAll<HTMLAnchorElement>("a.card, a.kind-cover-link");
  const match = [...links].filter(a => a.hash.split("?")[0] === "#" + path);
  const link = match.length < 2 ? match[0] :
    match.find(a => a === document.activeElement) ?? match.find(a => visible(a.getBoundingClientRect())) ?? match[0];
  return link?.querySelector<HTMLImageElement>("img");
}

function stage() {
  return document.querySelector<HTMLElement>(".detail-stage :is(.demo-frame, .player-screen, .material-frame, .gallery li:first-child > :first-child)");
}

function visible(rect: DOMRect) {
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
}

// 对原图做等比缩放，裁切窗口按卡片和舞台各自的宽高比计算。
function crop(photo: Pick<HTMLImageElement, "naturalWidth" | "naturalHeight">, rect: DOMRect, align: number) {
  const scale = Math.max(rect.width / photo.naturalWidth, rect.height / photo.naturalHeight);
  const dx = photo.naturalWidth - rect.width / scale;
  const dy = photo.naturalHeight - rect.height / scale;
  const x = rect.left - dx * align * scale;
  const y = rect.top - dy * scale / 2;
  return {
    transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
    clipPath: `inset(${dy / 2}px ${dx * (1 - align)}px ${dy / 2}px ${dx * align}px round ${16 / scale}px)`,
  };
}

let previous: { path: string; url: string; align: number; naturalWidth: number; naturalHeight: number; rect: DOMRect } | undefined;
let cancel: (() => void) | undefined;

export function cancelPageChange() { cancel?.(); }

export function changePage(from: Route, to: Route, commit: () => void) {
  cancelPageChange();
  const root = document.documentElement;
  const enter = !detail(from) && detail(to);
  const exit = detail(from) && !detail(to);
  const origin = history.state?.atlasList;
  if (enter && from.path === "/" + to.segs[0] && !origin) {
    const query = from.params.toString();
    const hash = "#" + from.path + (query ? "?" + query : "");
    history.replaceState({ ...history.state, atlasList: { hash } }, "");
  }
  const main = document.querySelector<HTMLElement>(".shell > .main");
  if (!main || root.dataset.themeTransition || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    commit();
    return;
  }

  const returning = exit && (to.path === "/" || to.path === "/favorites" || to.path === "/" + from.segs[0]);
  const thumb = enter ? card(to.path) : null;
  const source = thumb?.parentElement ?? (returning ? stage() : null);
  const start = source?.getBoundingClientRect();
  const photo = new Image();
  const cover = source?.closest<HTMLElement>(".detail-stage")?.style;
  const originCard = returning && previous?.path === from.path ? previous : undefined;
  const url = thumb?.currentSrc || cover?.getPropertyValue("--stage-preview").match(/^url\("(.*)"\)$/)?.[1] || originCard?.url;
  if (url) photo.src = url;
  const position = thumb?.style.objectPosition || cover?.getPropertyValue("--stage-position");
  const align = position ? parseFloat(position) / 100 : originCard?.align ?? .5;
  if (start && thumb?.naturalWidth && url) {
    previous = { path: to.path, url, align, rect: start, naturalWidth: thumb.naturalWidth, naturalHeight: thumb.naturalHeight };
  }
  const size = previous && previous.url === url ? previous : photo;
  const animatePhoto = start && visible(start) && size.naturalWidth > 0;
  const events = new AbortController();
  let target: HTMLElement | null | undefined;
  let observer: ResizeObserver | undefined;
  let timer: number;
  let movement: Animation | undefined;
  let fade = main.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 100, fill: "forwards" });

  function finish() {
    if (events.signal.aborted) return;
    clearTimeout(timer);
    events.abort();
    observer?.disconnect();
    movement?.cancel();
    fade.cancel();
    photo.remove();
    if (target) delete target.dataset.arriving;
    cancel = undefined;
  }
  cancel = finish;

  if (animatePhoto) {
    const bounds = main.getBoundingClientRect();
    const width = bounds.width * (bounds.width > 1030 ? .54 : .93);
    const toward = originCard ? originCard.rect :
      new DOMRect(bounds.left + (bounds.width > 1030 ? 32 : (bounds.width - width) / 2), innerHeight * .32, width, innerHeight * .65);
    const midway = new DOMRect(start.x + (toward.x - start.x) * .58, start.y + (toward.y - start.y) * .58,
      start.width + (toward.width - start.width) * .58, start.height + (toward.height - start.height) * .58);
    photo.className = "preview-flight";
    photo.alt = "";
    document.body.append(photo);
    movement = photo.animate([crop(size, start, align), crop(size, midway, align)],
      { duration: 390, easing: "cubic-bezier(.22,.45,.45,1)", fill: "both" });
  }

  // 先让浏览器提交卡片动画，再挂载新页面。尺寸由布局完成后的回调读取。
  timer = window.setTimeout(() => {
    flushSync(commit);
    fade.cancel();
    fade = main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
    if (!animatePhoto) {
      fade.onfinish = finish;
      return;
    }
    target = enter ? stage() : card(from.path)?.parentElement;
    if (!target) { fade.onfinish = finish; photo.remove(); return; }
    target.dataset.arriving = "";
    const { signal } = events;
    window.addEventListener("resize", finish, { signal });
    window.addEventListener("wheel", finish, { signal, passive: true });
    window.addEventListener("touchmove", finish, { signal, passive: true });
    observer = new ResizeObserver(() => {
      observer?.disconnect();
      if (!target || signal.aborted) return;
      const end = target.getBoundingClientRect();
      if (!visible(end)) { finish(); return; }
      const current = getComputedStyle(photo);
      const first = { transform: current.transform, clipPath: current.clipPath };
      movement?.cancel();
      movement = photo.animate([first, crop(size, end, align)],
        { duration: enter ? 235 : 210, easing: "cubic-bezier(.24,.62,.24,1)", fill: "forwards" });
      movement.onfinish = () => {
        if (!target || signal.aborted) return;
        delete target.dataset.arriving;
        // 仍在加载时，舞台上的同一张图接手进度展示。已就绪时直接淡入实时画面。
        const loading = target.querySelector(".demo-load-notice:not([data-leaving]), .stage-load-overlay[data-cover]:not([data-leaving])");
        if (loading && target.closest<HTMLElement>(".detail-stage")?.style.getPropertyValue("--stage-preview")) {
          finish();
        } else {
          photo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).onfinish = finish;
        }
      };
    });
    observer.observe(target);
  }, animatePhoto ? 32 : 85);
}
