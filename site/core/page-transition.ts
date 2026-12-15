import { KINDS, type Kind } from "./types";
import type { Route } from "./router";

function detail(route: Route) {
  return route.segs.length === 2 && KINDS.includes(route.segs[0] as Kind);
}

function visible(rect: DOMRect) {
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
}

function key(route: Route) {
  return route.path + "?" + route.params;
}

type Origin = {
  route: Route;
  detail: string;
  scroll: number;
  keyboard: boolean;
  link: HTMLAnchorElement;
  image: HTMLImageElement;
};

let clicked: HTMLAnchorElement | null = null;
let origin: Origin | undefined;
let keyboardPath: string | undefined;
let onLayout: (() => void) | undefined;
let active: { cancel: () => void; drive: (back?: () => void) => void } | undefined;
let pageSlide: Animation | undefined;

export function initPageTransitions() {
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

export function cancelPageChange() {
  onLayout = undefined;
  active?.cancel();
  pageSlide?.cancel();
  pageSlide = undefined;
}

function slide(back: boolean) {
  const page = document.querySelector<HTMLElement>(".main > .page, .main > .list-slot:not([inert])");
  if (!page) return;
  pageSlide = page.animate([{ transform: `translateX(${back ? -16 : 16}px)`, opacity: .85 }, { transform: "none", opacity: 1 }],
    { duration: 170, easing: "ease-out" });
}

const duration = 460;

function reveal(source: Origin, goBack?: () => void) {
  const { image, link } = source;
  const page = document.querySelector<HTMLElement>(".detail-page");
  const sheet = page?.querySelector<HTMLElement>(".detail-sheet");
  const slot = link.closest<HTMLElement>(".list-slot[inert]");
  const stage = page?.querySelector<HTMLElement>(".detail-stage :is(.demo-frame, .player-screen, .material-frame, .gallery li:first-child > :first-child)");
  if (!page || !sheet || !slot || !stage || !link.isConnected || !image.naturalWidth) return false;

  slot.style.top = `${scrollY}px`;
  slot.scrollTop = source.scroll;
  const start = image.parentElement!.getBoundingClientRect();
  const end = stage.getBoundingClientRect();
  if (!visible(start) || !visible(end)) {
    slot.style.removeProperty("top");
    return false;
  }

  const cover = document.createElement("canvas");
  cover.className = "preview-flight";
  cover.setAttribute("aria-hidden", "true");
  cover.width = image.naturalWidth;
  cover.height = image.naturalHeight;
  cover.getContext("2d")!.drawImage(image, 0, 0);
  const align = parseFloat(image.style.objectPosition || "50%") / 100;
  page.dataset.revealing = "";
  slot.dataset.underlay = "";
  const bounds = sheet.getBoundingClientRect();
  const top = document.querySelector(".topbar")!.getBoundingClientRect().bottom;
  const viewport = new DOMRect(bounds.left, top, bounds.width, innerHeight - top);
  const initialScale = Math.max(start.width / end.width, start.height / end.height);

  const pageFrames: Keyframe[] = [];
  const imageFrames: Keyframe[] = [];
  // 同一进度下，舞台中心与封面中心重合，裁切边界从卡片向工作区四边扩展。
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const lerp = (a: number, b: number) => a + (b - a) * t;
    const media = new DOMRect(lerp(start.x, end.x), lerp(start.y, end.y), lerp(start.width, end.width), lerp(start.height, end.height));
    const scale = lerp(initialScale, 1);
    // 封面在舞台内部保持原图比例，首帧与原卡片的裁切和对齐方式一致。
    const zoom = Math.max(media.width / cover.width, media.height / cover.height) / scale;
    const left = (end.width - media.width / scale) / 2 + (media.width / scale - cover.width * zoom) * align;
    const above = (end.height - cover.height * zoom) / 2;
    imageFrames.push({
      transform: `translate3d(${left}px, ${above}px, 0) scale(${zoom})`,
      opacity: t < .95 ? 1 : t === .95 ? .8 : 0,
    });
    const x = media.x + media.width / 2 - bounds.x - (end.x + end.width / 2 - bounds.x) * scale;
    const y = media.y + media.height / 2 - bounds.y - (end.y + end.height / 2 - bounds.y) * scale;
    const inset = (a: number, b: number, offset: number) => (lerp(a, b) - offset) / scale;
    const clip = [
      inset(start.top, viewport.top, bounds.y + y),
      bounds.width - inset(start.right, viewport.right, bounds.x + x),
      bounds.height - inset(start.bottom, viewport.bottom, bounds.y + y),
      inset(start.left, viewport.left, bounds.x + x),
    ];
    pageFrames.push({
      transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
      clipPath: `inset(${clip.map(n => n + "px").join(" ")} round ${16 * (1 - t) / scale}px)`,
    });
  }

  // 封面是舞台的一部分，与标题、正文共用同一个几何变换。
  stage.append(cover);
  const options: KeyframeAnimationOptions = { duration, easing: "cubic-bezier(.2,.66,.28,1)", fill: "both" };
  const layer = sheet.animate(pageFrames, options);
  const tracks = [
    layer,
    cover.animate(imageFrames, options),
  ];
  for (const tool of document.querySelectorAll<HTMLElement>("[data-detail-transition]")) {
    tracks.push(tool.animate([{ opacity: 0 }, { opacity: 1 }], options));
  }

  let back: (() => void) | undefined;
  let firstFrame = 0;
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => {
    controller.abort();
    cancelAnimationFrame(firstFrame);
    active = undefined;
    for (const animation of tracks) animation.cancel();
    delete page.dataset.revealing;
    delete slot.dataset.underlay;
    slot.inert = true;
    slot.setAttribute("aria-hidden", "true");
    slot.style.removeProperty("top");
    cover.remove();
  };
  function settle() {
    if (signal.aborted) return;
    cancel();
    if (back) {
      if (history.state?.atlasScroll !== source.scroll) {
        history.replaceState({ ...history.state, atlasScroll: source.scroll }, "");
      }
      onLayout = () => { if (source.keyboard) link.focus({ preventScroll: true }); };
      back();
    }
  }

  // 进退共用同一组动画。反向时沿用当前位置，直到回到起点才释放详情与播放器。
  function drive(leave?: () => void) {
    const reverse = !!back !== !!leave;
    back = leave;
    slot!.inert = !leave;
    if (leave) slot!.removeAttribute("aria-hidden");
    else slot!.setAttribute("aria-hidden", "true");
    if (active) {
      if (reverse && firstFrame) { settle(); return; }
      if (reverse) {
        // 同帧反转时 reverse() 会把尚在起点的动画跳到另一端。
        const position = Number(layer.currentTime);
        for (const animation of tracks) {
          if (position <= 0 || position >= duration) animation.updatePlaybackRate(leave ? -1 : 1);
          else animation.reverse();
        }
      }
      return;
    }
    for (const animation of tracks) {
      animation.pause();
      animation.currentTime = leave ? duration : 0;
    }
    firstFrame = requestAnimationFrame(now => {
      firstFrame = 0;
      for (const animation of tracks) {
        animation.playbackRate = leave ? -1 : 1;
        animation.startTime = leave ? now + duration : now;
      }
    });
  }
  layer.onfinish = () => {
    if (!layer.pending && layer.playState === "finished" && (layer.playbackRate < 0) === !!back) settle();
  };
  window.addEventListener("wheel", settle, { signal, passive: true });
  window.addEventListener("touchmove", settle, { signal, passive: true });
  window.addEventListener("resize", settle, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) settle(); }, { signal });
  drive(goBack);
  active = { drive, cancel };
  return true;
}

