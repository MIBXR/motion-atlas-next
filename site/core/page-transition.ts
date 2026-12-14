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

function stageEstimate(main: HTMLElement, to: Route) {
  const bounds = main.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(main.querySelector(":scope > .page, :scope > .list-slot:not([inert]) > .page")!).paddingLeft);
  const available = bounds.width - pad * 2;
  const stacked = bounds.width <= 980;
  const width = stacked ? available : Math.min((available - 24) * 1.45 / 2.45, available - 404);
  const timeline = document.documentElement.dataset.lib === "motion" && to.segs[0] !== "materials";
  const top = timeline ? 200 : to.segs[0] === "cases" ? 250 : 320;
  const height = timeline ? width * 9 / 16 : stacked ? innerHeight * .66 : Math.max(420, innerHeight - 230);
  return new DOMRect(bounds.left + pad, top + (bounds.width <= 600 ? 84 : 0), width, height);
}

let previous: { path: string; source: string; keyboard: boolean; url: string; align: number; naturalWidth: number; naturalHeight: number; rect: DOMRect } | undefined;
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
      url, align, rect: start, naturalWidth: thumb.naturalWidth, naturalHeight: thumb.naturalHeight,
    };
  }
  const size = previous && previous.url === url ? previous : photo;
  const destination = originCard?.rect ?? (thumb ? stageEstimate(main, to) : null);
  const animatePhoto = start && destination && visible(start) && size.naturalWidth > 0 && !document.querySelector('[role="dialog"]');
  const events = new AbortController();
  let target: HTMLElement | null | undefined;
  let timer: number;
  let movement: Animation | undefined;
  let fade = main.animate([{ opacity: 1 }, { opacity: 0 }], { duration: animatePhoto ? 250 : 100, fill: "forwards" });

  function finish() {
    if (events.signal.aborted) return;
    clearTimeout(timer);
    events.abort();
    onLayout = undefined;
    movement?.cancel();
    fade.cancel();
    photo.remove();
    if (source) delete source.dataset.arriving;
    if (target) delete target.dataset.arriving;
    cancel = undefined;
  }
  cancel = finish;

  // 保持整段动画的时间轴。实测落点只修正后续轨迹，校正量在两端的速度均为零。
  function trajectory(end: DOMRect, since = 0) {
    return Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const u = Math.max(0, (t - since) / (1 - since));
      const correction = u * u * (3 - 2 * u);
      const coordinate = (key: "x" | "y" | "width" | "height") =>
        start![key] + (destination![key] - start![key]) * t + (end[key] - destination![key]) * correction;
      const rect = new DOMRect(coordinate("x"), coordinate("y"), coordinate("width"), coordinate("height"));
      return crop(size, rect, align);
    });
  }

  if (animatePhoto) {
    photo.className = "preview-flight";
    photo.alt = "";
    document.body.append(photo);
    if (thumb && source) source.dataset.arriving = "";
    movement = photo.animate(trajectory(destination),
      { duration: enter ? 425 : 380, easing: "cubic-bezier(.22,.42,.34,1)", fill: "both" });
  }

  function reveal() {
    if (events.signal.aborted || !target) return;
    delete target.dataset.arriving;
    // 仍在加载时由舞台上的同一张图接手进度展示，已就绪则一次淡入实时画面。
    const loading = target.querySelector(".demo-load-notice:not([data-leaving]), .stage-load-overlay[data-cover]:not([data-leaving])");
    if (!enter || (loading && target.closest<HTMLElement>(".detail-stage")?.style.getPropertyValue("--stage-preview"))) {
      finish();
    } else {
      photo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).onfinish = finish;
    }
  }

  timer = window.setTimeout(() => {
    onLayout = () => {
      fade.cancel();
      fade = main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
      if (!movement) { fade.onfinish = finish; return; }
      target = enter ? stage() : card(from.path)?.parentElement;
      if (target && originCard?.source === to.path + "?" + to.params) {
        if (!visible(target.getBoundingClientRect())) target.scrollIntoView({ block: "center", behavior: "instant" });
        if (originCard.keyboard) target.closest("a")?.focus({ preventScroll: true });
      }
      const end = target?.getBoundingClientRect();
      if (!target || !end || !visible(end)) {
        photo.remove();
        fade.onfinish = finish;
        return;
      }
      target.dataset.arriving = "";
      const effect = movement.effect as KeyframeEffect;
      const elapsed = effect.getComputedTiming().progress ?? 0;
      if (elapsed >= 1) { reveal(); return; }
      if (destination && (end.x !== destination.x || end.y !== destination.y ||
        end.width !== destination.width || end.height !== destination.height)) {
        effect.setKeyframes(trajectory(end, elapsed));
      }
      movement.onfinish = reveal;
      const { signal } = events;
      window.addEventListener("resize", finish, { signal });
      window.addEventListener("wheel", finish, { signal, passive: true });
      window.addEventListener("touchmove", finish, { signal, passive: true });
    };
    commit();
  }, animatePhoto ? 32 : 85);
}
