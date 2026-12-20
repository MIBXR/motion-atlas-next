import { useEffect, useLayoutEffect, useRef } from "react";
import type { Kind } from "@/core/types";
import { petPlayback } from "./petPlayback";
import { effectiveTheme, useEffectiveTheme } from "@/core/store";
import { animateMiniature } from "./miniature";
import { drawBird, scenes } from "./Birds";
import { Pet } from "./petMarks";
import { blossom } from "./Sprig";

export function DotPets({ kind }: { kind?: Kind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useEffectiveTheme();
  const repaint = useRef<() => void>(null);
  useLayoutEffect(() => repaint.current?.(), [theme]);
  useEffect(() => {
    const node = canvas.current!;
    const play = petPlayback(scenes, kind ?? "home");
    const header = node.closest("header")!;
    const pet = new Pet();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let press: { id: number; x: number; y: number } | undefined;
    let time = 0, previous = -1;
    const animation = animateMiniature(node, 60, (ctx, w, h, t) => {
      ctx.clearRect(0, 0, w, h);
      time = t;
      const { scene, age, visit } = play(t);
      pet.points.length = 0;
      if (visit !== previous) {
        cancel();
        pet.tapped = -Infinity;
        previous = visit;
        header.style.cursor = "";
      }
      drawBird(ctx, w, h, scene, age, visit, time, pet, effectiveTheme() === "light");
    });
    repaint.current = animation.refresh;

    function pick(event: PointerEvent) {
      if (reduced.matches || (event.target as Element).closest("button, a, input")) return;
      const rect = node.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      if (x < 0 || x > rect.width || y < 0 || y > rect.height) return;
      const radius = event.pointerType === "touch" ? 10 : 5;
      return time - pet.tapped >= 1.8 && pet.distance(x, y) < radius ** 2;
    }
    function down(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return;
      press = pick(event) ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined;
    }
    function cancel() {
      press = undefined;
    }
    function tap(event: PointerEvent) {
      if (press?.id !== event.pointerId) return;
      const { x, y } = press;
      cancel();
      if (Math.hypot(event.clientX - x, event.clientY - y) > 9 || !window.getSelection()?.isCollapsed) return;
      if (!pet.points.length) return;
      pet.tapped = time;
      header.style.cursor = "";
    }
    function hover(event: PointerEvent) {
      if (event.pointerType === "mouse") header.style.cursor = pick(event) ? "pointer" : "";
    }
    header.addEventListener("pointerdown", down);
    header.addEventListener("pointerup", tap);
    header.addEventListener("pointercancel", cancel);
    header.addEventListener("pointermove", hover);
    const images = [...scenes.map(scene => scene.image), blossom];
    for (const image of images) image.addEventListener("load", animation.refresh);
    return () => {
      header.removeEventListener("pointerdown", down);
      header.removeEventListener("pointerup", tap);
      header.removeEventListener("pointercancel", cancel);
      header.removeEventListener("pointermove", hover);
      header.style.cursor = "";
      for (const image of images) image.removeEventListener("load", animation.refresh);
      repaint.current = null;
      animation.stop();
    };
  }, [kind]);
  return <span className="dot-pets" aria-hidden="true"><canvas ref={canvas} /></span>;
}
