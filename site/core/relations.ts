import { KIND_SINGULAR, type AtlasData, type Entry, type Kind } from "./types";

interface Ref { kind: string; id: string; note?: string }

export function relatedEntries(data: AtlasData, kind: Kind, entry: Entry) {
  const related = new Map<string, { kind: Kind; id: string; note?: string }>();
  // 巧思与案例由 sources 和 patternIds 连接，搭配关系由 composition 表达。
  if (kind !== "patterns") {
    for (const ref of (entry.relatedEntries ?? []) as Ref[]) {
      const target = KIND_SINGULAR[ref.kind] ?? ref.kind;
      if (target === "cases" || target === "materials") {
        related.set(`${target}:${ref.id}`, { kind: target, id: ref.id, note: ref.note });
      }
    }
    for (const target of ["cases", "materials"] as const) {
      for (const other of data[target]) {
        const key = `${target}:${other.id}`;
        if (entry === other || related.has(key)) continue;
        if (other.relatedEntries?.some((r: Ref) => (KIND_SINGULAR[r.kind] ?? r.kind) === kind && r.id === entry.id)) {
          related.set(key, { kind: target, id: other.id, note: other.summary });
        }
      }
    }
  }
  return [...related.values()];
}
