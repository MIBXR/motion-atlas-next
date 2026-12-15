import { initSearch } from "../core/search";
import { Component, useDeferredValue, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@/registry/foundation.css";
import "./styles.css";
import { navigate, setLegacyHashMap, subscribeRoute, useRoute, type Route } from "../core/router";
import buttonStyles from "@/registry/components/button/button.module.css";
import { configurePublishedArchives } from "../core/markdown";
import { initFavorites } from "../core/store";
import { cancelPageChange, initPageTransitions, pagePositioned } from "../core/page-transition";
import { installScrollGuard, restoreOrTop } from "../core/scroll-guard";
import { KINDS, type AtlasConfig, type Kind } from "../core/types";
import { AtlasContext } from "./context";
import { Shell } from "./Shell";
import { HomePage } from "./HomePage";
import { ListPage } from "./ListPage";
import { DetailPage } from "./DetailPage";
import { DocsPage } from "./DocsPage";
import { ComparePage } from "./ComparePage";
import { FavoritesPage } from "./FavoritesPage";
import { LabPage } from "@/tools/lab/LabPage";
import { AgentPage } from "@/tools/agent/AgentPage";
import { ToastStackProvider } from "@/registry/components/toast-stack/toast-stack";
import { Notifications } from "./notifications";

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  private unsubscribe?: () => void;
  static getDerivedStateFromError() { return { failed: true }; }
  private reset = () => { if (this.state.failed) this.setState({ failed: false }); };
  componentDidCatch() { cancelPageChange(); }
  componentDidMount() { this.unsubscribe = subscribeRoute(this.reset); }
  componentWillUnmount() { this.unsubscribe?.(); }

  render() {
    if (!this.state.failed) return this.props.children;
    const button = buttonStyles.button + " " + buttonStyles.md;
    return <main className="page">
      <h1 role="alert">当前页面暂时无法显示</h1>
      <div className="detail-actions">
        <button className={button + " " + buttonStyles.primary} onClick={() => location.reload()}>刷新页面</button>
        <button className={button + " " + buttonStyles.secondary} onClick={() => { navigate("#/"); this.reset(); }}>返回总览</button>
      </div>
    </main>;
  }
}

function Library({ route }: { route: Route }) {
  const [kind, id] = route.segs;
  // 保留卡片来自的真实列表，详情的查询参数不参与列表渲染。
  const [listRoute, setListRoute] = useState<Route | null>(id ? null : route);
  if (!id && (listRoute?.path !== route.path || listRoute.params.toString() !== route.params.toString())) setListRoute(route);
  const list = useMemo(() => {
    if (!listRoute) return null;
    const name = listRoute.segs[0];
    if (!name) return <HomePage route={listRoute} />;
    if (name === "favorites") return <FavoritesPage />;
    return <ListPage key={name} kind={name as Kind} route={listRoute} />;
  }, [listRoute]);
  return <>
    {list && <div className="list-slot" aria-hidden={id ? true : undefined} inert={!!id}>{list}</div>}
    {id && <DetailPage key={route.path} kind={kind as Kind} id={id} />}
  </>;
}

function isList(route: Route) {
  return route.segs.length === 1 && KINDS.includes(route.segs[0] as Kind);
}

function Router() {
  const current = useRoute();
  const deferred = useDeferredValue(current);
  const route = current.path !== deferred.path && isList(current) && isList(deferred) ? deferred : current;
  const [first, second] = route.segs;
  // 每次进入新页面回到顶部；同一页内只改参数（筛选、搜索）时保持位置。
  const pageKey = route.segs.join("/");
  useLayoutEffect(() => {
    const page = document.querySelector(".main > .page, .main > .list-slot:not([inert]) > .page");
    const position = () => { restoreOrTop(); pagePositioned(); };
    if (!page) { position(); return; }
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      position();
    });
    observer.observe(page);
    return () => observer.disconnect();
  }, [pageKey]);

  if (!first || first === "favorites" || (KINDS as string[]).includes(first)) {
    return <Library route={route} />;
  }
  if (first === "docs") return <DocsPage />;
  if (first === "compare") return <ComparePage />;
  if (first === "tools" && second === "rhythm-lab") return <LabPage />;
  if (first === "tools" && second === "workflow") return <AgentPage />;
  return <HomePage route={route} />;
}

export function mountAtlas(config: AtlasConfig) {
  initPageTransitions();
  initSearch(config);
  document.documentElement.dataset.lib = "motion";
  document.documentElement.lang = "zh-CN";
  configurePublishedArchives(config.data.materials);
  initFavorites(config.favorites, Object.fromEntries(KINDS.map(k => [k, config.data[k].map(e => e.id)])) as Record<Kind, string[]>);
  if (config.legacyHash) setLegacyHashMap(config.legacyHash);
  installScrollGuard();
  function Root() {
    const value = useMemo(() => config, []);
    return <AtlasContext.Provider value={value}><ToastStackProvider><Shell><Router /></Shell><Notifications /></ToastStackProvider></AtlasContext.Provider>;
  }
  createRoot(document.getElementById("root")!).render(<ErrorBoundary><Root /></ErrorBoundary>);
}
