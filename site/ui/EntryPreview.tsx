import { useEffectiveTheme } from "../core/store";
import type { Entry } from "../core/types";

const leftAligned = new Set([
  "map-pilgrimage", "archive-os", "lemo-silkscreen-poster", "lemo-kino-montage",
  "outro-stat-stack", "boot-typing",
  "stroke-order-equation-sync", "symbol-becomes-real", "count-up-slam", "constructivist-diagonal-montage",
]);

export function previewPosition(entry: Entry) {
  return leftAligned.has(entry.id) ? "15% 50%" : "50% 50%";
}

export function usePreviewSource(entry: Entry | null) {
  const dark = useEffectiveTheme() === "dark";
  return entry && (dark && entry.$.previewDark || entry.$.preview);
}

export function EntryPreview({ entry, alt = "" }: { entry: Entry; alt?: string }) {
  const src = usePreviewSource(entry);
  return src ? <img style={{ objectPosition: previewPosition(entry) }} src={src} alt={alt} loading="lazy" decoding="async" /> : null;
}
