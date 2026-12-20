import { DotPets } from "./DotPets";
import { HighlightText, Snippet } from "./search-results";
import { Button } from "@/registry/components/button/button";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ScrollArea } from "@/registry/components/scroll-area/scroll-area";
import { Checkbox } from "@/registry/components/checkbox/checkbox";
import { FilterToolbar } from "@/registry/components/filter-toolbar/filter-toolbar";
import { SearchField } from "@/registry/components/search-field/search-field";
import SegmentedControl from "@/registry/components/segmented-control/segmented-control";
import { EmptyState } from "@/registry/components/empty-state/empty-state";
import { Drawer, DrawerContent, DrawerTrigger } from "@/registry/components/drawer/drawer";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Filter, LayoutGrid, List, RefreshCw, Star } from "./icons";
import { navigate, paramList, useRoute, withParams } from "../core/router";
import { bestField, entryHref, entryIndex, matches, terms } from "../core/search";
import { setListPrefs, useFavorites, useListPrefs, type ListDir, type ListSort, type ListView } from "../core/store";
import { KIND_NAME, type Entry, type Facet, type Kind } from "../core/types";
import { EntryCard } from "./blocks";
import { useAtlas } from "./context";
import { useFitTop } from "./use-fit-top";

const collator = new Intl.Collator("zh-CN");

function nextSeed(): number {
  return (Math.random() * 0x100000000) >>> 0;
}

/** 确定性伪随机（mulberry32），同一 seed 下顺序稳定，不因筛选或收藏抖动。 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

function buildRandomRanks(entries: readonly Entry[], seed: number): Map<string, number> {
  const ids = entries.map(e => e.id);
  const rand = mulberry32(seed);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  }
  return new Map(ids.map((id, index) => [id, index]));
}

const randomSeeds: Record<Kind, number> = {
  cases: nextSeed(),
  patterns: nextSeed(),
  materials: nextSeed(),
};
const randomListeners = new Set<() => void>();
const subscribeRandom = (cb: () => void) => {
  randomListeners.add(cb);
  return () => { randomListeners.delete(cb); };
};
function useRandomSeed(kind: Kind): number {
  return useSyncExternalStore(subscribeRandom, () => randomSeeds[kind]);
}
function reshuffleKind(kind: Kind, entries: readonly Entry[], visibleIds: readonly string[]) {
  const prevSeed = randomSeeds[kind];
  let candidate = nextSeed();
  if (visibleIds.length > 1) {
    for (let attempt = 0; attempt < 12; attempt++) {
      if (candidate !== prevSeed) {
        const ranks = buildRandomRanks(entries, candidate);
        const nextOrder = visibleIds.slice().sort((a, b) => (ranks.get(a) ?? 0) - (ranks.get(b) ?? 0));
        if (nextOrder.some((id, i) => id !== visibleIds[i])) break;
      }
      candidate = nextSeed();
    }
  } else if (candidate === prevSeed) {
    candidate = (prevSeed + 1) >>> 0;
  }
  randomSeeds[kind] = candidate;
  randomListeners.forEach(fn => fn());
}

/** 列表状态在 URL 中维护，布局与排序同时记住并在三类列表间共享（URL 显式传参时优先）。 */
export function useListState(kind: Kind) {
  const { data, facets } = useAtlas();
  const route = useRoute();
  const fav = useFavorites();
  const prefs = useListPrefs();
  const p = route.params;
  const q = p.get("q") ?? "";
  const urlSort = p.get("sort");
  const sort: ListSort = urlSort === "title" || urlSort === "order" || urlSort === "random" ? urlSort : prefs.sort;
  const urlDir = p.get("dir");
  const dir: ListDir = urlDir === "desc" || urlDir === "asc" ? urlDir : prefs.dir;
  const urlView = p.get("view");
  const view: ListView = urlView === "list" || urlView === "grid" ? urlView : prefs.view;
  const favOnly = p.get("fav") === "1";
  const selected = Object.fromEntries(facets[kind].map(f => [f.key, paramList(p, f.key)])) as Record<string, string[]>;
  const randomSeed = useRandomSeed(kind);
  const randomRanks = useMemo(
    () => sort === "random" ? buildRandomRanks(data[kind], randomSeed) : null,
    [data, kind, sort, randomSeed],
  );

  const result = useMemo(() => {
    const ts = terms(q);
    const base = data[kind].filter(e => matches(e, ts) && (!favOnly || fav[kind].includes(e.id)));
    const pass = (e: Entry, skip?: string) => facets[kind].every(f => f.key === skip || !selected[f.key]!.length || f.values(e).some(v => selected[f.key]!.includes(v)));
    const items = base.filter(e => pass(e));
    if (sort === "random" && randomRanks) {
      items.sort((a, b) => (randomRanks.get(a.id) ?? 0) - (randomRanks.get(b.id) ?? 0));
    } else {
      items.sort((a, b) => (sort === "title" ? collator.compare(a.title, b.title) : a.order - b.order) * (dir === "desc" ? -1 : 1));
    }
    // 每个筛选字段的计数按“其余条件都满足”统计，选中后仍能看到同组其他取值的数量。
    const counts: Record<string, Map<string, number>> = {};
    for (const f of facets[kind]) {
      const m = new Map<string, number>();
      for (const e of base) if (pass(e, f.key)) for (const v of new Set(f.values(e))) m.set(v, (m.get(v) ?? 0) + 1);
      for (const e of data[kind]) for (const v of f.values(e)) if (!m.has(v)) m.set(v, 0);
      counts[f.key] = m;
    }
    return { items, counts };
  }, [data, kind, q, sort, dir, randomRanks, favOnly, fav, route.params.toString()]);

  return { route, q, sort, dir, view, favOnly, selected, ...result };
}

