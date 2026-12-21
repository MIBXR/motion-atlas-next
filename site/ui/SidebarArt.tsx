import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { Button } from "@/registry/components/button/button";
import { animateMiniature, observeMiniature } from "./miniature";
import { flow } from "./paintings";
import type { landscape } from "./landscape";
import piece from "./vigil/piece.js?url";

const works = ["日落金沙", "星图", "渐变流"];
const starMap = `<!doctype html><script src="${piece}"></script><script>
  window.__vigilParams = { embed: 1, pad: 0, res: 360, fps: 24, speed: 2.4, shape: "rings", palette: "rose" };
  document.write(window.PIECE_HTML);
</script><script>
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const lab = window.__lab;
  const H = lab.scene.H;
  lab.dropStone(.18 + Math.random() * .22, H / 2 - Math.random() * .1);
  lab.dropStone(.59 + Math.random() * .22, H / 2 + Math.random() * .1);
  let timer, visible = false;
  function sync() {
    clearTimeout(timer);
    const playing = visible && !document.hidden;
    lab.pause(!playing);
    if (playing && reduce.matches) timer = setTimeout(() => lab.pause(true), 950);
  }
  reduce.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  addEventListener("pointerup", sync);
  addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      lab.dropStone(.5, H / 2);
      sync();
    }
  });
  addEventListener("message", event => {
    if (event.source !== parent || typeof event.data?.playStars !== "boolean") return;
    visible = event.data.playStars;
    sync();
  });
  // Vigil 在第二个动画帧绘制首屏，暂停后保留画面供切换时直接显示。
  requestAnimationFrame(() => requestAnimationFrame(() => {
    sync();
    parent.postMessage("stars-ready", "*");
  }));
</script>`;

function position(event: MouseEvent) {
  if (event.type === "click" && !event.detail) return { x: 100, y: 54 };
  const b = event.currentTarget.getBoundingClientRect();
  return { x: (event.clientX - b.left) * 200 / b.width, y: 54 + (event.clientY - b.top - b.height / 2) * 200 / b.width };
}

function CanvasArt({ terrain, select }: { terrain: boolean; select: (index: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const camera = useRef<ReturnType<typeof landscape> | null>(null);
  const stream = useRef<ReturnType<typeof flow> | null>(null);
  const playback = useRef<ReturnType<typeof animateMiniature>>(null);

  useEffect(() => {
    const surface = canvas.current!;
    if (terrain) {
      let loading = false, closed = false;
      const animation = observeMiniature(surface, 18, (_, __, time) => {
        if (camera.current) return camera.current.draw(time);
        if (loading) return;
        loading = true;
        import("./landscape").then(({ landscape }) => {
          if (closed) return;
          camera.current = landscape(surface);
          animation.refresh();
        }).catch(() => { if (!closed) select(2); });
      });
      playback.current = animation;
      return () => {
        closed = true;
        animation.stop();
        camera.current?.dispose();
        camera.current = null;
      };
    }
    const animation = animateMiniature(surface, 30, (ctx, width, height, time) => {
      stream.current ??= flow();
      ctx.save();
      const scale = width / 200;
      ctx.translate(0, (height - scale * 108) / 2);
      ctx.scale(scale, scale);
      stream.current.draw(ctx, time);
      ctx.restore();
    });
    playback.current = animation;
    return () => {
      animation.stop();
      stream.current = null;
    };
  }, [terrain, select]);

  return <>
    <canvas ref={canvas} aria-hidden="true" />
    <Button variant="ghost" size="sm" className="art-surface" data-camera={terrain || undefined}
      aria-label={terrain ? works[0] + "，拖动或使用方向键旋转视角" : "渐变流，移动指针扰动像素"}
      onKeyDown={event => {
        if (!terrain || !event.key.startsWith("Arrow")) return;
        event.preventDefault();
        camera.current?.rotate(event.key === "ArrowLeft" ? -10 : event.key === "ArrowRight" ? 10 : 0,
          event.key === "ArrowUp" ? -10 : event.key === "ArrowDown" ? 10 : 0);
        playback.current?.refresh();
      }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY };
        stream.current?.hover(position(event));
      }}
      onPointerMove={event => {
        const last = drag.current;
        if (last && event.currentTarget.hasPointerCapture(event.pointerId)) {
          camera.current?.rotate(event.clientX - last.x, event.clientY - last.y);
          drag.current = { x: event.clientX, y: event.clientY };
        }
        stream.current?.hover(position(event));
        playback.current?.preview();
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerLeave={() => { stream.current?.hover(null); playback.current?.preview(); }}
      onClick={event => {
        if (event.detail === 0) stream.current?.hover(position(event));
        playback.current?.preview();
      }} />
  </>;
}

export function SidebarArt() {
  const [canvasIndex, setCanvasIndex] = useState(0);
  const [starsSelected, setStarsSelected] = useState(false);
  const [stage, setStage] = useState<"idle" | "loading" | "ready">("idle");
  const [visible, setVisible] = useState(false);
  const gallery = useRef<HTMLDivElement>(null);
  const stars = useRef<HTMLIFrameElement>(null);
  const showStars = starsSelected && stage === "ready";
  const playStars = visible && showStars;

  useEffect(() => {
    const view = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    view.observe(gallery.current!);
    return () => view.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || stage !== "idle" || !window.requestIdleCallback) return;
    const idle = requestIdleCallback(() => setStage("loading"));
    return () => cancelIdleCallback(idle);
  }, [visible, stage]);

  useLayoutEffect(() => {
    function sync() {
      stars.current?.contentWindow?.postMessage({ playStars }, "*");
    }
    function ready(event: MessageEvent) {
      if (event.source !== stars.current?.contentWindow || event.data !== "stars-ready") return;
      setStage("ready");
      if (playStars) sync();
    }
    sync();
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, [playStars]);

  function select(i: number) {
    setStarsSelected(i === 1);
    if (i !== 1) setCanvasIndex(i);
    else if (stage === "idle") setStage("loading");
  }

  return (
    <div ref={gallery} className="sidebar-art" role="group" aria-label="侧栏画廊">
      {stage !== "idle" && <div className="art-stars" inert={!playStars}>
        <iframe ref={stars} sandbox="allow-scripts" title="星图，点击生成星球" srcDoc={starMap} />
      </div>}
      {!showStars && <CanvasArt key={canvasIndex} select={setCanvasIndex} terrain={canvasIndex === 0} />}
      <div className="art-switch">
        {works.map((title, i) => (
          <Button variant="ghost" size="sm" key={title} aria-label={title} title={title}
            aria-pressed={(starsSelected ? 1 : canvasIndex) === i} onClick={() => select(i)} />
        ))}
      </div>
    </div>
  );
}
