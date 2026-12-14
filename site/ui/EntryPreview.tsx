import { useEffectiveTheme } from "../core/store";
import type { Entry } from "../core/types";

export function EntryPreview({ entry, alt = "" }: { entry: Entry; alt?: string }) {
  const dark = useEffectiveTheme() === "dark";
  const src = dark && entry.$.previewDark || entry.$.preview;
  return src ? <img src={src} alt={alt} loading="lazy" decoding="async" /> : null;
}
