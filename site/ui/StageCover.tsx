import { createContext, startTransition, useContext, useEffect, useRef, useState } from "react";
import type { Entry } from "../core/types";
import { previewPosition, usePreviewSource } from "./EntryPreview";
import { canAnimate, fitWholeCover } from "./card-transition";

export type Phase = "opening" | "active" | "closing";
export const DetailPhase = createContext<Phase>("active");
export const DetailReady = createContext(true);
export const StageEntry = createContext<Entry | null>(null);

// 标题、舞台边界和 iframe 先挂载，说明、画廊和工具栏在首帧之后补齐。
export function useDetailReady(phase: Phase) {
  const [ready, setReady] = useState(phase === "active");
  useEffect(() => {
    if (ready || phase === "closing") return;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => startTransition(() => setReady(true)));
    });
    return () => cancelAnimationFrame(raf);
  }, [ready, phase]);
  return ready;
}

export function StageCover() {
  const entry = useContext(StageEntry);
  const src = usePreviewSource(entry);
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const node = image.current;
    if (!node) return;
    const update = () => {
      node.style.visibility = node.complete && !node.naturalWidth ? "hidden" : "";
      if (node.naturalWidth && node.clientHeight) {
        node.toggleAttribute("data-fit", fitWholeCover(node.naturalWidth / node.naturalHeight, node.clientWidth / node.clientHeight));
      }
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener("load", update);
    node.addEventListener("error", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("load", update);
      node.removeEventListener("error", update);
    };
  }, [src]);
  if (!src || !entry || !canAnimate()) return null;
  return <img ref={image} className="stage-cover" alt="" draggable={false} src={src}
    style={{ objectPosition: previewPosition(entry) }} />;
}