function FacetGroup({ facet, counts, selected, onToggle }: { facet: Facet; counts: Map<string, number>; selected: string[]; onToggle: (v: string) => void }) {
  // 取值顺序固定：有字典或数据顺序时按它，其余按中文名称排序；不随计数变化重排。
  const values = useMemo(() => {
    const keys = [...counts.keys()];
    const rank = (v: string) => { const i = facet.order?.indexOf(v) ?? -1; return i < 0 ? Infinity : i; };
    return keys.sort((a, b) => rank(a) - rank(b) || collator.compare(facet.display(a), facet.display(b)));
  }, [counts, facet]);
  const [more, setMore] = useState(false);
  const limit = 12;
  const shown = more ? values : values.slice(0, limit);
  return (
    <fieldset className="facet">
      <legend>{facet.label}</legend>
      {shown.map(v => {
        const n = counts.get(v)!;
        const on = selected.includes(v);
        return (
          <div key={v} className="facet-option" data-empty={!n && !on || undefined} onClick={ev => { if (!(ev.target as Element).closest("button, label")) onToggle(v); }}>
            <Checkbox checked={on} label={facet.display(v)} onCheckedChange={() => onToggle(v)} />
            <span className="facet-count">{n}</span>
          </div>
        );
      })}
      {values.length > limit ? <Button variant="ghost" size="sm" onClick={() => setMore(!more)}>{more ? "收起" : `展开全部 ${values.length} 项`}</Button> : null}
    </fieldset>
  );
}

