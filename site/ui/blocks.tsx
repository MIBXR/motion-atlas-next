import { bestField, entryHref, entryIndex, terms } from "../core/search";
import { HighlightText, Snippet } from "./search-results";
// 详情页与列表共用的展示块。字段缺失时组件返回 null，调用方无需判断。
import { Children, isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { allowScroll } from "../core/scroll-guard";
import { CopyButton } from "./CopyButton";
import { Button } from "@/registry/components/button/button";
import { LinkButton } from "./LinkButton";
import Badge from "@/registry/components/badge/badge";
import { Tooltip } from "@/registry/components/tooltip/tooltip";
import { ExternalLink, GitCompareArrows, Star } from "./icons";
import { href } from "../core/router";
import { openText, TEXT_FILE } from "../core/open-text";
import { toggleCompare, toggleFavorite, useCompare, useFavorites } from "../core/store";
import { KINDS, KIND_NAME, KIND_SINGULAR, type Entry, type Kind } from "../core/types";
import { byId, useAtlas } from "./context";
import { useScrollFade } from "./use-scroll-fade";

export const has = (v: unknown): boolean =>
  v != null && v !== "" && !(Array.isArray(v) && v.length === 0) && !(typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0);

export function Section({ id, title, children, aside }: { id: string; title: string; children: ReactNode; aside?: ReactNode }) {
  if (!Children.toArray(children).some(Boolean)) return null;
  return (
    <section className="section" id={`sec-${id}`} data-section={title}>
      <header className="section-head"><h2>{title}</h2>{aside}</header>
      {children}
    </section>
  );
}

export function Prose({ text }: { text?: string | null }) {
  if (!has(text)) return null;
  return <p className="prose">{text}</p>;
}

export function Bullets({ items, title }: { items?: unknown[]; title?: string }) {
  if (!has(items)) return null;
  return (
    <div className="bullets">
      {title ? <h3>{title}</h3> : null}
      <ul>{items!.map((t, i) => <li key={i}>{typeof t === "string" ? t : <ObjectLine value={t} />}</li>)}</ul>
    </div>
  );
}

function ObjectLine({ value }: { value: unknown }) {
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if ("what" in o) return <>{o.at != null ? <strong className="mono">{typeof o.at === "number" ? `${o.at}s` : String(o.at)} </strong> : null}{String(o.what)}</>;
    return <>{Object.entries(o).map(([k, v]) => `${k}：${String(v)}`).join("；")}</>;
  }
  return <>{String(value)}</>;
}

/** 键值表：labels 为字段显示名字典，缺省显示原键。 */
export function KV({ data, labels, order }: { data?: Record<string, unknown> | null; labels?: Record<string, string>; order?: string[] }) {
  if (!has(data)) return null;
  const keys = order ? [...order.filter(k => k in data!), ...Object.keys(data!).filter(k => !order.includes(k))] : Object.keys(data!);
  const rows = keys.filter(k => has(data![k]));
  if (!rows.length) return null;
  return (
    <dl className="kv">
      {rows.map(k => (
        <div key={k} className="kv-row">
          <dt>{labels?.[k] ?? k}</dt>
          <dd>{renderValue(data![k])}</dd>
        </div>
      ))}
    </dl>
  );
}

