import { useLayoutEffect, type RefObject } from "react";

const DEFAULT_FADE = 28;

/** 为横向滚动容器按溢出距离动态设置左右渐隐遮罩（仅在对应方向仍有内容时启用）。 */
function bindHorizontalFade(el: HTMLElement, fade = DEFAULT_FADE): () => void {
  let alive = true;
  let raf = 0;
  const sync = () => {
    raf = 0;
    if (!alive) return;
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const left = Math.abs(el.scrollLeft);
    const right = Math.max(0, max - left);
    const leftFade = left > 1 ? Math.min(fade, left) : 0;
    const rightFade = right > 1 ? Math.min(fade, right) : 0;
    el.toggleAttribute("data-fade-start", leftFade > 0);
    el.toggleAttribute("data-fade-end", rightFade > 0);
    if (leftFade > 0) el.style.setProperty("--fade-left", `${leftFade}px`);
    else el.style.removeProperty("--fade-left");
    if (rightFade > 0) el.style.setProperty("--fade-right", `${rightFade}px`);
    else el.style.removeProperty("--fade-right");
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(sync); };
  el.addEventListener("scroll", sync, { passive: true });
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
  if (!ro) schedule();
  ro?.observe(el);
  for (const child of el.children) ro?.observe(child);
  const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => {
    for (const child of el.children) ro?.observe(child);
    schedule();
  });
  mo?.observe(el, { childList: true });
  document.fonts?.addEventListener("loadingdone", schedule);
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    el.removeEventListener("scroll", sync);
    document.fonts?.removeEventListener("loadingdone", schedule);
    ro?.disconnect();
    mo?.disconnect();
    el.removeAttribute("data-fade-start");
    el.removeAttribute("data-fade-end");
    el.style.removeProperty("--fade-left");
    el.style.removeProperty("--fade-right");
  };
}

/** 给 React ref 指向的横向滚动容器绑定左右渐隐遮罩。 */
export function useScrollFade(ref: RefObject<HTMLElement | null>, deps: readonly unknown[] = [], fade = DEFAULT_FADE) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return bindHorizontalFade(el, fade);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