export function ListPage({ kind }: { kind: Kind }) {
  const { facets, data } = useAtlas();
  const s = useListState(kind);
  const page = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const facetColumn = useRef<HTMLElement>(null);
  // 筛选栏吸附在工具栏下方，工具栏高度随已选条件变化，量出来交给 CSS。
  useLayoutEffect(() => {
    const el = bar.current!;
    const ro = new ResizeObserver(() => page.current?.style.setProperty("--toolbar-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useFitTop(facetColumn);
  const view = s.view;
  const set = (patch: Record<string, string | string[] | null>, replace = false) => navigate(withParams(s.route, patch), { replace });
  const toggle = (key: string, v: string) => {
    const cur = s.selected[key]!;
    set({ [key]: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] });
  };
  const active = facets[kind].flatMap(f => s.selected[f.key]!.map(v => ({ id: JSON.stringify([f.key, v]), label: f.label, value: f.display(v), key: f.key, raw: v })));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const words = terms(s.q);
  const filterCount = active.length + Number(Boolean(s.q.trim())) + Number(s.favOnly);
  const search = (
    <SearchField
      label={`搜索${KIND_NAME[kind]}`}
      placeholder="搜索关键词，空格分隔"
      value={s.q}
      onValueChange={v => set({ q: v }, true)}
    />
  );
  const isRandom = s.sort === "random";
  const reshuffle = () => reshuffleKind(kind, data[kind], s.items.map(e => e.id));
  const sortSwitch = (
    <SegmentedControl
      label="排序"
      value={s.sort}
      onValueChange={v => {
        const next: ListSort = v === "title" || v === "random" ? v : "order";
        if (next === "random") {
          reshuffle();
          if (s.sort === "random" && !s.route.params.has("dir")) return;
        }
        setListPrefs({ sort: next });
        set({ sort: next === "order" ? null : next, ...(next === "random" ? { dir: null } : {}) });
      }}
      options={[{ value: "order", label: "编号" }, { value: "title", label: "名称" }, { value: "random", label: "随机" }]}
    />
  );
  const direction = s.dir === "asc" ? "正序" : "反序";
  const directionButton = (size: "sm" | "md") => isRandom ? (
    <Button variant="secondary" size={size} aria-label="刷新随机排序" title="重新随机" onClick={reshuffle}>
      <RefreshCw aria-hidden="true" />
      {size === "sm" ? <span>刷新</span> : null}
    </Button>
  ) : (
    <Button variant="secondary" size={size} aria-label={s.dir === "asc" ? "正序，点按切换为反序" : "反序，点按切换为正序"} title={direction} onClick={() => { const next: ListDir = s.dir === "asc" ? "desc" : "asc"; setListPrefs({ dir: next }); set({ dir: next === "asc" ? null : next }); }}>
      {s.dir === "asc" ? <ArrowUpNarrowWide aria-hidden="true" /> : <ArrowDownWideNarrow aria-hidden="true" />}
      {size === "sm" ? <span>{direction}</span> : null}
    </Button>
  );
  const favoritesButton = (size: "sm" | "md") => (
    <Button variant={s.favOnly ? "primary" : "secondary"} size={size} aria-pressed={s.favOnly} onClick={() => set({ fav: s.favOnly ? null : "1" })}>
      <Star fill={s.favOnly ? "currentColor" : "none"} /><span>只看收藏</span>
    </Button>
  );
  const viewSwitch = (
    <SegmentedControl className="view-switch" label="布局" value={view} onValueChange={v => { const next: ListView = v === "list" ? "list" : "grid"; setListPrefs({ view: next }); set({ view: next === "grid" ? null : next }); }} options={[
      { value: "grid", label: "", accessory: <><LayoutGrid aria-hidden="true" /><span className="visually-hidden">网格</span></> },
      { value: "list", label: "", accessory: <><List aria-hidden="true" /><span className="visually-hidden">列表</span></> },
    ]} />
  );
  const selectedFilters = active.length ? (
    <FilterToolbar label="已选筛选条件" filters={active} onRemove={id => { const filter = active.find(item => item.id === id)!; toggle(filter.key, filter.raw); }} onClearAll={() => set(Object.fromEntries(facets[kind].map(f => [f.key, null])))} />
  ) : null;
  const filterPanel = (
    <div className="facets">
      {facets[kind].map(f => <FacetGroup key={f.key} facet={f} counts={s.counts[f.key]!} selected={s.selected[f.key]!} onToggle={v => toggle(f.key, v)} />)}
    </div>
  );

  return (
    <div ref={page} className="page list-page">
      <header className="page-head">
        <h1>{KIND_NAME[kind]} <span className="muted">{s.items.length} / {data[kind].length}</span></h1>
        <DotPets kind={kind} />
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
          <DrawerTrigger asChild>
            <Button variant="secondary" size="md" className="only-narrow list-filter-trigger" aria-label={filterCount ? `筛选，已启用 ${filterCount} 项` : "筛选"}>
              <Filter aria-hidden="true" /><span>筛选{filterCount ? ` ${filterCount}` : ""}</span>
            </Button>
          </DrawerTrigger>
          <DrawerContent title={`筛选${KIND_NAME[kind]}`} side="right" className="list-filter-drawer" aria-describedby={undefined}>
            <div className="list-filter-body">
              <div className="search-wrap">{search}</div>
              {words.length > 0 && <div className="filter-matches">
                <p role="status" className="muted small">{s.items.length} 项匹配</p>
                {s.items.slice(0, 3).map(e => {
                  const field = bestField(entryIndex(e).fields, words);
                  return <a className="search-row" key={e.id} href={entryHref(kind, e, s.q, field)}>
                    <HighlightText text={e.title} words={words} />
                    {field && field.text !== e.title && <Snippet field={field} words={words} />}
                  </a>;
                })}
                <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(false)}>查看全部 {s.items.length} 项结果</Button>
              </div>}
              <div className="list-filter-controls">
                <div className="list-filter-row">{sortSwitch}{directionButton("sm")}</div>
                <div className="list-filter-row">{favoritesButton("sm")}{viewSwitch}</div>
              </div>
              {selectedFilters}
              {filterPanel}
            </div>
          </DrawerContent>
        </Drawer>
      </header>
      <div ref={bar} className="toolbar">
        <div className="toolbar-row">
          <div className="search-wrap">{search}</div>
          {sortSwitch}
          {directionButton("md")}
          {favoritesButton("md")}
          {viewSwitch}
        </div>
        {selectedFilters}
      </div>
      <div className="list-layout">
        <aside ref={facetColumn} className="facet-column" aria-label="筛选"><ScrollArea orientation="vertical" className="facet-scroll" label="筛选条件" fade={24}>{filterPanel}</ScrollArea></aside>
        <div>
          {s.items.length ? (
            <div className={view === "list" ? "card-list" : "card-grid"}>
              {s.items.map(e => <EntryCard key={e.id} kind={kind} e={e} layout={view} query={s.q} />)}
            </div>
          ) : (
            <EmptyState title="没有匹配的条目" description="换一个关键词，或减少筛选条件。" />
          )}
        </div>
      </div>
    </div>
  );
}
