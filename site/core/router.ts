// 基于 hash 的路由：#/<路径>?<参数>。静态部署无需服务端回退，前进后退由浏览器历史负责。
import { useSyncExternalStore } from "react";
import { changePage, cancelPageChange } from "./page-transition";

export interface Route { path: string; segs: string[]; params: URLSearchParams }
export type Params = Record<string, string | number | boolean | string[] | null | undefined>;

const listeners = new Set<() => void>();
let legacyMap: ((hash: string) => string | null) | null = null;

/** 内容里的 Demo 会链接回原站的 index.html#case/<id> 之类旧地址。 */
export function setLegacyHashMap(fn: (hash: string) => string | null) { legacyMap = fn; }

export function safeDecode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

function read(): string {
  let h = location.hash.replace(/^#/, "");
  if (h && !h.startsWith("/") && legacyMap) {
    const mapped = legacyMap(safeDecode(h));
    if (mapped) { history.replaceState(null, "", "#" + mapped); h = mapped; }
  }
  return h || "/";
}

let cachedKey = "";
let cached: Route = parse("/");
function parse(raw: string): Route {
  const [p = "/", q = ""] = raw.split("?");
  const segs = p.split("/").filter(Boolean).map(safeDecode);
  return { path: p, segs, params: new URLSearchParams(q) };
}
function snapshot(): Route {
  if (!cachedKey) {
    cachedKey = read();
    cached = parse(cachedKey);
  }
  return cached;
}

// popstate 和 hashchange 可来自同一次导航，过渡期间只提交最新的目标地址。
let pending = "";
function syncRoute() {
  const raw = read();
  if (raw === (pending || cachedKey)) return;
  if (pending) cancelPageChange();
  pending = raw;
  const next = parse(raw);
  const commit = () => {
    if (raw !== pending) return;
    pending = "";
    cachedKey = raw;
    cached = next;
    listeners.forEach(fn => fn());
  };
  if (next.path === cached.path) commit();
  else changePage(cached, next, commit);
}

export function subscribeRoute(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) {
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("popstate", syncRoute);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size) {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("popstate", syncRoute);
    }
  };
}

export function useRoute(): Route { return useSyncExternalStore(subscribeRoute, snapshot); }

export function href(path: string, params?: Params): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v == null || v === false || v === "" || (Array.isArray(v) && !v.length)) continue;
    q.set(k, Array.isArray(v) ? v.join(",") : v === true ? "1" : String(v));
  }
  const qs = q.toString();
  return "#" + path + (qs ? "?" + qs : "");
}

/** replace 用于输入框这类连续变化，避免把每个按键都写进历史。 */
export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) {
    history.replaceState(history.state, "", to);
    syncRoute();
  } else location.hash = to.replace(/^#/, "");
}

export function paramList(params: URLSearchParams, key: string): string[] {
  return params.get(key)?.split(",").filter(Boolean) ?? [];
}

export function withParams(route: Route, patch: Params): string {
  const next: Params = {};
  route.params.forEach((v, k) => { next[k] = v; });
  return href(route.path, { ...next, ...patch });
}
