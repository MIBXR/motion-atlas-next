import { createPagePreview } from "../ui/page-preview";
import { KINDS, type AtlasConfig, type Kind } from "./types";
import type { Route } from "./router";
import { getFavorites } from "./store";

function detail(route: Route) {
  return route.segs.length === 2 && KINDS.includes(route.segs[0] as Kind);
}

function card(path: string, list?: HTMLElement) {
  const links = (list ?? document).querySelectorAll<HTMLAnchorElement>("a.card, a.kind-cover-link");
  const match = [...links].filter(a => a.hash.split("?")[0] === "#" + path && (list || !a.closest("[hidden], [inert]")));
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
function crop(photo: Pick<HTMLCanvasElement, "width" | "height">, rect: DOMRect, align: number) {
  const scale = Math.max(rect.width / photo.width, rect.height / photo.height);
  const dx = photo.width - rect.width / scale;
  const dy = photo.height - rect.height / scale;
  const x = rect.left - dx * align * scale;
  const y = rect.top - dy * scale / 2;
  return {
    transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
    clipPath: `inset(${dy / 2}px ${dx * (1 - align)}px ${dy / 2}px ${dx * align}px round ${16 / scale}px)`,
  };
}

type Workspace = HTMLElement & { startViewTransition?: (update: () => void) => ViewTransition };

// 只截取顶栏下方的可见工作区。局部滚动与文档滚动使用同一偏移，吸顶元素保持原位。
function crossfade(main: Workspace, update: () => void, complete: () => void) {
  const scoped = typeof main.startViewTransition === "function";
  if (!scoped && !document.startViewTransition) { update(); return; }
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
    delete root.dataset.workspaceTransition;
    shell.style.removeProperty("min-height");
    if (top !== window.scrollY) window.scrollTo({ top, behavior: "instant" });
  };
  swap.ready.catch(error => {
    if (error.name !== "AbortError" && error.name !== "TimeoutError") throw error;
  });
  swap.finished.then(() => {
    if (stopped) return;
    release();
    complete();
  });
  return () => { stopped = true; swap.skipTransition(); release(); };
}

type Origin = {
  path: string;
  source: string;
  rect: DOMRect;
  scroll: number;
  width: number;
  height: number;
  favorite: boolean;
  url: string;
  align: number;
  cover: HTMLCanvasElement;
};

// 直接复制已解码的画面，强制刷新或禁用缓存时也能在首帧使用。
function copyCover(thumb: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.className = "preview-flight";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = thumb.naturalWidth;
  canvas.height = thumb.naturalHeight;
  canvas.getContext("2d")!.drawImage(thumb, 0, 0);
  return canvas;
}

let config: AtlasConfig;
let clicked: HTMLAnchorElement | null = null;
let previous: Origin | undefined;
let keyboardPath: string | undefined;
let cancel: (() => void) | undefined;
let onLayout: (() => void) | undefined;

export function initPageTransitions(atlas: AtlasConfig) {
  config = atlas;
  document.addEventListener("click", event => {
    clicked = event.defaultPrevented || event.button || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey
      ? null : (event.target as Element).closest<HTMLAnchorElement>("a.card, a.kind-cover-link");
  });
}

export function pagePositioned() {
  const settle = onLayout;
  onLayout = undefined;
  settle?.();
}

export function cancelPageChange() { cancel?.(); }

// 返回时让保留的列表在原滚动位置直接接管工作区，挂载完成后再恢复文档滚动。
function resumeList(main: HTMLElement, slot: HTMLElement) {
  const shell = main.parentElement!;
  const y = history.state?.atlasScroll ?? 0;
  const offset = scrollY;
  if (slot.scrollTop !== y) slot.scrollTop = y;
  shell.style.minHeight = `${Math.max(offset, y) + innerHeight}px`;
  slot.dataset.resuming = "";
  if (offset) slot.style.top = `${offset}px`;
  return {
    element: slot,
    stage: null,
    dispose() {
      delete slot.dataset.resuming;
      slot.style.removeProperty("top");
      shell.style.removeProperty("min-height");
    },
  };
}

function frames(size: Origin, start: DOMRect, estimate: DOMRect, end = estimate, since = 0) {
  return Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    const u = Math.max(0, (t - since) / (1 - since));
    const correction = u * u * (3 - 2 * u);
    const coordinate = (key: "x" | "y" | "width" | "height") =>
      start[key] + (estimate[key] - start[key]) * t + (end[key] - estimate[key]) * correction;
    return crop(size.cover, new DOMRect(coordinate("x"), coordinate("y"), coordinate("width"), coordinate("height")), size.align);
  });
}

