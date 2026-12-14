import { KIND_SINGULAR, type AtlasData, type Entry, type Kind } from "./types";

interface Ref { kind: string; id: string; note?: string }
interface Related { kind: Kind; id: string; note?: string }

export function relatedEntries(data: AtlasData, kind: Kind, entry: Entry) {
  const list = new Map<string, Related>();
  const add = (target: Kind, id: string, note?: string) => {
    const key = `${target}:${id}`;
    if ((target === kind && id === entry.id) || list.has(key)) return;
    list.set(key, { kind: target, id, note });
  };

  // 只读取当前条目的直接关系。巧思搭配与冲突留在组合关系中。
  if (kind === "patterns") {
    for (const source of entry.sources) add("cases", source.caseId);
    for (const other of data.cases) if (other.patternIds?.includes(entry.id)) add("cases", other.id);
  } else {
    if (kind === "cases") {
      for (const id of entry.patternIds ?? []) add("patterns", id);
      for (const pattern of data.patterns) {
        if (pattern.sources.some((source: { caseId: string }) => source.caseId === entry.id)) add("patterns", pattern.id);
      }
    }
    for (const ref of (entry.relatedEntries ?? []) as Ref[]) {
      const target = KIND_SINGULAR[ref.kind] ?? ref.kind;
      if (target === "cases" || target === "materials") add(target, ref.id, ref.note);
    }
    for (const target of ["cases", "materials"] as const) {
      for (const other of data[target]) {
        if (other.relatedEntries?.some((r: Ref) => (KIND_SINGULAR[r.kind] ?? r.kind) === kind && r.id === entry.id)) {
          add(target, other.id, other.summary);
        }
      }
    }
  }
  return [...list.values()];
}
