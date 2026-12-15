import { bestField, entryIndex, terms } from "../core/search";
import { previewPosition } from "./EntryPreview";
import { SearchPosition } from "./search-results";
import { createPortal } from "react-dom";
import { LinkButton } from "@/ui/LinkButton";
import { Button } from "@/registry/components/button/button";
import { ButtonGroup, type ButtonGroupItem, type ButtonGroupMenuItem } from "@/registry/components/button-group/button-group";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EmptyState } from "@/registry/components/empty-state/empty-state";
import { Breadcrumb } from "@/registry/components/breadcrumb/breadcrumb";
import { ChevronLeft, ChevronRight, Download, Ellipsis, GitCompareArrows, Star } from "./icons";
import { href, useRoute } from "../core/router";
import { toggleCompare, toggleFavorite, useCompare, useEffectiveTheme, useFavorites } from "../core/store";
import { KIND_NAME, type Entry, type Kind } from "../core/types";
import { SectionNav } from "./blocks";
import { byId, useAtlas } from "./context";
import { useScrollFade } from "./use-scroll-fade";

export function DetailPage({ kind, id }: { kind: Kind; id: string }) {
  const { data, detail } = useAtlas();
  const e = byId(data[kind], id);
  if (!e) return <div className="page"><EmptyState title="找不到这个条目" description={`${KIND_NAME[kind]}中没有 ${id}。`} action={<LinkButton variant="secondary" size="sm" href={`#/${kind}`}>返回{KIND_NAME[kind]}列表</LinkButton>} /></div>;
  return <>{detail[kind](e)}</>;
}

function Neighbors({ kind, e }: { kind: Kind; e: Entry }) {
  const { data } = useAtlas();
  const list = data[kind];
  const i = list.indexOf(e);
  const prev = list[i - 1], next = list[i + 1];
  return (
    <div className="neighbors" data-detail-transition="">
      {prev ? <LinkButton variant="secondary" size="sm" href={href(`/${kind}/${prev.id}`)} aria-label={`上一条：${prev.title}`} title={prev.title}><ChevronLeft /></LinkButton> : <Button variant="secondary" size="sm" aria-label="上一条" title="已是第一条" disabled><ChevronLeft /></Button>}
      {next ? <LinkButton variant="secondary" size="sm" href={href(`/${kind}/${next.id}`)} aria-label={`下一条：${next.title}`} title={next.title}><ChevronRight /></LinkButton> : <Button variant="secondary" size="sm" aria-label="下一条" title="已是最后一条" disabled><ChevronRight /></Button>}
    </div>
  );
}

/** 没有可运行样例、只有画廊的素材：画廊放在左栏，其余说明在右栏。左栏随页面滚动，不吸顶。 */
export function GalleryStage({ e, children }: { e: Entry; children: ReactNode }) {
  return (
    <section className="gallery-stage" aria-label="画廊">
      <header className="section-head"><h2>画廊 <span className="muted">{e.gallery.length}</span></h2></header>
      {children}
    </section>
  );
}

const MIN_ACTION_GAP = 24;