const COLOR = /^(#[0-9a-f]{3,8}|(rgba?|hsla?|oklch|oklab|color-mix)\(.+\))$/i;

/** 色值：色块 + 等宽色值并排，用在概览、Token 表等窄行里。 */
export function ColorValue({ value }: { value: string }) {
  return <span className="color-value"><span className="color-dot" style={{ background: value }} /><code>{value}</code></span>;
}

export function renderValue(v: unknown): ReactNode {
  if (isValidElement(v)) return v;
  if (typeof v === "string" && COLOR.test(v.trim())) return <ColorValue value={v.trim()} />;
  if (typeof v === "string" && /^https?:\/\/\S+$/.test(v)) return <a href={v} target="_blank" rel="noopener" className="break" onClick={new URL(v).origin === location.origin && TEXT_FILE.test(new URL(v).pathname) ? openText : undefined}>{v}</a>;
  if (typeof v === "string" && /^(demos|docs|prompts|previews|agent)\/\S+\.\w+$/.test(v)) return <a href={v.endsWith(".md") ? href("/docs", { path: v }) : v} target={v.endsWith(".md") ? undefined : "_blank"} className="break" onClick={!v.endsWith(".md") && TEXT_FILE.test(v) ? openText : undefined}>{v}</a>;
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "是" : "否";
  if (Array.isArray(v)) return v.every(x => typeof x === "string") ? v.join("、") : <ul>{v.map((x, i) => <li key={i}><ObjectLine value={x} /></li>)}</ul>;
  if (v && typeof v === "object") return <KV data={v as Record<string, unknown>} />;
  return null;
}

export function Palette({ colors }: { colors?: string[] }) {
  if (!has(colors)) return null;
  return (
    <ul className="palette">
      {colors!.map((c, i) => (
        <li key={i}>
          <span className="swatch" style={{ background: c }} />
          <code>{c}</code>
        </li>
      ))}
    </ul>
  );
}

export function ParamTable({ rows, cols }: { rows?: Record<string, unknown>[]; cols: [string, string][] }) {
  if (!has(rows)) return null;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>{cols.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
        <tbody>{rows!.map((r, i) => <tr key={i}>{cols.map(([k]) => <td key={k}>{has(r[k]) ? renderValue(r[k]) : "—"}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function PromptBlock({ title, text, note }: { title: string; text?: string | null; note?: string }) {
  if (!has(text)) return null;
  return (
    <div className="prompt">
      <div className="prompt-head">
        <h3>{title}</h3>
        {note ? <span className="muted">{note}</span> : null}
        <CopyButton value={text!} label="复制" />
      </div>
      <pre className="prompt-body">{text}</pre>
    </div>
  );
}

export function CodeLine({ text, label = "复制" }: { text?: string; label?: string }) {
  if (!has(text)) return null;
  return (
    <div className="codeline">
      <pre>{text}</pre>
      <CopyButton value={text!} label={label} />
    </div>
  );
}

export function EntryLink({ kind, id, note }: { kind: Kind; id: string; note?: string }) {
  const { data } = useAtlas();
  const e = byId(data[kind], id);
  return (
    <a className="entry-link" href={href(`/${kind}/${id}`)}>
      {e?.$.preview ? <img src={e.$.preview} alt="" loading="lazy" /> : <span className="entry-link-ph" />}
      <span>
        <span className="entry-link-kind">{KIND_NAME[kind]}</span>
        <strong>{e?.title ?? id}</strong>
        {note ? <span className="muted">{note}</span> : null}
      </span>
    </a>
  );
}

export function EntryLinks({ kind, ids }: { kind: Kind; ids?: string[] }) {
  if (!has(ids)) return null;
  return <div className="entry-links">{[...new Set(ids)].map(id => <EntryLink key={id} kind={kind} id={id} />)}</div>;
}

export function RelatedEntries({
  items,
  forEntry,
}: {
  items?: { kind: string; id: string; note?: string }[];
  forEntry?: { kind: Kind; id: string };
}) {
  const { data } = useAtlas();
  const list: { kind: Kind; id: string; note?: string }[] = [];
  const seen = new Set<string>();
  for (const r of items ?? []) {
    const k = KIND_SINGULAR[r.kind] ?? (KINDS.includes(r.kind as Kind) ? (r.kind as Kind) : "cases");
    const key = `${k}:${r.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ kind: k, id: r.id, note: r.note });
  }
  if (forEntry) {
    for (const k of KINDS) {
      for (const other of data[k]) {
        if (k === forEntry.kind && other.id === forEntry.id) continue;
        const refs = other.relatedEntries as { kind: string; id: string; note?: string }[] | undefined;
        if (!refs?.some(r => (KIND_SINGULAR[r.kind] ?? r.kind) === forEntry.kind && r.id === forEntry.id)) continue;
        const key = `${k}:${other.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ kind: k, id: other.id, note: other.summary });
      }
    }
  }
  if (!list.length) return null;
  return <div className="entry-links">{list.map(r => <EntryLink key={`${r.kind}:${r.id}`} kind={r.kind} id={r.id} note={r.note} />)}</div>;
}

export function DocLinks({ docs }: { docs: { label: string; path?: string }[] }) {
  const list = docs.filter((d, i) => d.path && docs.findIndex(x => x.path === d.path) === i);
  if (!list.length) return null;
  return (
    <div className="doc-links">
      {list.map(d => <LinkButton key={d.path} variant="secondary" size="sm" href={href("/docs", { path: d.path })}>{d.label}</LinkButton>)}
    </div>
  );
}

export interface SourceItem { tag?: string; title: ReactNode; url?: string; internal?: boolean; meta?: ReactNode; note?: ReactNode; actions?: ReactNode }

/** 来源列表：左列固定宽度的中文证据标签，右列标题、说明与行内操作；所有详情类型统一使用。 */
export function SourceList({ items }: { items: SourceItem[] }) {
  if (!items.length) return null;
  const tagged = items.some(s => s.tag);
  return (
    <ul className="sources" data-tagged={tagged || undefined}>
      {items.map((s, i) => (
        <li key={i}>
          {tagged ? <Badge size="md">{s.tag ?? "—"}</Badge> : null}
          <div className="source-body">
            <div className="source-line">
              {s.url ? <a className="source-title" href={s.url} target={s.internal ? undefined : "_blank"} rel={s.internal ? undefined : "noopener"} onClick={!s.internal && new URL(s.url, location.href).origin === location.origin && TEXT_FILE.test(new URL(s.url, location.href).pathname) ? openText : undefined}>{s.title}{s.internal ? null : <ExternalLink aria-hidden="true" />}</a> : <strong className="source-title">{s.title}</strong>}
              {s.meta ? <span className="muted source-meta">{s.meta}</span> : null}
              {s.actions}
            </div>
            {s.note ? <div className="source-note">{s.note}</div> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 证据代码的中文名：优先 labels.json，缺映射时用这里的译名。 */
const EVIDENCE_FALLBACK: Record<string, string> = { source: "原始出处", observed: "实访观察", adapted: "练习适配", inferred: "设计推断" };
export function useEvidenceLabel() {
  const { data } = useAtlas();
  const dict: Record<string, string> = data.labels.patterns?.["sources[].evidence"] ?? {};
  return (v?: string) => (v ? dict[v] ?? EVIDENCE_FALLBACK[v] ?? v : undefined);
}

export function Sources({ items }: { items?: Record<string, any>[] }) {
  const evidence = useEvidenceLabel();
  if (!has(items)) return null;
  return <SourceList items={items!.map(s => ({ tag: s.type ?? evidence(s.evidence), title: s.title ?? s.label ?? s.url, url: s.url, note: s.note }))} />;
}

export function FavButton({ kind, id, compact, className }: { kind: Kind; id: string; compact?: boolean; className?: string }) {
  const fav = useFavorites();
  const on = fav[kind].includes(id);
  return (
    <Button
      variant={on ? "primary" : "secondary"} size="sm"
      className={className}
      aria-pressed={on}
      aria-label={on ? "取消收藏" : "收藏"}
      title={on ? "取消收藏" : "收藏"}
      onClick={ev => { ev.preventDefault(); ev.stopPropagation(); toggleFavorite(kind, id); }}
    >
      <Star fill={on ? "currentColor" : "none"} />
      {compact ? null : <span>{on ? "已收藏" : "收藏"}</span>}
    </Button>
  );
}

export function CompareButton({ id, compact }: { id: string; compact?: boolean }) {
  const list = useCompare();
  const on = list.includes(id);
  return (
    <Button
      variant={on ? "primary" : "secondary"} size="sm"
      aria-pressed={on}
      aria-label={on ? "移出比较" : "加入比较"}
      title={on ? "移出比较" : "加入比较（最多 3 个）"}
      onClick={ev => { ev.preventDefault(); ev.stopPropagation(); toggleCompare(id); }}
    >
      <GitCompareArrows />
      {compact ? null : <span>{on ? "已加入比较" : "加入比较"}</span>}
    </Button>
  );
}

/** 卡片单行标签条（网格与列表共用）：量出每个标签的自然宽度，放不下时自动折叠尾部为 "+N"，悬浮显示剩余标签。 */
function SingleLineChips({ chips, words }: { chips: string[]; words: string[] }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const widthsRef = useRef<{ key: string; widths: number[] }>({ key: "", widths: [] });
  const key = chips.join("\0");
  const [measureTick, setMeasureTick] = useState(0);
  const [state, setState] = useState(() => ({ key, tick: 0, count: chips.length, truncate: false }));
  const effective = state.key === key && state.tick === measureTick ? state : { key, tick: measureTick, count: chips.length, truncate: false };

  useEffect(() => {
    if (!chips.length || !document.fonts || document.fonts.status === "loaded") return;
    let alive = true;
    document.fonts.ready.then(() => {
      if (!alive) return;
      widthsRef.current = { key: "", widths: [] };
      setMeasureTick(t => t + 1);
    });
    return () => { alive = false; };
  }, [key, chips.length]);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !chips.length) return;

    const compute = () => {
      const available = row.clientWidth;
      if (available <= 0) return;

      const measureKey = `${key}#${measureTick}`;
      if (widthsRef.current.key !== measureKey) {
        const nodes = [...row.children].filter(el => !el.classList.contains("card-chip-more"));
        if (nodes.length !== chips.length) return;
        widthsRef.current = {
          key: measureKey,
          widths: nodes.map(el => Math.ceil(el.getBoundingClientRect().width)),
        };
      }

      const widths = widthsRef.current.widths;
      const gap = parseFloat(getComputedStyle(row).columnGap || "4") || 4;
      const totalAll = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
      if (totalAll <= available + 0.5) {
        setState(prev => (prev.key === key && prev.tick === measureTick && prev.count === chips.length && !prev.truncate
          ? prev
          : { key, tick: measureTick, count: chips.length, truncate: false }));
        return;
      }

      const moreWidth = 44;
      let used = 0;
      let fit = 0;
      for (let i = 0; i < widths.length - 1; i++) {
        const nextUsed = used + widths[i]! + (i > 0 ? gap : 0);
        if (nextUsed + gap + moreWidth <= available + 0.5) {
          used = nextUsed;
          fit = i + 1;
        } else {
          break;
        }
      }

      if (fit === 0) {
        setState(prev => (prev.key === key && prev.tick === measureTick && prev.count === 1 && prev.truncate
          ? prev
          : { key, tick: measureTick, count: 1, truncate: true }));
      } else {
        setState(prev => (prev.key === key && prev.tick === measureTick && prev.count === fit && !prev.truncate
          ? prev
          : { key, tick: measureTick, count: fit, truncate: false }));
      }
    };

    compute();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(compute);
    ro.observe(row);
    return () => ro.disconnect();
  }, [key, chips.length, measureTick]);

  if (!chips.length) return null;
  const shown = chips.slice(0, effective.count);
  const hidden = chips.slice(effective.count);
  return (
    <div ref={rowRef} className="card-chips card-chips-single" data-truncate={effective.truncate || undefined}>
      {shown.map(c => <Badge key={c}><HighlightText text={c} words={words} /></Badge>)}
      {hidden.length > 0 ? (
        <Tooltip content={hidden.join("、")} side="top">
          <span className="card-chip-more" aria-label={`还有 ${hidden.length} 个标签：${hidden.join("、")}`}>
            <Badge>+{hidden.length}</Badge>
          </span>
        </Tooltip>
      ) : null}
    </div>
  );
}

export function EntryCard({ kind, e, layout, query = "" }: { query?: string; kind: Kind; e: Entry; layout: "grid" | "list" }) {
  const { cardMeta } = useAtlas();
  const words = terms(query);
  const field = words.length ? bestField(entryIndex(e).fields, words) : undefined;
  const meta = cardMeta(kind, e);
  const chips = [...new Set(meta.chips.filter(Boolean))];
  return (
    <a className={`card card-${layout}`} href={entryHref(kind, e, query, field)}>
      <div className="card-cover">
        {e.$.preview ? <img src={e.$.preview} alt="" loading="lazy" decoding="async" /> : <span className="card-cover-ph">{KIND_NAME[kind]}</span>}
        <span className="card-order mono"><HighlightText text={String(e.order).padStart(3, "0")} words={words} /></span>
      </div>
      <div className="card-body">
        <h3 title={layout === "list" ? e.title : undefined}><HighlightText text={e.title} words={words} /></h3>
        {meta.subtitle ? <p className="card-sub" title={layout === "list" ? meta.subtitle : undefined}><HighlightText text={meta.subtitle} words={words} /></p> : null}
        {field && ![e.title, meta.subtitle].includes(field.text) ? <Snippet field={field} words={words} /> :
          e.summary ? <p className="card-summary" title={layout === "list" ? e.summary : undefined}><HighlightText text={e.summary} words={words} /></p> : null}
        <SingleLineChips chips={chips} words={words} />
      </div>
      <div className="card-actions">
        <FavButton kind={kind} id={e.id} compact />
        {kind === "cases" ? <CompareButton id={e.id} compact /> : null}
      </div>
    </a>
  );
}

/** 详情页正文中的章节目录：横向滚动；页面上下滚动时当前章节高亮，并在条内滚到可见位置（只滚动这一条，不动页面）。 */
export function SectionNav({ sections, active }: { sections: { id: string; title: string }[]; active?: string }) {
  const nav = useRef<HTMLDivElement>(null);
  useScrollFade(nav, [sections]);
  useEffect(() => {
    const el = nav.current, link = el?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (!el || !link) return;
    const left = link.offsetLeft - (el.clientWidth - link.offsetWidth) / 2;
    el.scrollLeft = Math.max(0, left);
  }, [active]);
  if (sections.length < 2) return null;
  return (
    <nav className="section-nav" aria-label="章节">
      <div ref={nav} className="section-nav-track scroll-fade">
        {sections.map(s => (
          <a key={s.id} data-id={s.id} href={`#sec-${s.id}`} aria-current={s.id === active ? "location" : undefined}
            onClick={ev => { ev.preventDefault(); allowScroll(2000); document.getElementById(`sec-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{s.title}</a>
        ))}
      </div>
    </nav>
  );
}
