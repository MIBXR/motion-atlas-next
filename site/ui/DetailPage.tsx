import { bestField, entryIndex, terms } from "../core/search";
import { SearchPosition } from "./search-results";
import { createPortal } from "react-dom";
import { LinkButton } from "@/ui/LinkButton";
import { Button } from "@/registry/components/button/button";
import { ButtonGroup, type ButtonGroupItem, type ButtonGroupMenuItem } from "@/registry/components/button-group/button-group";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EmptyState } from "@/registry/components/empty-state/empty-state";
import { Breadcrumb } from "@/registry/components/breadcrumb/breadcrumb";
import { ChevronLeft, ChevronRight, Download, Ellipsis, GitCompareArrows, Star } from "./icons";
import { href, useRoute } from "../core/router";
import { publishedSourceUrls } from "../core/markdown";
import { downloadText } from "../core/open-text";
import { toggleCompare, toggleFavorite, useCompare, useFavorites } from "../core/store";
import { KIND_NAME, type Entry, type Kind } from "../core/types";
import { DetailPhase, DetailReady, StageEntry, useDetailReady } from "./StageCover";
import { RenderGate } from "./RenderGate";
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
    <div className="neighbors">
      {prev ? <LinkButton variant="secondary" size="sm" href={href(`/${kind}/${prev.id}`)} aria-label={`上一条：${prev.title}`} title={prev.title}><ChevronLeft /></LinkButton> : <Button variant="secondary" size="sm" aria-label="上一条" title="已是第一条" disabled><ChevronLeft /></Button>}
      {next ? <LinkButton variant="secondary" size="sm" href={href(`/${kind}/${next.id}`)} aria-label={`下一条：${next.title}`} title={next.title}><ChevronRight /></LinkButton> : <Button variant="secondary" size="sm" aria-label="下一条" title="已是最后一条" disabled><ChevronRight /></Button>}
    </div>
  );
}

/** 没有可运行样例、只有画廊的素材：画廊放在左栏，其余说明在右栏。左栏随页面滚动，不吸顶。 */
export function GalleryStage({ e, children }: { e: Entry; children: ReactNode }) {
  const ready = useContext(DetailReady);
  return (
    <section className="gallery-stage" aria-label="画廊">
      <header className="section-head"><h2>画廊 <span className="muted">{e.gallery.length}</span></h2></header>
      {ready && children}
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
  const measureRef = useRef<() => void>(undefined);
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(compact);
  compactRef.current = compact;

  const bundle = e.$.agent;
  const remote = bundle && publishedSourceUrls(bundle)?.raw;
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
    ...(bundle ? [{
      id: "agent",
      label: "Agent 资料包",
      icon: <Download aria-hidden="true" />,
      ...(remote
        ? { onSelect: () => { void downloadText(remote, `${e.id}.json`); } }
        : { href: bundle, download: `${e.id}.json` }),
    }] : []),
  ], [kind, e.id, bundle, remote, favOn, compareOn]);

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
      const groupWidth = sizer.getBoundingClientRect().width;
      const extraWidth = extra ? extra.getBoundingClientRect().width + gap : 0;
      const needed = groupWidth + extraWidth + MIN_ACTION_GAP + (compactRef.current ? 4 : 0);
      const next = needed > available;
      if (compactRef.current !== next) {
        compactRef.current = next;
        setCompact(next);
      }
    };
    measureRef.current = measure;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(sizer);
    if (extra) observer.observe(extra);
    return () => {
      measureRef.current = undefined;
      observer.disconnect();
    };
  }, [hasActions, inTopbar]);

  useLayoutEffect(() => { measureRef.current?.(); }, [items]);

  return (
    <div ref={boxRef} className="detail-actions">
      <ButtonGroup
        className="detail-actions-group"
        label="条目操作"
        size="sm"
        collapseLabels={inTopbar}
        items={compact && !inTopbar ? [] : items}
        menu={compact && !inTopbar ? { label: "更多操作", icon: <Ellipsis aria-hidden="true" />, items: menuItems } : undefined}
      />
      {actions ? <div ref={extraRef} className="detail-actions-extra">{actions}</div> : null}
      {!inTopbar && <div inert aria-hidden="true" style={{ position: "absolute", top: 0, left: 0, width: 0, height: 0, overflow: "hidden", visibility: "hidden", pointerEvents: "none" }}>
        <div ref={measureGroupRef} style={{ width: "max-content" }}>
          <ButtonGroup className="detail-actions-group" label="条目操作" size="sm" collapseLabels={false} items={items} style={{ width: "max-content", maxWidth: "none" }} />
        </div>
      </div>}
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
  const phase = useContext(DetailPhase);
  const ready = useDetailReady(phase);
  const [topbar, setTopbar] = useState(topbarSlots);
  useLayoutEffect(() => {
    const wide = matchMedia("(min-width: 1024px)");
    const update = () => setTopbar(topbarSlots());
    if (wide.matches && !topbar) update();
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
    if (!ready) return;
    const nodes = content.current?.querySelectorAll<HTMLElement>(":scope > .section");
    setSections([...(nodes ?? [])].filter(n => n.childElementCount > 1).map(n => ({ id: n.id.replace(/^sec-/, ""), title: n.dataset.section ?? "" })));
  }, [e, ready]);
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
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, [e, sections]);
  const back = history.state?.atlasList;
  const breadcrumb = <Breadcrumb ariaLabel="位置" items={[{ label: KIND_NAME[kind], href: back?.hash ?? `#/${kind}`, onClick: event => {
    if (!back || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.back();
  } }, { label: String(e.order).padStart(3, "0") }]} />;
  const tools = !ready ? <div className="detail-actions-slot" /> : <>
    <DetailActions kind={kind} e={e} actions={actions} inTopbar={!!topbar} />
    <Neighbors kind={kind} e={e} />
  </>;
  return (
    <div ref={root} className="page detail-page" data-has-stage={stage ? "" : undefined}>
      <header className="detail-head">
        {topbar ? createPortal(breadcrumb, topbar.breadcrumb) : breadcrumb}
        {topbar ? createPortal(tools, topbar.tools) : tools}
        <div className="detail-head-main">
          <h1>{e.title}</h1>
          {subtitle ? <p className="detail-sub">{subtitle}</p> : null}
          {meta ? <div ref={metaRef} className="detail-meta scroll-fade">{meta}</div> : null}
        </div>
      </header>
      {phase === "active" && ready && query && <SearchPosition root={root} field={field} content={e} />}
      <div className="detail-body">
        {stage && <div className="detail-stage">
          <StageEntry value={e}><DetailReady value={ready}>{
            e.renderLoad?.heavy
              ? <RenderGate key={kind + "/" + e.id} kind={kind} load={e.renderLoad}>{stage}</RenderGate>
              : stage
          }</DetailReady></StageEntry>
        </div>}
        <div className="detail-content">
          <SectionNav sections={sections} active={active} />
          <div ref={content} className="detail-sections">{ready && children}</div>
        </div>
      </div>
    </div>
  );
}
