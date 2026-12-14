import { flushSync } from "react-dom";
import { KINDS, type Kind } from "./types";
import type { Route } from "./router";

function detail(route: Route) {
  return route.segs.length === 2 && KINDS.includes(route.segs[0] as Kind);
}

function visible(node?: HTMLElement | null) {
  if (!node) return false;
  const rect = node.getBoundingClientRect();
  return rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
}

function card(path: string) {
  const links = document.querySelectorAll<HTMLAnchorElement>("a.card, a.kind-cover-link");
  const match = [...links].filter(a => a.hash.split("?")[0] === "#" + path && visible(a));
  const link = match.find(a => a === document.activeElement) ?? match[0];
  return link?.querySelector<HTMLElement>(".card-cover:has(img), :scope > img");
}

function stage() {
  return document.querySelector<HTMLElement>(".detail-stage :is(.demo-frame, .player-screen, .material-frame, .gallery li:first-child > :first-child)");
}

let active: ViewTransition | undefined;

export function changePage(from: Route, to: Route, commit: () => void) {
  const root = document.documentElement;
  const enter = !detail(from) && detail(to);
  const exit = detail(from) && !detail(to);
  const origin = history.state?.atlasList;
  if (enter && from.path === "/" + to.segs[0] && !origin) {
    const query = from.params.toString();
    const hash = "#" + from.path + (query ? "?" + query : "");
    history.replaceState({ ...history.state, atlasList: { hash } }, "");
  }
  if (!document.startViewTransition || root.dataset.themeTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    commit();
    return;
  }
  const returnToCards = exit && (to.path === "/" || to.path === "/favorites" || to.path === "/" + from.segs[0]);
  const source = enter ? card(to.path) : returnToCards ? stage() : null;
  const shared = visible(source);
  if (source && shared) source.style.viewTransitionName = "atlas-preview";
  root.dataset.pageTransition = shared ? enter ? "expand" : "return" : "fade";
  let target: HTMLElement | null | undefined;
  const transition = document.startViewTransition(() => {
    flushSync(commit);
    if (active !== transition || !shared) return;
    target = enter ? stage() : card(from.path);
    if (target && visible(target)) target.style.viewTransitionName = "atlas-preview";
  });
  active = transition;
  transition.ready.catch(error => {
    if (error.name !== "AbortError" && error.name !== "TimeoutError") throw error;
  });
  transition.finished.finally(() => {
    if (source) source.style.viewTransitionName = "";
    if (target) target.style.viewTransitionName = "";
    if (active !== transition) return;
    delete root.dataset.pageTransition;
    active = undefined;
  });
}
