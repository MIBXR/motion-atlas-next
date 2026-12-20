import { useEffect, useRef } from "react";
import type { Kind } from "@/core/types";
import { useEffectiveTheme } from "@/core/store";
import { animateMiniature } from "./miniature";
import { birdScene, drawBirds, films } from "./Birds";
import { Pet } from "./petMarks";

const offset = { home: 2.98, cases: 2.3, patterns: 17.76, materials: 8.81 };

export function DotPets({ kind }: { kind?: Kind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useEffectiveTheme();
  useEffect(() => {
    const node = canvas.current!;
    const header = node.closest("header")!;
    const active = [new Pet(), new Pet()];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let press: { id: number; x: number; y: number; pet: Pet } | undefined;
    let time = 0, previous: HTMLImageElement | undefined;
    const animation = animateMiniature(node, 60, (ctx, w, h, t) => {
      ctx.clearRect(0, 0, w, h);
      time = t + offset[kind ?? "home"];
      const scene = birdScene(time);
      for (const pet of active) {
        pet.points.length = 0;
        if (scene.film.image !== previous) pet.tapped = -Infinity;
      }
      if (scene.film.image !== previous) cancel();
      previous = scene.film.image;
      drawBirds(ctx, w, h, time, scene, active, theme === "light");
    });

    function pick(event: PointerEvent) {
      if (reduced.matches || (event.target as Element).closest("button, a, input")) return;
      const rect = node.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      if (x < 0 || x > rect.width || y < 0 || y > rect.height) return;
      let best = (event.pointerType === "touch" ? 10 : 5) ** 2;
      let hit: Pet | undefined;
      for (const pet of active) {
        const d = pet.distance(x, y);
        if (d < best) { best = d; hit = pet; }
      }
      if (hit && time - hit.tapped >= 2.5) return { pet: hit };
    }
    function down(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return;
      const hit = pick(event);
      press = hit && { ...hit, id: event.pointerId, x: event.clientX, y: event.clientY };
    }
    function cancel() {
      press = undefined;
    }
    function tap(event: PointerEvent) {
      if (press?.id !== event.pointerId) return;
      const { x, y, pet } = press;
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
    for (const film of films) film.addEventListener("load", animation.refresh);
    return () => {
      header.removeEventListener("pointerdown", down);
      header.removeEventListener("pointerup", tap);
      header.removeEventListener("pointercancel", cancel);
      header.removeEventListener("pointermove", hover);
      header.style.cursor = "";
      for (const film of films) film.removeEventListener("load", animation.refresh);
      animation.stop();
    };
  }, [kind, theme]);
  return <span className="dot-pets" aria-hidden="true"><canvas ref={canvas} /></span>;
}
