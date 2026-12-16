import { useEffect, useMemo, useState, type RefObject } from "react";
import { BookOpen, Boxes, Layers, Lightbulb, Search, SwatchBook, Wrench } from "lucide-react";
import { Button } from "@/registry/components/button/button";
import { SearchPalette, useSearchScope, type SearchPaletteItem } from "@/registry/components/search-palette/search-palette";
import { byId, useAtlas } from "./context";
import { href, navigate, useRoute, withParams } from "../core/router";
import { KINDS, KIND_NAME, type Kind } from "../core/types";
import { accepts, bestField, entryHref, entryIndex, makeIndex, sampleFields, terms, type Field, type Sample } from "../core/search";
import { documentHref, HighlightText, SearchPosition, Snippet, useDocumentHits, usePageFind } from "./search-results";

const groups = [
  ...KINDS.map(id => ({ id, label: KIND_NAME[id] })),
  { id: "samples", label: "样例" }, { id: "docs", label: "文档" }, { id: "tools", label: "工具" },
];
const icons = { cases: <SwatchBook />, patterns: <Lightbulb />, materials: <Boxes />, samples: <Layers />, docs: <BookOpen />, tools: <Wrench /> };
const sections: Record<string, [string, string][]> = {
  "rhythm-lab": [["s-beat", "节拍器"], ["s-quant", "事件量化"], ["s-ease", "缓动曲线与时长"], ["s-export", "导出"]],
  workflow: [["agent-generator", "指令生成器"], ["agent-steps", "推荐工作流"], ["agent-cli", "命令行"], ["agent-format", "资料格式"]],
};

