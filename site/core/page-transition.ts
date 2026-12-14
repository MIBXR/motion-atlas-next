import { KINDS, type Kind } from "./types";
import type { Route } from "./router";

function detail(route: Route) {
  return route.segs.length === 2 && KINDS.includes(route.segs[0] as Kind);
}

function card(path: string) {
  const links = document.querySelectorAll<HTMLAnchorElement>("a.card, a.kind-cover-link");
  const match = [...links].filter(a => a.hash.split("?")[0] === "#" + path && !a.closest("[hidden], [inert]"));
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

type Workspace = HTMLElement & { startViewTransition?: (update: () => void) => ViewTransition };

// 只截取顶栏下方的可见工作区。局部滚动与文档滚动使用同一偏移，吸顶元素保持原位。
function crossfade(main: Workspace, update: () => void, ready: () => void, complete: () => void) {
  const scoped = typeof main.startViewTransition === "function";
  if (!scoped && !document.startViewTransition) { update(); ready(); return; }
  const shell = main.parentElement!;
  const bounds = main.getBoundingClientRect();
  const y = window.scrollY;
  const destination = history.state?.atlasScroll ?? 0;
  shell.style.minHeight = `${Math.max(y, destination) + innerHeight}px`;
  main.style.left = `${bounds.left}px`;
  main.style.width = `${bounds.width}px`;
  main.dataset.crossfade = "";
  main.scrollTop = y;

  const root = document.documentElement;
  if (!scoped) root.dataset.workspaceTransition = "";
  let stopped = false;
  const swap = scoped ? main.startViewTransition!(update) : document.startViewTransition(async () => {
    update();
    await Promise.resolve();
    if (!stopped) main.scrollTop = destination;
  });
  const release = () => {
    if (!main.hasAttribute("data-crossfade")) return;
    const top = main.scrollTop;
    delete main.dataset.crossfade;
    main.style.removeProperty("left");
    main.style.removeProperty("width");
    root.style.removeProperty("--departure-clip");
    delete root.dataset.workspaceTransition;
    shell.style.removeProperty("min-height");
    if (top !== window.scrollY) window.scrollTo({ top, behavior: "instant" });
  };
  swap.ready.then(ready, error => {
    if (error.name !== "AbortError" && error.name !== "TimeoutError") throw error;
    if (!stopped) ready();
  });
  swap.finished.then(() => {
    if (stopped) return;
    release();
    complete();
  });
  return () => { stopped = true; swap.skipTransition(); release(); };
}

let previous: { path: string; source: string; keyboard: boolean; url: string; align: number; naturalWidth: number; naturalHeight: number } | undefined;
let cancel: (() => void) | undefined;
let onLayout: (() => void) | undefined;

export function pagePositioned() {
  const settle = onLayout;
  onLayout = undefined;
  settle?.();
}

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
    previous = {
      path: to.path, source: from.path + "?" + from.params, keyboard: !!thumb.closest("a:focus-visible") || !!document.querySelector(".filter-matches a:focus-visible"),
      url, align, naturalWidth: thumb.naturalWidth, naturalHeight: thumb.naturalHeight,
    };
  }
  const size = previous && previous.url === url ? previous : photo;
  const animatePhoto = start && visible(start) && size.naturalWidth > 0 && !document.querySelector('[role="dialog"]');
  const events = new AbortController();
  let target: HTMLElement | null | undefined;
  let end: DOMRect | undefined;
  let backgroundReady = false;
  let movement: Animation | undefined;
  let stopBlend: (() => void) | undefined;

  function finishPhoto() {
    photo.remove();
    movement?.cancel();
    movement = undefined;
    if (thumb) delete thumb.dataset.opening;
    if (target) delete target.dataset.arriving;
  }

  function finish() {
    if (events.signal.aborted) return;
    events.abort();
    onLayout = undefined;
    stopBlend?.();
    finishPhoto();
    cancel = undefined;
  }
  cancel = finish;

  function play() {
    if (!backgroundReady || !start || !end || !target || events.signal.aborted) return;
    // 仅在新背景已可见时让它接替出发区域，旧画面在此之前保持完整。
    if (main?.hasAttribute("data-crossfade")) {
      const bounds = main.getBoundingClientRect();
      const x = start.x - bounds.x;
      const y = start.y - bounds.y;
      const right = x + start.width;
      const bottom = y + start.height;
      root.style.setProperty("--departure-clip",
        `polygon(evenodd, 0 0,100% 0,100% 100%,0 100%,0 0,${x}px ${y}px,${right}px ${y}px,${right}px ${bottom}px,${x}px ${bottom}px,${x}px ${y}px)`);
    }
    target.dataset.arriving = "";
    const destination = end;
    const frames = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const value = (k: "x" | "y" | "width" | "height") => start[k] + (destination[k] - start[k]) * t;
      return crop(size, new DOMRect(value("x"), value("y"), value("width"), value("height")), align);
    });
    movement = photo.animate(frames, { duration: enter ? 370 : 330, easing: "cubic-bezier(.26,.32,.3,1)", fill: "both" });
    movement.onfinish = reveal;
  }

  function reveal() {
    if (events.signal.aborted || !target) return;
    delete target.dataset.arriving;
    const done = () => {
      if (events.signal.aborted) return;
      finishPhoto();
      if (!stopBlend) finish();
    };
    // 仍在加载时由舞台上的同一张图接手进度展示，已就绪则一次淡入实时画面。
    const loading = target.querySelector(".demo-load-notice:not([data-leaving]), .stage-load-overlay[data-cover]:not([data-leaving])");
    if (!enter || (loading && target.closest<HTMLElement>(".detail-stage")?.style.getPropertyValue("--stage-preview"))) {
      done();
    } else {
      photo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).onfinish = done;
    }
  }

  const update = () => {
    if (events.signal.aborted) return;
    onLayout = () => {
      const { signal } = events;
      window.addEventListener("resize", finish, { signal });
      window.addEventListener("wheel", finish, { signal, passive: true });
      window.addEventListener("touchmove", finish, { signal, passive: true });
      if (main.hasAttribute("data-crossfade")) main.scrollTop = window.scrollY;
      if (!animatePhoto) { if (!stopBlend) finish(); return; }
      target = enter ? stage() : card(from.path)?.parentElement;
      if (target && originCard?.source === to.path + "?" + to.params) {
        if (!visible(target.getBoundingClientRect())) target.scrollIntoView({ block: "center", behavior: "instant" });
        if (originCard.keyboard) target.closest("a")?.focus({ preventScroll: true });
      }
      end = target?.getBoundingClientRect();
      if (!end || !visible(end)) {
        finish();
        return;
      }
      play();
    };
    if (animatePhoto) {
      photo.className = "preview-flight";
      photo.alt = "";
      Object.assign(photo.style, crop(size, start, align));
      document.body.append(photo);
    }
    commit();
  };
  if (animatePhoto && thumb) thumb.dataset.opening = "";
  stopBlend = crossfade(main, update, () => {
    backgroundReady = true;
    play();
  }, () => {
    stopBlend = undefined;
    if (!movement) finish();
  });
}
