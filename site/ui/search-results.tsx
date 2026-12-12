import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Button } from "@/registry/components/button/button";
import { ChevronUp, ChevronDown, X } from "lucide-react";
import { accepts, bestField, entryIndex, sampleFields, terms, type Field, type Sample, type SearchIndex } from "../core/search";
import { href, navigate, useRoute, withParams } from "../core/router";
import { allowScroll } from "../core/scroll-guard";
import type { DocInfo, Entry } from "../core/types";
import { useAtlas } from "./context";

function ranges(text: string, words: string[]) {
  const lower = text.toLowerCase();
  const matches: [number, number][] = [];
  for (const word of words) {
    let i = lower.indexOf(word);
    while (i >= 0) {
      matches.push([i, i + word.length]);
      i = lower.indexOf(word, i + word.length);
    }
  }
  return matches.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
}

export function HighlightText({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text;
  const parts = [];
  let cursor = 0;
  for (const [start, end] of ranges(text, words)) {
    if (end <= cursor) continue;
    if (cursor < start) parts.push(text.slice(cursor, start));
    parts.push(<mark className="search-match" key={start}>{text.slice(Math.max(start, cursor), end)}</mark>);
    cursor = end;
  }
  return <>{parts}{text.slice(cursor)}</>;
}

export function Snippet({ field, words }: { field: Field; words: string[] }) {
  const { text } = field;
  const offset = ranges(text, words)[0]?.[0] ?? 0;
  const from = Math.max(0, offset - 14), to = Math.min(text.length, offset + 64);
  return <span className="search-snippet"><span>{field.label} · </span>{from > 0 && "…"}<HighlightText text={text.slice(from, to)} words={words} />{to < text.length && "…"}</span>;
}

function selectOption(value: string, label: string, fields: Field[]) {
  return {
    value, label, keywords: fields.map(f => f.text),
    render: (q: string) => {
      const words = q.trim() ? [q.trim().toLowerCase()] : [];
      const field = words.length && !label.toLowerCase().includes(words[0]!) ? bestField(fields, words) : undefined;
      return <><HighlightText text={label} words={words} />{field && <Snippet field={field} words={words} />}</>;
    },
  };
}
export function sampleOption(d: Sample, label = d.title) {
  return selectOption(d.id, label, sampleFields(d));
}
export function caseOption(e: Entry, label: string, style = false) {
  const fields = entryIndex(e).fields.filter(f => f.priority != null && f.priority <= 2 ||
    ["设计重点", "信息重点", "节奏结构", "时长"].includes(f.label) ||
    (style && ["主题与情绪", "设计 Token", "构成", "强调色", "背景色"].includes(f.label)));
  return selectOption(e.id, label, fields);
}

const docs = new Map<string, SearchIndex>();
let loading: Promise<void> | undefined;

export function useDocumentHits(query: string, enabled = true) {
  const { data } = useAtlas();
  const [ready, setReady] = useState(() => docs.size > 0);
  const [failed, setFailed] = useState(false);
  const active = enabled && !!query.trim();
  useEffect(() => {
    if (!active || ready) return;
    loading ??= import("../core/doc-index").then(({ indexDocument }) => {
      for (const doc of data.docs) docs.set(doc.path, indexDocument(doc));
    });
    loading.then(() => { setReady(true); setFailed(false); }, () => { loading = undefined; setFailed(true); });
  }, [active, ready, data]);
  const hits = useMemo(() => {
    if (!enabled) return [];
    const words = terms(query);
    return data.docs.flatMap(doc => {
      const index = docs.get(doc.path);
      if (!index) return words.every(w => [doc.title, doc.path, doc.group].some(s => s.toLowerCase().includes(w))) ? [{ doc, field: undefined }] : [];
      return accepts(index, words) ? [{ doc, field: bestField(index.fields, words) }] : [];
    });
  }, [data, query, enabled, ready]);
  return { hits, loading: active && !ready && !failed, failed };
}

export function documentHref(doc: DocInfo, field: Field | undefined, q: string, dq?: string) {
  return href("/docs", { path: doc.path, dq, h: field?.anchor, find: q.trim() });
}

// 同一段的链接、行内代码、强调文字共用一个文本坐标系，定位时再映射回 DOM。
function findRanges(container: HTMLElement, words: string[]) {
  const found: Range[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const blocks: { element: Element; text: string; nodes: { node: Node; start: number; end: number }[] }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement!;
    const area = el.closest(".markdown,.doc-path,.detail-head-main,.detail-sections,.locate-note,.gallery-stage");
    if (!area || (area.classList.contains("doc-path") && !area.getClientRects().length)) continue;
    const hidden = el.closest("[aria-hidden=true],[inert]");
    if (hidden && area.contains(hidden)) continue;
    const element = el.closest("p,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,pre,summary,figcaption,div") ?? area;
    if (blocks.at(-1)?.element !== element) blocks.push({ element, text: "", nodes: [] });
    const block = blocks.at(-1)!;
    const start = block.text.length;
    block.text += node.textContent;
    block.nodes.push({ node, start, end: block.text.length });
  }
  for (const block of blocks) {
    for (const [start, end] of ranges(block.text, words)) {
      const first = block.nodes.find(n => n.end > start)!;
      const last = block.nodes.find(n => n.end >= end)!;
      const range = new Range();
      range.setStart(first.node, start - first.start);
      range.setEnd(last.node, end - last.start);
      found.push(range);
    }
  }
  return found;
}

export function SearchPosition({ root, field, content }: { root: RefObject<HTMLElement | null>; field?: Field; content: unknown }) {
  const route = useRoute();
  const q = route.params.get("find")?.trim() ?? "";
  const anchor = route.params.get("h");
  const results = useRef<Range[]>([]);
  const [position, setPosition] = useState(0);
  const [count, setCount] = useState<number>();
  const fallback = useRef<HTMLDivElement>(null);
  function move(i: number) {
    const list = results.current;
    if (!list.length) return;
    const next = (i + list.length) % list.length;
    setPosition(next);
    const range = list[next]!;
    const el = range.startContainer.parentElement!;
    for (let node: HTMLElement | null = el; node; node = node.parentElement) if (node instanceof HTMLDetailsElement) node.open = true;
    if (CSS.highlights) CSS.highlights.set("atlas-current", new Highlight(range));
    allowScroll();
    el.scrollIntoView({ block: "center", inline: "nearest" });
    const top = range.getBoundingClientRect().top;
    if (top < 125 || top > innerHeight - 70) window.scrollBy(0, top - innerHeight / 2);
  }
  useEffect(() => {
    if (!q || !content || !root.current) return;
    const words = terms(q);
    if (field?.t !== undefined && words.includes(`${field.t}s`)) words.push(`${field.t.toFixed(2)}s`);
    const list = findRanges(root.current, [...new Set(words)]);
    results.current = list;
    setCount(list.length);
    let target = -1;
    if (field) target = list.findIndex(range => range.startContainer.textContent?.includes(field.text));
    if (target < 0 && anchor) {
      const heading = document.getElementById(anchor);
      if (heading) target = list.findIndex(range => heading.contains(range.startContainer) || !!(heading.compareDocumentPosition(range.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING));
    }
    if (CSS.highlights) CSS.highlights.set("atlas-matches", new Highlight(...list));
    const jump = () => {
      if (list.length) move(Math.max(0, target));
      else if (fallback.current) { allowScroll(); fallback.current.scrollIntoView({ block: "center" }); }
    };
    const raf = requestAnimationFrame(jump);
    window.addEventListener("atlas-find", jump);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("atlas-find", jump);
      CSS.highlights?.delete("atlas-matches");
      CSS.highlights?.delete("atlas-current");
    };
  }, [q, anchor, field, root, content]);
  const host = document.getElementById("search-location");
  if (!q || !content) return null;
  return <>
    {count === 0 && field && <div ref={fallback} className="search-quote"><Snippet field={field} words={terms(q)} /></div>}
    {host && createPortal(<div className="search-position">
      <div><span title={q}>{q}</span></div>
      {!!count && <><span role="status">{position + 1} / {count}</span>
      <Button variant="ghost" size="sm" aria-label="上一处" onClick={() => move(position - 1)}><ChevronUp /></Button>
      <Button variant="ghost" size="sm" aria-label="下一处" onClick={() => move(position + 1)}><ChevronDown /></Button></>}
      <Button variant="ghost" size="sm" aria-label="关闭高亮" onClick={() => navigate(withParams(route, { find: null }), { replace: true })}><X /></Button>
    </div>, host)}
  </>;
}
