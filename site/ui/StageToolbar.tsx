import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ButtonGroup, type ButtonGroupItem } from "@/registry/components/button-group/button-group";

export function StageToolbar({ viewport, content, items }: { viewport?: ReactNode; content?: ReactNode; items: ButtonGroupItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const groupMeasureRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<() => void>(undefined);
  const narrowRef = useRef(false);
  const [narrow, setNarrow] = useState(false);
  const hasViewport = Boolean(viewport);
  const hasContent = Boolean(content);
  useLayoutEffect(() => {
    const bar = ref.current!;
    const view = viewportRef.current;
    const fill = contentRef.current;
    const group = groupMeasureRef.current!.firstElementChild!;
    const measure = () => {
      const available = bar.getBoundingClientRect().width;
      const collapsed = bar.hasAttribute("data-narrow");
      if (collapsed) bar.removeAttribute("data-narrow");
      if (fill) {
        fill.style.flex = "none";
        fill.style.width = "max-content";
      }
      const viewportWidth = view?.getBoundingClientRect().width ?? 0;
      const contentWidth = fill?.getBoundingClientRect().width ?? 0;
      const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
      const required = viewportWidth + contentWidth + group.getBoundingClientRect().width +
        gap * (Number(hasViewport) + Number(hasContent));
      if (fill) {
        fill.style.removeProperty("flex");
        fill.style.removeProperty("width");
      }
      if (collapsed) bar.setAttribute("data-narrow", "");
      const next = required + (narrowRef.current ? 4 : 0) > available;
      if (next === narrowRef.current) return;
      narrowRef.current = next;
      setNarrow(next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    if (view) observer.observe(view);
    if (fill) observer.observe(fill);
    observer.observe(group);
    measureRef.current = measure;
    return () => observer.disconnect();
  }, [hasViewport, hasContent]);
  useLayoutEffect(() => { measureRef.current?.(); }, [items, content, viewport]);
  return <div ref={ref} className="stage-toolbar" data-narrow={narrow ? "" : undefined} role="toolbar" aria-label="舞台工具栏">
    {viewport ? <div ref={viewportRef} className="stage-viewport">{viewport}</div> : null}
    {content ? <div ref={contentRef} className="stage-content">{content}</div> : null}
    <ButtonGroup label="Demo 操作" size="md" collapseLabels={false} className="stage-actions" items={narrow ? items.map(item => ({ ...item, iconOnly: true })) : items} />
    <div ref={groupMeasureRef} aria-hidden="true" inert style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", visibility: "hidden" }}>
      <ButtonGroup label="Demo 操作" size="md" collapseLabels={false} items={items} style={{ width: "max-content", maxWidth: "none" }} />
    </div>
  </div>;
}
