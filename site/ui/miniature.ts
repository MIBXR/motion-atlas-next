type Frame = (ctx: CanvasRenderingContext2D, width: number, height: number, seconds: number) => void;

export function animateMiniature(canvas: HTMLCanvasElement, fps: number, draw: Frame) {
  const ctx = canvas.getContext("2d")!;
  return observeMiniature(canvas, fps, (width, height, elapsed) => {
    const ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw(ctx, width, height, elapsed);
  });
}

export function observeMiniature(canvas: HTMLCanvasElement, fps: number, draw: (width: number, height: number, time: number) => void) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false, width = 0, height = 0;
  let frame = 0, last = 0, elapsed = 0;

  function tick(now: number) {
    if (!last || now - last >= 1000 / fps - 1) {
      if (last) elapsed += (now - last) / 1000;
      last = now;
      draw(width, height, reduced.matches ? 0 : elapsed);
    }
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    last = 0;
    if (visible && width && height && !document.hidden) tick(performance.now());
  }

  const size = new ResizeObserver(([entry]) => {
    ({ width, height } = entry.contentRect);
    refresh();
  });
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  size.observe(canvas);
  view.observe(canvas);
  reduced.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", refresh);
  return {
    refresh,
    preview() {
      if (reduced.matches) refresh();
    },
    stop() {
      cancelAnimationFrame(frame);
      view.disconnect();
      size.disconnect();
      reduced.removeEventListener("change", refresh);
      document.removeEventListener("visibilitychange", refresh);
    },
  };
}
