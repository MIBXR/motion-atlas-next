// 宿主页面只响应用户自己的滚动：Demo iframe 里的 scrollIntoView、focus() 会连带滚动父页面，这里把它撤回。
// 用户输入（滚轮、触摸、按键、指针）或工作台自己的跳转之后的短时间内，滚动照常生效。
const WINDOW_MS = 1200;
let allowUntil = 0;
let guardedY = window.scrollY;

export function allowScroll(ms = WINDOW_MS) { allowUntil = Math.max(allowUntil, performance.now() + ms); }

/** 每条历史记录保存自己的滚动位置；后退、前进回到该记录时恢复，新页面从顶部开始。 */
export function restoreOrTop(y: number | undefined = history.state?.atlasScroll) {
  allowScroll();
  window.scrollTo({ top: typeof y === "number" ? y : 0, behavior: "instant" as ScrollBehavior });
  // 滚动事件可能晚于下一次页面交接，先同步本次恢复的实际位置。
  guardedY = window.scrollY;
}

export function installScrollGuard() {
  history.scrollRestoration = "manual";
  let save = 0;
  const savedY = () => Math.round(history.state?.atlasScroll ?? 0);
  let lastSavedY = savedY();
  const flush = () => {
    clearTimeout(save);
    const current = Math.round(window.scrollY);
    if (current === lastSavedY) return;
    // 展开中的文档滚动量仍属于来源页。
    if (document.querySelector(".page-overlay[data-floating]")) return;
    try {
      history.replaceState({ ...(history.state ?? {}), atlasScroll: current }, "");
      lastSavedY = current;
    } catch { /* 浏览器限制历史写入时，保留上次成功的位置。 */ }
  };
  window.addEventListener("scroll", () => { clearTimeout(save); save = window.setTimeout(flush, 150); }, { passive: true });
  // 点链接或按键离开前立刻记下当前位置，避免停止滚动后 150ms 内跳转时丢失。
  window.addEventListener("pointerdown", flush, { capture: true, passive: true });
  window.addEventListener("keydown", flush, { capture: true, passive: true });
  let pressed = false;
  const capture = { capture: true, passive: true };
  const intent = () => allowScroll();
  const onInput = (event: Event) => { if (event.isTrusted) intent(); };
  const watchInput = (target: Window | Document) => {
    for (const type of ["wheel", "touchstart", "touchmove", "touchend", "keydown", "pointerdown"]) {
      target.addEventListener(type, onInput, capture);
    }
  };
  watchInput(window);
  document.addEventListener("load", ({ target }) => {
    if (target instanceof HTMLIFrameElement && target.contentDocument) watchInput(target.contentDocument);
  }, true);
  // 面包屑返回原列表历史记录，保留该次浏览的筛选和滚动位置。
  let source: { hash: string; target: string } | undefined;
  window.addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const path = location.hash.split("?")[0];
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!link || !/^#\/(cases|patterns|materials)$/.test(path) || !link.hash.startsWith(path + "/")) return;
    flush();
    source = { hash: location.hash, target: link.hash };
  });
  const onNavigation = () => {
    if (source?.target === location.hash) {
      history.replaceState({ ...history.state, atlasList: { hash: source.hash } }, "");
    }
    source = undefined;
    clearTimeout(save);
    lastSavedY = savedY();
    intent();
  };
  window.addEventListener("popstate", onNavigation, capture);
  window.addEventListener("hashchange", onNavigation, capture);
  window.addEventListener("resize", intent, capture);
  window.visualViewport?.addEventListener("resize", intent, { passive: true });
  // 拖动滚动条或选择文字时指针一直按着，按住期间都算用户滚动。
  window.addEventListener("pointerdown", () => { pressed = true; }, { capture: true, passive: true });
  for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, () => { if (pressed) { pressed = false; allowScroll(); } }, { capture: true, passive: true });
  window.addEventListener("scroll", () => {
    const current = window.scrollY;
    if (pressed || performance.now() < allowUntil) {
      guardedY = current;
      // 惯性滚动仍在进行时延长放行时间。
      allowScroll();
      return;
    }
    if (!document.querySelector<HTMLIFrameElement>("main iframe")?.contentDocument) {
      guardedY = current;
      return;
    }
    const { scrollHeight, clientHeight } = document.documentElement;
    const max = Math.max(0, scrollHeight - clientHeight);
    guardedY = Math.max(0, Math.min(guardedY, max));
    const top = Math.max(0, Math.min(current, max));
    if (Math.abs(top - guardedY) > 1) window.scrollTo({ top: guardedY, behavior: "instant" as ScrollBehavior });
  }, { passive: true });
}