export function changePage(from: Route, to: Route, commit: () => void) {
  const link = clicked?.hash.split("?")[0] === "#" + to.path ? clicked : null;
  clicked = null;
  const beneath = link?.closest(".list-slot[data-underlay]") ? origin : undefined;
  const source = beneath?.route ?? from;
  const enter = !detail(source) && detail(to);
  const exit = detail(from) && !detail(to);
  const returning = exit && origin?.detail === from.path && key(origin.route) === key(to);
  const reduced = document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (enter && source.path === "/" + to.segs[0] && !history.state?.atlasList) {
    const hash = "#" + source.path + (source.params.size ? "?" + source.params : "");
    history.replaceState({ ...history.state, atlasList: { hash }, atlasCard: !!link }, "");
  }
  if (!reduced && active && (returning || to.path === from.path)) {
    active.drive(returning ? commit : undefined);
    if (!returning) commit();
    return;
  }
  if (from.path === to.path) { commit(); return; }
  cancelPageChange();
  if (enter) {
    keyboardPath = link?.matches(":focus-visible") || document.querySelector(".filter-matches a:focus-visible") ? to.path : undefined;
    const anchor = link ?? (history.state?.atlasCard && origin && key(origin.route) === key(source) ? origin?.link : null);
    const image = anchor?.querySelector<HTMLImageElement>("img");
    const rect = image?.parentElement?.getBoundingClientRect();
    origin = anchor && image && rect && (beneath || visible(rect)) && !document.querySelector('[role="dialog"]')
      ? { link: anchor, image, route: source, detail: to.path, scroll: beneath?.scroll ?? scrollY, keyboard: anchor.matches(":focus-visible") } : undefined;
  }

  if (!reduced && returning && origin && reveal(origin, commit)) return;
  if (detail(to) || exit) {
    onLayout = () => {
      if (exit && (returning || keyboardPath === from.path)) {
        const target = returning ? origin?.link : document.querySelector<HTMLAnchorElement>(`.list-slot a.card[href^="#${CSS.escape(from.path)}"]`);
        if (target?.isConnected) {
          if (!visible(target.getBoundingClientRect())) target.scrollIntoView({ block: "center", behavior: "instant" });
          if (keyboardPath === from.path) target.focus({ preventScroll: true });
        }
      }
      if (reduced) return;
      if (enter && origin && reveal(origin)) return;
      slide(exit);
    };
  }
  if (!enter && !returning) origin = undefined;
  commit();
}
