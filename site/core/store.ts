// 本地状态：主题、收藏、比较篮。都放在 localStorage，并在同源页面之间同步。
import { useSyncExternalStore } from "react";
import type { FavSets, FavoritesFormat, Kind } from "./types";
import { notify } from "../ui/notifications";

const memory = new Map<string, string>();
window.addEventListener("storage", ({ key }) => {
  if (key === null) memory.clear();
  else memory.delete(key);
});

export function safeStorageGet(key: string): string | null {
  const value = memory.get(key);
  if (value !== undefined) return value;
  try { return localStorage.getItem(key); } catch { return null; }
}

export function safeStorageSet(key: string, value: string) {
  memory.set(key, value);
  try { localStorage.setItem(key, value); } catch { /* 偏好在本页继续生效。 */ }
}

function makeStore<T>(read: () => T, keys: () => string[]) {
  const listeners = new Set<() => void>();
  let value = read();
  const emit = () => { value = read(); listeners.forEach(fn => fn()); };
  window.addEventListener("storage", e => { if (e.key === null || keys().includes(e.key)) emit(); });
  return {
    get: () => value,
    emit,
    use: () => useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => value),
  };
}

/* 主题 */
export type ThemePref = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
const THEME_KEY = "atlas-workbench-theme";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const themeStore = makeStore<ThemePref>(() => (safeStorageGet(THEME_KEY) as ThemePref) || "system", () => [THEME_KEY]);
const resolvedListeners = new Set<() => void>();
let resolvedTheme: ResolvedTheme = "light";
function applyTheme() {
  const pref = themeStore.get();
  const dark = pref === "dark" || (pref === "system" && media.matches);
  const next: ResolvedTheme = dark ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  if (next !== resolvedTheme) {
    resolvedTheme = next;
    resolvedListeners.forEach(fn => fn());
  }
}
applyTheme();
media.addEventListener("change", applyTheme);
window.addEventListener("storage", e => { if (e.key === null || e.key === THEME_KEY) applyTheme(); });
export const useTheme = themeStore.use;
export function useEffectiveTheme(): ResolvedTheme {
  return useSyncExternalStore(
    cb => { resolvedListeners.add(cb); return () => resolvedListeners.delete(cb); },
    () => resolvedTheme,
  );
}
export function setTheme(pref: ThemePref) { safeStorageSet(THEME_KEY, pref); themeStore.emit(); applyTheme(); }
export const effectiveTheme = (): ResolvedTheme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

/** 主题切换走 Arc theme-switch 的 split 变体：新外观从页面正中的细缝向两侧展开（View Transition）。 */
export function switchTheme(pref: ThemePref) {
  const before = effectiveTheme();
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduced) return setTheme(pref);
  safeStorageSet(THEME_KEY, pref);
  const dark = pref === "dark" || (pref === "system" && media.matches);
  if ((dark ? "dark" : "light") === before) return setTheme(pref);
  document.documentElement.dataset.themeTransition = "split";
  const t = doc.startViewTransition(() => setTheme(pref));
  t.finished.finally(() => { delete document.documentElement.dataset.themeTransition; });
}

/* 侧栏收起状态 */
const SIDEBAR_KEY = "atlas-workbench-sidebar";
const sidebarStore = makeStore<boolean>(() => safeStorageGet(SIDEBAR_KEY) === "collapsed", () => [SIDEBAR_KEY]);
export const useSidebarCollapsed = sidebarStore.use;
export function setSidebarCollapsed(v: boolean) { safeStorageSet(SIDEBAR_KEY, v ? "collapsed" : "expanded"); sidebarStore.emit(); }