export function changePage(from: Route, to: Route, commit: () => void) {
  cancelPageChange();
  const enter = !detail(from) && detail(to);
  const exit = detail(from) && !detail(to);
  const link = clicked?.hash.split("?")[0] === "#" + to.path ? clicked : null;
  clicked = null;
  if (enter) keyboardPath = link?.matches(":focus-visible") || document.querySelector(".filter-matches a:focus-visible") ? to.path : undefined;
  const restoreFocus = exit && keyboardPath === from.path;
  const fromList = enter && from.path === "/" + to.segs[0];
  if (fromList && !history.state?.atlasList) {
    const query = from.params.toString();
    const hash = "#" + from.path + (query ? "?" + query : "");
    history.replaceState({ ...history.state, atlasList: { hash } }, "");
  }
  const main = document.querySelector<HTMLElement>(".shell > .main");
  if (!main || document.documentElement.dataset.themeTransition || document.hidden ||
    matchMedia("(prefers-reduced-motion: reduce)").matches) {
    previous = undefined;
    if (restoreFocus) onLayout = () => card(from.path)?.closest("a")?.focus({ preventScroll: true });
    commit();
    return;
  }

  const listing = to.segs.length === 1 && KINDS.includes(to.segs[0] as Kind);
  if (!detail(to) && !exit) {
    previous = undefined;
    const stop = crossfade(main, () => {
      onLayout = () => { if (main.hasAttribute("data-crossfade")) main.scrollTop = window.scrollY; };
      commit();
    }, () => { cancel = undefined; });
    if (stop) cancel = () => { stop(); onLayout = undefined; cancel = undefined; };
    return;
  }

  if (enter && link) history.replaceState({ ...history.state, atlasCard: true }, "");
  const sourceKey = from.path + "?" + from.params;
  const origin = exit && previous?.path === from.path && previous.source === to.path + "?" + to.params ? previous : undefined;
  const forward = enter && !!history.state?.atlasCard && previous?.path === to.path && previous.source === sourceKey;
  const thumb = enter && link ? link.querySelector<HTMLImageElement>("img") : forward ? card(to.path) : null;
  const source = thumb?.parentElement ?? (origin ? stage() : null);
  const start = source?.getBoundingClientRect();
  if (enter) {
    previous = start && thumb?.naturalWidth && thumb.currentSrc && visible(start) ? {
      path: to.path, source: sourceKey, width: main.clientWidth, height: innerHeight,
      favorite: from.path === "/favorites" || (from.path === "/" && !from.params.get("q") && !!link?.classList.contains("card")),
      rect: start, scroll: window.scrollY, url: thumb.currentSrc, align: parseFloat(thumb.style.objectPosition || "50%") / 100,
      cover: copyCover(thumb),
    } : undefined;
  } else if (!exit) previous = undefined;

  const slot = origin && listing ? main.querySelector<HTMLElement>(".list-slot[inert]") : null;
  const viewportWidth = main.clientWidth;
  const layer = slot ? resumeList(main, slot) : createPagePreview(to, main, config);
  const thumbnail = slot ? card(from.path, slot) : null;
  const savedCard = thumbnail?.parentElement;
  const estimate = enter ? layer.stage?.getBoundingClientRect() : !slot || savedCard ? origin?.rect : undefined;
  const image = enter ? previous : origin;
  const valid = image && image.width === viewportWidth && image.height === innerHeight &&
    (!origin?.favorite || getFavorites()[from.segs[0] as Kind].includes(from.segs[1]!));
  const flying = !!(valid && start && estimate && visible(start) && visible(estimate) && !document.querySelector('[role="dialog"]'));
  if (slot && savedCard && estimate && !visible(estimate)) {
    slot.scrollTop += estimate.top + estimate.height / 2 - innerHeight / 2;
  }
  const shift = exit ? -22 : 22;
  // 长列表样式计算可能跨帧，回程从图层实际提交的时刻起算。
  const startTime = slot ? performance.now() : document.timeline.currentTime;
  const arrival = layer.element.animate([
    { opacity: flying ? .18 : 0, transform: flying ? "none" : `translateX(${shift}px)` },
    { opacity: 1, transform: "none" },
  ], { duration: flying ? 120 : 170, easing: "cubic-bezier(.18,.65,.34,1)", fill: "both" });
  if (startTime != null) arrival.startTime = startTime;
  const outgoing = !flying && main.querySelector<HTMLElement>(":scope > .page, :scope > .list-slot:not([inert])");
  const departure = outgoing && outgoing.animate([{ transform: "none" }, { transform: `translateX(${-shift}px)` }],
    { duration: 170, easing: "ease-out", fill: "both" });

  if (departure && startTime != null) departure.startTime = startTime;
  const events = new AbortController();
  if (image && thumbnail?.complete && thumbnail.naturalWidth && thumbnail.currentSrc !== image.url) {
    image.url = thumbnail.currentSrc;
    image.cover = copyCover(thumbnail);
  }
  const photo = image?.cover;
  let movement: Animation | undefined;
  let target: HTMLElement | null | undefined;
  let handoff: Animation | undefined;
  let frame = 0;
  let disposed = false;
  let mounted = false;

  function removeLayer() {
    if (disposed) return;
    disposed = true;
    arrival.cancel();
    handoff?.cancel();
    if (departure) departure.cancel();
    layer.dispose();
  }

  function finish() {
    if (events.signal.aborted) return;
    events.abort();
    cancelAnimationFrame(frame);
    onLayout = undefined;
    removeLayer();
    movement?.cancel();
    photo?.getAnimations().forEach(animation => animation.cancel());
    photo?.remove();
    if (target) delete target.dataset.arriving;
    if (source) delete source.dataset.arriving;
    if (savedCard) delete savedCard.dataset.arriving;
    cancel = undefined;
  }
  cancel = finish;

  function reveal() {
    if (!target || !photo || events.signal.aborted) return;
    delete target.dataset.arriving;
    const loading = target.querySelector(".demo-load-notice:not([data-leaving]), .stage-load-overlay[data-cover]:not([data-leaving])");
    if (!enter || (loading && target.closest<HTMLElement>(".detail-stage")?.style.getPropertyValue("--stage-preview"))) {
      finish();
    } else {
      const fade = photo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
      fade.onfinish = fade.oncancel = finish;
    }
  }

  if (flying && photo) {
    document.body.append(photo);
    if (source) source.dataset.arriving = "";
    if (savedCard) savedCard.dataset.arriving = "";
    movement = photo.animate(frames(image, start, estimate),
      { duration: enter ? 380 : 340, easing: "cubic-bezier(.25,.4,.32,1)", fill: "both" });
    if (startTime != null) movement.startTime = startTime;
  }

  function attach() {
    // 详情初次排版时把暂存列表停在原视口，返回即可直接显示。
    if (fromList && image) {
      const list = main?.querySelector<HTMLElement>(".list-slot[inert]");
      if (list) list.scrollTop = image.scroll;
    }
    const { signal } = events;
    window.addEventListener("resize", finish, { signal });
    window.addEventListener("wheel", finish, { signal, passive: true });
    window.addEventListener("touchmove", finish, { signal, passive: true });
    if (slot) removeLayer();
    else {
      handoff = layer.element.animate([{ opacity: getComputedStyle(layer.element).opacity }, { opacity: 0 }],
        { duration: 115, easing: "ease-out", fill: "both" });
      handoff.onfinish = handoff.oncancel = movement ? removeLayer : finish;
    }
    target = enter ? stage() : card(from.path)?.parentElement;
    if (target && (origin || restoreFocus)) {
      if (!visible(target.getBoundingClientRect())) target.scrollIntoView({ block: "center", behavior: "instant" });
      if (restoreFocus) target.closest("a")?.focus({ preventScroll: true });
    }
    if (!movement || !flying) { if (slot) finish(); return; }
    const end = target?.getBoundingClientRect();
    if (!target || !end || !visible(end)) { finish(); return; }
    target.dataset.arriving = "";
    const effect = movement.effect as KeyframeEffect;
    const progress = effect.getComputedTiming().progress ?? 0;
    if (progress >= 1 || movement.playState === "idle") { reveal(); return; }
    if (Math.max(Math.abs(estimate.x - end.x), Math.abs(estimate.y - end.y),
      Math.abs(estimate.width - end.width), Math.abs(estimate.height - end.height)) > 1) {
      effect.setKeyframes(frames(image, start, estimate, end, progress));
    }
    movement.onfinish = reveal;
    movement.oncancel = finish;
  }

  // 先提交轻量图层，让实际页面的挂载与已经开始的动画并行。
  const mount = () => {
    if (mounted || events.signal.aborted) return;
    mounted = true;
    onLayout = attach;
    commit();
  };
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    finish();
    if (!mounted) commit();
  }, { signal: events.signal });
  if (slot) arrival.onfinish = arrival.oncancel = mount;
  else frame = requestAnimationFrame(() => { frame = requestAnimationFrame(mount); });
}