export function SiteSearch({ main }: { main: RefObject<HTMLElement | null> }) {
  const { data, tools } = useAtlas();
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { hits, loading, failed } = useDocumentHits(query, open);
  const [first, second] = route.segs;
  const find = route.params.get("find")?.trim();
  const library = KINDS.find(kind => kind === first);
  const entry = second && library ? byId(data[library], second) : undefined;
  const standalone = first === "compare" || first === "favorites" || first === "tools" && tools.some(tool => tool.id === second);
  const reading = !!entry || standalone || first === "docs" && !!route.params.get("path");
  const subject = first === "docs" ? "path" : first === "compare" ? "ids" :
    entry && first === "materials" ? "demo" : entry && first === "patterns" ? "source" : undefined;
  const context = subject ? href(route.path, { [subject]: route.params.get(subject) }) : route.path;
  const defaultGroup = reading ? "page" : first === "docs" ? "docs" : library ?? "all";
  const [group, setGroup] = useSearchScope(context, defaultGroup);
  const pageFind = usePageFind(main, query, open && reading, entry);
  const page = first === "tools" ? tools.find(t => t.id === second)?.title :
    KIND_NAME[first as Kind] ?? ({ docs: "文档", compare: "比较", favorites: "收藏" } as Record<string, string>)[first!] ?? "总览";
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "k" || event.isComposing) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (first !== "tools" || !second) return;
    const anchor = route.params.get("h");
    if (!anchor || !sections[second]?.some(([id]) => id === anchor)) return;
    const target = document.getElementById(anchor) ?? document.getElementById("sec-" + anchor);
    target?.scrollIntoView({ block: "start" });
  }, [first, second, route.params.get("h")]);
  const samples = useMemo(() => data.materials.flatMap(e => ((e.demos ?? []) as Sample[]).map(d => {
    const fields = sampleFields(d, true);
    return { e, d, index: makeIndex(fields) };
  })), [data]);
  const items = useMemo(() => {
    if (!open) return [];
    const words = terms(query);
    const result: (SearchPaletteItem & { rank: number })[] = [];
    function add(group: keyof typeof icons, id: string, title: string, fallback: string, field: Field | undefined, url: string) {
      result.push({
        id: group + ":" + id, group, icon: icons[group],
        label: <HighlightText text={title} words={words} />,
        description: field && field.text !== title ? <Snippet field={field} words={words} /> : fallback,
        rank: field?.priority ?? 3, onSelect: () => {
          if (url === location.hash) window.dispatchEvent(new Event("atlas-find"));
          else navigate(url);
        },
      });
    }
    for (const kind of KINDS) for (const entry of data[kind]) {
      const index = entryIndex(entry);
      if (!accepts(index, words)) continue;
      const field = bestField(index.fields, words);
      add(kind, entry.id, entry.title, entry.summary, field, entryHref(kind, entry, query, field));
    }
    for (const { d, e, index } of samples) {
      if (!accepts(index, words)) continue;
      const field = bestField(index.fields, words);
      add("samples", e.id + "/" + d.id, d.title, e.title, field, href("/materials/" + e.id, { demo: d.id, find: query.trim() }));
    }
    for (const { doc, field } of hits) {
      add("docs", doc.path, doc.title, doc.path, field, documentHref(doc, field, query, route.params.get("dq") ?? undefined));
    }
    for (const tool of tools) {
      const fields: Field[] = [{ label: "工具", text: tool.title, priority: 0 },
        ...sections[tool.id]!.map(([anchor, text]) => ({ anchor, label: "功能", text, priority: 1 })),
        { label: "用途", text: tool.description }];
      if (!accepts(makeIndex(fields), words)) continue;
      const field = bestField(fields, words);
      add("tools", tool.id, tool.title, tool.description, field, href("/tools/" + tool.id, { h: field?.anchor }));
    }
    return result.sort((a, b) => a.rank - b.rank);
  }, [open, data, tools, hits, query, route]);

  const current = first === "docs" ? "docs" : second === "workflow" ? "workflow" : !first ? "home" :
    !second && KINDS.includes(first as Kind) ? first : null;
  const destination = group === "all" ? current : group === "docs" || KINDS.includes(group as Kind) ? group : null;
  const label = destination === "home" ? "三库" : destination === "workflow" ? "工作流" : groups.find(g => g.id === destination)?.label;
  const key = destination === "docs" ? "dq" : "q";
  const patch = { [key]: query, find: null, case: null };
  const apply = label && destination ? {
    label: query.trim() ? `在${label}筛选` : "清除本页搜索",
    disabled: !query.trim() && (current !== destination || !route.params.has(key) && !route.params.has("case")),
    onApply: () => {
      const showDirectory = destination === "docs" && !!route.params.get("path") && !document.querySelector(".doc-sidebar")?.getClientRects().length;
      const same = current === destination && !showDirectory;
      navigate(same ? withParams(route, patch) : href("/" + destination, patch), { replace: same });
      if (destination !== "docs" || showDirectory || !route.params.has("path")) {
        requestAnimationFrame(() => {
          if (destination === "workflow") document.querySelector(".main input[type=search]")?.scrollIntoView({ block: "center" });
          else window.scrollTo({ top: 0, behavior: "instant" });
        });
      }
    },
  } : undefined;
  return <>
    <div className="topbar-page">
      <div id="detail-breadcrumb" inert={!entry} />
      <span>{page}</span>
    </div>
    <div className="topbar-search" data-locating={find ? "" : undefined} role="group" aria-label="搜索与定位">
      <Button key={find ? "find" : "search"} variant={find ? "ghost" : "secondary"} size="sm" className="global-search"
        aria-label="全站搜索" aria-keyshortcuts="Control+k Meta+k" title={find || "全站搜索"}
        aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Search aria-hidden="true" />
        {find ? <span className="search-term">{find}</span> : <>
          <span className="search-caption">全站搜索</span><kbd>{navigator.platform.startsWith("Mac") ? "⌘ K" : "Ctrl K"}</kbd>
        </>}
      </Button>
      <div id="search-location" />
    </div>
    <div id="detail-tools" inert={!entry} />
    {standalone && find && <SearchPosition root={main} content={route.path} />}
    <SearchPalette open={open} onOpenChange={setOpen} query={query} onQueryChange={setQuery} pageAvailable={reading} pageFind={pageFind}
      groups={groups} group={group} onGroupChange={setGroup} items={items} loading={loading} apply={apply}
      placeholder={failed ? "文档正文未载入，可搜索条目与目录" : "搜索案例、巧思、素材、文档或工具"} />
  </>;
}