function DetailActions({ kind, e, actions, inTopbar }: { kind: Kind; e: Entry; actions?: ReactNode; inTopbar: boolean }) {
  const fav = useFavorites();
  const compare = useCompare();
  const favOn = fav[kind].includes(e.id);
  const compareOn = kind === "cases" && compare.includes(e.id);
  const boxRef = useRef<HTMLDivElement>(null);
  const measureGroupRef = useRef<HTMLDivElement>(null);
  const extraRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(compact);
  compactRef.current = compact;

  const items = useMemo<ButtonGroupItem[]>(() => [
    {
      id: "fav",
      label: favOn ? "已收藏" : "收藏",
      reserve: ["收藏", "已收藏"],
      icon: <Star aria-hidden="true" fill={favOn ? "currentColor" : "none"} />,
      pressed: favOn,
      onSelect: () => toggleFavorite(kind, e.id),
    },
    ...(kind === "cases" ? [{
      id: "compare",
      label: compareOn ? "已加入比较" : "加入比较",
      reserve: ["加入比较", "已加入比较"],
      icon: <GitCompareArrows aria-hidden="true" />,
      pressed: compareOn,
      onSelect: () => toggleCompare(e.id),
    }] : []),
    ...(e.$.agent ? [{
      id: "agent",
      label: "Agent 资料包",
      icon: <Download aria-hidden="true" />,
      href: e.$.agent,
      download: `${e.id}.json`,
    }] : []),
  ], [kind, e.id, e.$.agent, favOn, compareOn]);

  const iconItems = useMemo(() => items.map(item => ({ ...item, iconOnly: true })), [items]);
  const menuItems = useMemo<ButtonGroupMenuItem[]>(() => items.map(item => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    onSelect: item.onSelect,
    href: item.href,
    download: item.download,
    active: item.pressed,
  })), [items]);

  const hasActions = Boolean(actions);
  useLayoutEffect(() => {
    const box = boxRef.current;
    const sizer = measureGroupRef.current;
    const extra = extraRef.current;
    if (!box || !sizer) return;
    const measure = () => {
      const available = box.clientWidth;
      if (!available) return;
      const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
      const groupWidth = sizer.offsetWidth;
      const extraWidth = extra ? extra.offsetWidth + gap : 0;
      const needed = groupWidth + extraWidth + (inTopbar ? 0 : MIN_ACTION_GAP) + (compactRef.current ? 4 : 0);
      const next = needed > available;
      if (compactRef.current !== next) {
        compactRef.current = next;
        setCompact(next);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(sizer);
    if (extra) observer.observe(extra);
    return () => observer.disconnect();
  }, [hasActions, inTopbar]);

  return (
    <div ref={boxRef} className="detail-actions" data-detail-transition="">
      <ButtonGroup
        className="detail-actions-group"
        label="条目操作"
        size="sm"
        collapseLabels={false}
        items={!compact ? items : inTopbar ? iconItems : []}
        menu={compact && !inTopbar ? { label: "更多操作", icon: <Ellipsis aria-hidden="true" />, items: menuItems } : undefined}
      />
      {actions ? <div ref={extraRef} className="detail-actions-extra">{actions}</div> : null}
      <div inert aria-hidden="true" style={{ position: "absolute", top: 0, left: 0, width: 0, height: 0, overflow: "hidden", visibility: "hidden", pointerEvents: "none" }}>
        <div ref={measureGroupRef} style={{ width: "max-content" }}>
          <ButtonGroup className="detail-actions-group" label="条目操作" size="sm" collapseLabels={false} items={items} style={{ width: "max-content", maxWidth: "none" }} />
        </div>
      </div>
    </div>
  );
}

export interface DetailLayoutProps {
  kind: Kind;
  e: Entry;
  subtitle?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  /** 左侧（宽屏）或顶部（窄屏）的 Demo 舞台。 */
  stage?: ReactNode;
  children: ReactNode;
}

function topbarSlots() {
  if (!matchMedia("(min-width: 1024px)").matches) return null;
  const breadcrumb = document.getElementById("detail-breadcrumb");
  const tools = document.getElementById("detail-tools");
  return breadcrumb && tools ? { breadcrumb, tools } : null;
}

export function DetailLayout({ kind, e, subtitle, meta, actions, stage, children }: DetailLayoutProps) {
  const [topbar, setTopbar] = useState(topbarSlots);
  useLayoutEffect(() => {
    const wide = matchMedia("(min-width: 1024px)");
    const update = () => setTopbar(topbarSlots());
    if (!topbar && wide.matches) update();
    wide.addEventListener("change", update);
    return () => wide.removeEventListener("change", update);
  }, []);
  const root = useRef<HTMLDivElement>(null);
  const query = useRoute().params.get("find") ?? "";
  const field = query ? bestField(entryIndex(e).fields, terms(query)) : undefined;
  const content = useRef<HTMLDivElement>(null);
  const metaRef = useRef<HTMLDivElement>(null);
  const hasMeta = Boolean(meta);
  useScrollFade(metaRef, [e, hasMeta]);
  const [sections, setSections] = useState<{ id: string; title: string }[]>([]);
  useLayoutEffect(() => {
    const nodes = content.current?.querySelectorAll<HTMLElement>(":scope > .section");
    setSections([...(nodes ?? [])].filter(n => n.childElementCount > 1).map(n => ({ id: n.id.replace(/^sec-/, ""), title: n.dataset.section ?? "" })));
  }, [e]);
  // 当前章节：最后一个顶部已越过吸顶章节条下沿的小节。
  const [active, setActive] = useState<string>();
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const nodes = [...(content.current?.querySelectorAll<HTMLElement>(":scope > .section") ?? [])].filter(n => n.childElementCount > 1);
      const line = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sticky-top")) || 0) + 120;
      let cur = nodes[0];
      for (const n of nodes) if (n.getBoundingClientRect().top <= line) cur = n;
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) cur = nodes[nodes.length - 1];
      setActive(cur?.id.replace(/^sec-/, ""));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    const observer = new ResizeObserver(update);
    if (content.current) observer.observe(content.current);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { observer.disconnect(); window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, [e, sections]);
  const selected = useRoute().params;
  const preview = useEffectiveTheme() === "dark" && e.$.previewDark || e.$.preview;
  const cover = preview && !selected.has("source") && !selected.has("demo")
    ? new URL(window.MotionAtlasAssets?.resolve(preview) ?? preview, document.baseURI).href
    : null;
  const back = history.state?.atlasList;
  useLayoutEffect(() => {
    const host = topbar?.breadcrumb ?? root.current?.querySelector(".detail-head");
    host?.querySelector("nav li:last-child")?.setAttribute("data-detail-transition", "");
  }, [topbar, e]);
  const breadcrumb = <Breadcrumb ariaLabel="位置" items={[{ label: KIND_NAME[kind], href: back?.hash ?? `#/${kind}`, onClick: event => {
    if (!back || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.back();
  } }, { label: String(e.order).padStart(3, "0") }]} />;
  const tools = <>
    <DetailActions kind={kind} e={e} actions={actions} inTopbar={!!topbar} />
    <Neighbors kind={kind} e={e} />
  </>;
  return (
    <div ref={root} className="page detail-page" data-has-stage={stage ? "" : undefined}>
      <header className="detail-head">
        {topbar ? createPortal(breadcrumb, topbar.breadcrumb) : breadcrumb}
        {topbar ? createPortal(tools, topbar.tools) : tools}
      </header>
      <div className="detail-sheet">
        <div className="detail-head-main">
          <h1>{e.title}</h1>
          {subtitle ? <p className="detail-sub">{subtitle}</p> : null}
          {meta ? <div ref={metaRef} className="detail-meta scroll-fade">{meta}</div> : null}
        </div>
        {query && <SearchPosition root={root} field={field} content={e} />}
        <div className="detail-body">
          {stage ? <div className="detail-stage" style={cover ? { ["--stage-position" as string]: previewPosition(e), ["--stage-preview" as string]: `url("${cover}")` } : undefined}>{stage}</div> : null}
          <div className="detail-content">
            <SectionNav sections={sections} active={active} />
            <div ref={content} className="detail-sections">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