/* 列表浏览偏好：布局、排序方式与方向在案例 / 巧思 / 素材间共享，URL 显式传参时仍以 URL 为准 */
export type ListSort = "order" | "title";
export type ListDir = "asc" | "desc";
export type ListView = "grid" | "list";
export interface ListPrefs { sort: ListSort; dir: ListDir; view: ListView }
const LIST_PREFS_KEY = "atlas-workbench-list-prefs";
const DEFAULT_LIST_PREFS: ListPrefs = { sort: "order", dir: "asc", view: "grid" };
const listPrefsStore = makeStore<ListPrefs>(() => {
  try {
    const raw = JSON.parse(safeStorageGet(LIST_PREFS_KEY) || "null");
    if (!raw || typeof raw !== "object") return DEFAULT_LIST_PREFS;
    return {
      sort: raw.sort === "title" ? "title" : "order",
      dir: raw.dir === "desc" ? "desc" : "asc",
      view: raw.view === "list" ? "list" : "grid",
    };
  } catch { return DEFAULT_LIST_PREFS; }
}, () => [LIST_PREFS_KEY]);
export const useListPrefs = listPrefsStore.use;
export const getListPrefs = listPrefsStore.get;
export function setListPrefs(patch: Partial<ListPrefs>) {
  const next: ListPrefs = { ...listPrefsStore.get(), ...patch };
  safeStorageSet(LIST_PREFS_KEY, JSON.stringify(next));
  listPrefsStore.emit();
}

/* 收藏：存储格式按各库原站约定 */
let favFormat: FavoritesFormat;
let known: Record<Kind, Set<string>>;
const emptyFav = (): FavSets => ({ cases: [], patterns: [], materials: [] });
const favStore = makeStore<FavSets>(() => {
  if (!favFormat) return emptyFav();
  try {
    const raw = JSON.parse(safeStorageGet(favFormat.storageKey) || "null");
    if (!raw) return emptyFav();
    const parsed = favFormat.parse(raw);
    return { cases: parsed.cases ?? [], patterns: parsed.patterns ?? [], materials: parsed.materials ?? [] };
  } catch { return emptyFav(); }
}, () => [favFormat?.storageKey]);

export function initFavorites(format: FavoritesFormat, ids: Record<Kind, string[]>) {
  favFormat = format;
  known = { cases: new Set(ids.cases), patterns: new Set(ids.patterns), materials: new Set(ids.materials) };
  favStore.emit();
}
function writeFav(next: FavSets) {
  safeStorageSet(favFormat.storageKey, JSON.stringify(favFormat.serialize(next)));
  favStore.emit();
}
export const useFavorites = favStore.use;
export const getFavorites = favStore.get;
export function toggleFavorite(kind: Kind, id: string) {
  const cur = favStore.get();
  const on = cur[kind].includes(id);
  const list = on ? cur[kind].filter(x => x !== id) : [...cur[kind], id];
  writeFav({ ...cur, [kind]: list });
  notify(on ? "已取消收藏" : "已加入收藏", "success");
}
export function exportFavorites() {
  const blob = new Blob([JSON.stringify(favFormat.exportJson(favStore.get()), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = favFormat.fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  notify("收藏配置已导出", "success");
}
/** 只合并本库已知的 id，保留已有收藏。返回新增数量。 */
export function importFavorites(text: string): number {
  let json: unknown = JSON.parse(text);
  if (typeof json === "string") json = JSON.parse(json);
  const incoming = favFormat.parse(json);
  const cur = favStore.get();
  const next = { ...cur };
  let added = 0;
  for (const kind of ["cases", "patterns", "materials"] as Kind[]) {
    for (const id of incoming[kind] ?? []) {
      if (typeof id === "string" && known[kind].has(id) && !next[kind].includes(id)) { next[kind] = [...next[kind], id]; added++; }
    }
  }
  writeFav(next);
  notify(`收藏配置已导入，新增 ${added} 项`, "success");
  return added;
}

/* 比较篮：最多 3 个案例 */
const COMPARE_KEY = "atlas-workbench-compare";
const compareStore = makeStore<string[]>(() => {
  try { return JSON.parse(safeStorageGet(COMPARE_KEY) || "[]"); } catch { return []; }
}, () => [COMPARE_KEY]);
export const useCompare = compareStore.use;
export const COMPARE_MAX = 3;
export function setCompare(ids: string[]) { safeStorageSet(COMPARE_KEY, JSON.stringify(ids.slice(0, COMPARE_MAX))); compareStore.emit(); }
export function toggleCompare(id: string) {
  const cur = compareStore.get();
  if (!cur.includes(id) && cur.length >= COMPARE_MAX) {
    notify(`最多比较 ${COMPARE_MAX} 个案例`, "warning");
    return;
  }
  setCompare(cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
}
