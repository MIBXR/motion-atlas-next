import { memo, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { PageRoute, useRoute, type Route } from "../core/router";
import { restoreOrTop } from "../core/scroll-guard";
import { KINDS, type Kind } from "../core/types";
import { DetailPhase } from "./StageCover";
import { animateCard, canAnimate, measureCard, type CardBounds, type CardMotion } from "./card-transition";
import "./page-transition.css";

interface Origin {
  anchor: HTMLAnchorElement;
  visit: number;
  source: Route;
  target: string;
  keyboard: boolean;
  y: number;
  bounds: CardBounds | null;
}

interface Scene {
  route: Route;
  origin?: Origin;
  detail?: Route;
  floating?: boolean;
}

type Renderer = (route: Route) => ReactNode;
const isDetail = ({ segs: [kind, id] }: Route) => !!id && KINDS.includes(kind as Kind);

const Page = memo(function Page({ route, render }: { route: Route; render: Renderer }) {
  return <PageRoute value={route}>{render(route)}</PageRoute>;
});

function navigateScene(prev: Scene, route: Route, picked: Origin | null): Scene {
  if (prev.route.path === route.path) return isDetail(route) ? { ...prev, route, detail: route } : { route };
  if (picked?.target === route.path && (picked.source.path === prev.route.path || picked.source === prev.origin?.source)) {
    return { route, origin: picked, detail: route, floating: !!picked.bounds };
  }
  // 只有同一次往返才能复用列表。同一个 URL 在不同历史记录中可以有不同排序、卡位和焦点。
  const origin = prev.origin;
  if (origin && history.state?.atlasVisit === origin.visit) {
    if (route.path === origin.target) {
      // 中途折返时详情仍在原处，可以连同它的阅读位置一起展开。
      const floating = canAnimate() && (!!prev.detail || !history.state?.atlasScroll);
      return { route, origin, detail: route, floating };
    }
    if (route.path === origin.source.path) {
      return { route, origin, detail: canAnimate() ? prev.detail : undefined };
    }
  }
  return { route, detail: isDetail(route) ? route : undefined };
}

function transferFocus(origin: Origin, page: HTMLElement | null, entering: boolean) {
  if (!origin.keyboard) {
    if (entering && origin.anchor === document.activeElement) page?.focus({ preventScroll: true });
    return;
  }
  const node = !entering && origin.anchor.isConnected ? origin.anchor : page?.querySelector("h1");
  if (!node) return;
  if (node.tagName === "H1") node.tabIndex = -1;
  node.focus({ preventScroll: true });
}

export function PageStack({ render }: { render: Renderer }) {
  const route = useRoute();
  const [scene, setScene] = useState<Scene>(() => ({ route, detail: isDetail(route) ? route : undefined }));
  const picked = useRef<Origin | null>(null);
  const base = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const motion = useRef<CardMotion | null>(null);
  const last = useRef<Scene | null>(null);
  const detailY = useRef(0);
  const nativeTransition = useRef(false);
  const { origin, detail, floating } = scene;
  const showing = isDetail(route);
  const source = origin?.source ?? (showing ? undefined : route);

  function pick(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
    const anchor = (event.target as Element).closest<HTMLAnchorElement>("a.card, a.kind-cover-link");
    if (!anchor || anchor.target || !event.currentTarget.contains(anchor)) return;
    const target = anchor.hash.slice(1).split("?")[0]!;
    if (target === route.path) return;
    const visit = history.state?.atlasVisit ?? performance.timeOrigin + performance.now();
    const y = window.scrollY;
    picked.current = {
      anchor, visit, y, target, keyboard: event.detail === 0, source: source ?? route,
      bounds: canAnimate() ? measureCard(anchor) : null,
    };
    history.replaceState({ ...history.state, atlasVisit: visit, atlasScroll: y }, "");
  }

  useLayoutEffect(() => {
    const detect = (e: PopStateEvent) => { nativeTransition.current = !!e.hasUAVisualTransition; };
    window.addEventListener("popstate", detect, true);
    return () => {
      window.removeEventListener("popstate", detect, true);
      motion.current?.cancel();
    };
  }, []);

  useLayoutEffect(() => {
    if (!showing || floating) return;
    const save = () => { detailY.current = window.scrollY; };
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [showing, floating]);

  useLayoutEffect(() => {
    const prev = last.current;
    const native = nativeTransition.current;
    nativeTransition.current = false;
    last.current = scene;
    picked.current = null;
    const layer = front.current;
    const under = base.current;

    if (prev?.route.path === route.path) {
      if (prev.detail && !detail) {
        motion.current?.cancel();
        motion.current = null;
      }
      // 展开期间列表仍处于原来的文档位置，完成后将文档滚动权交给详情。
      if (prev.floating && !floating && showing && origin && under) {
        under.style.top = "0px";
        under.scrollTop = origin.y;
        restoreOrTop(detailY.current);
        detailY.current = window.scrollY;
      }
      return;
    }

    const outgoing = motion.current;
    const progress = outgoing && outgoing.anchor === origin?.anchor ? outgoing.progress() : undefined;
    outgoing?.cancel();
    motion.current = null;
    if (showing && origin && history.state?.atlasVisit !== origin.visit) {
      history.replaceState({ ...history.state, atlasVisit: origin.visit }, "");
    }
    if (!floating) restoreOrTop();
    if (showing && !floating) detailY.current = window.scrollY;
    if (showing && floating && progress === undefined) detailY.current = 0;
    if (origin && layer && under) {
      const parked = showing && !floating ? under : layer;
      parked.style.top = window.scrollY + "px";
      parked.scrollTop = parked === under ? origin.y : detailY.current;
    }
    if (origin) transferFocus(origin, showing ? layer : under, showing);

    const finish = () => {
      if (!showing && detail) {
        setScene(s => s.route.path === route.path && s.detail === detail ? { ...s, detail: undefined } : s);
      } else if (floating) {
        setScene(s => s.route.path === route.path && s.floating ? { ...s, floating: false } : s);
      }
    };
    if (!prev || !canAnimate() || document.documentElement.dataset.themeTransition || native) {
      finish();
      return;
    }
    if (!layer || !origin || !under || (showing && !floating)) {
      if (showing) layer?.animate(
        [{ opacity: .86, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }],
        { duration: 150, easing: "ease-out" },
      );
      return;
    }

    queueMicrotask(() => {
      if (!layer.isConnected || last.current?.route.path !== route.path) return;
      const bounds = showing && !prev.origin && origin.bounds
        ? origin.bounds : measureCard(origin.anchor, showing ? origin.bounds?.zoom : undefined);
      const next = animateCard(layer, under, origin.anchor, bounds, showing, progress, () => {
        if (motion.current !== next) return;
        motion.current = null;
        finish();
      });
      if (next) motion.current = next;
      else finish();
    });
  }, [scene]);

  if (route !== scene.route) setScene(navigateScene(scene, route, picked.current));

  const parked = showing && !floating;
  return <div className="page-stack">
    {source && <div ref={base} className="page-origin" data-parked={parked || undefined} inert={parked} onClick={pick}>
      <Page route={source} render={render} />
    </div>}
    {detail && <div ref={front} className="page-overlay" data-parked={!showing || undefined}
      data-floating={floating || undefined} tabIndex={-1} inert={!showing} key={detail.path}
      style={floating ? { top: origin?.y } : undefined}>
      <div className="page-surface" aria-hidden="true" />
      <DetailPhase value={!showing ? "closing" : floating ? "opening" : "active"}>
        <Page route={detail} render={render} />
      </DetailPhase>
    </div>}
  </div>;
}
