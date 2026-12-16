import { useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DetailReady } from "./StageCover";
import { ButtonGroup, type ButtonGroupItem } from "@/registry/components/button-group/button-group";

export function StageNote({ title, children }: { title?: string; children: string }) {
  return <p className="locate-note">{title && <strong>{title}</strong>}{children}</p>;
}

interface ToolbarProps {
  viewport?: ReactNode | ((compact: boolean) => ReactNode);
  content?: ReactNode;
  items: ButtonGroupItem[];
}

export function StageToolbar(props: ToolbarProps) {
  const ready = useContext(DetailReady);
  return <div className="stage-tools-slot">{ready && <ToolbarControls {...props} />}</div>;
}

function ToolbarControls({ viewport, content, items }: ToolbarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const fullViewportRef = useRef<HTMLDivElement>(null);
  const fullGroupRef = useRef<HTMLDivElement>(null);
  const iconGroupRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<() => void>(undefined);
  const [layout, setLayout] = useState({ compactActions: false, compactViewport: false });
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const renderViewport = typeof viewport === "function" ? viewport : undefined;
  const staticViewport = typeof viewport === "function" ? undefined : viewport;
  const hasViewport = Boolean(viewport);
  const hasContent = Boolean(content);
  const iconItems = useMemo(() => items.map(item => ({ ...item, iconOnly: true })), [items]);
  useLayoutEffect(() => {
    const bar = ref.current!;
    const body = contentRef.current;
    const fullViewport = fullViewportRef.current;
    const fullGroup = fullGroupRef.current!;
    const iconGroup = iconGroupRef.current!;
    const measure = () => {
      const available = bar.getBoundingClientRect().width;
      if (!available) return;
      const wasCompact = bar.hasAttribute("data-compact");
      if (wasCompact) bar.removeAttribute("data-compact");
      if (body) {
        body.style.flex = "none";
        body.style.width = "min-content";
      }
      const contentWidth = body?.getBoundingClientRect().width ?? 0;
      const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
      if (body) {
        body.style.removeProperty("flex");
        body.style.removeProperty("width");
      }
      if (wasCompact) bar.setAttribute("data-compact", "");
      const viewportWidth = fullViewport?.getBoundingClientRect().width ?? 0;
      const fullWidth = fullGroup.getBoundingClientRect().width;
      const iconWidth = iconGroup.getBoundingClientRect().width;
      const singleGap = gap * (Number(hasViewport) + Number(hasContent));
      const singleFull = viewportWidth + contentWidth + fullWidth + singleGap;
      const singleIcon = viewportWidth + contentWidth + iconWidth + singleGap;
      // 始终保持单行：先将右侧操作收起为纯图标，若仍不足再把左侧比例切换也收起为图标。
      const compactActions = singleFull + (layoutRef.current.compactActions ? 4 : 0) > available;
      const compactViewport = singleIcon + (layoutRef.current.compactViewport ? 4 : 0) > available;
      if (layoutRef.current.compactActions !== compactActions || layoutRef.current.compactViewport !== compactViewport) {
        const next = { compactActions, compactViewport };
        layoutRef.current = next;
        setLayout(next);
      }
    };
    measureRef.current = measure;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    if (body) observer.observe(body);
    if (fullViewport) observer.observe(fullViewport);
    observer.observe(fullGroup);
    observer.observe(iconGroup);
    return () => {
      measureRef.current = undefined;
      observer.disconnect();
    };
  }, [hasViewport, hasContent]);
  useLayoutEffect(() => { measureRef.current?.(); }, [viewport, content, items]);
  return <div ref={ref} className="stage-toolbar" data-compact={layout.compactViewport ? "" : undefined} role="toolbar" aria-label="舞台工具栏">
    {hasViewport ? <div className="stage-viewport">{renderViewport ? renderViewport(layout.compactViewport) : staticViewport}</div> : null}
    {content ? <div ref={contentRef} className="stage-content">{content}</div> : null}
    <ButtonGroup label="Demo 操作" size="md" collapseLabels={false} className="stage-actions" items={layout.compactActions ? iconItems : items} />
    <div inert aria-hidden="true" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", visibility: "hidden", pointerEvents: "none" }}>
      {hasViewport ? (
        <div ref={fullViewportRef} style={{ width: "max-content" }}>
          {renderViewport ? renderViewport(false) : staticViewport}
        </div>
      ) : null}
      <div ref={fullGroupRef} style={{ width: "max-content" }}>
        <ButtonGroup label="Demo 操作" size="md" collapseLabels={false} items={items} style={{ width: "max-content", maxWidth: "none" }} />
      </div>
      <div ref={iconGroupRef} style={{ width: "max-content" }}>
        <ButtonGroup label="Demo 操作" size="md" collapseLabels={false} items={iconItems} style={{ width: "max-content", maxWidth: "none" }} />
      </div>
    </div>
  </div>;
}
