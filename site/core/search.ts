import { relatedEntries } from "./relations";
import { KINDS, type AtlasConfig, type Entry, type Kind } from "./types";
import { href } from "./router";

export interface Field {
  label: string;
  text: string;
  demo?: string;
  source?: string;
  t?: number;
  anchor?: string;
  priority?: number;
}
export interface Sample {
  id: string;
  title: string;
  component?: string;
  group?: string;
  keywords?: string[];
  summary?: string;
  parameters?: { name: string; value: string; note: string }[];
}

const skip = new Set(["$", "id", "order", "demo", "demos", "preview", "previewMobile", "referencePreview", "research", "fidelity", "assetManifest", "url", "sourceFiles", "locator", "entrypoint", "path", "score", "snapshotPath", "snapshotEntry", "replicaPage"]);
const labels: Record<string, string> = {
  summary: "摘要", subtitle: "副标题", tags: "标签", category: "分类", type: "类型", useCases: "适用场景",
  avoid: "避用", constraints: "约束", composition: "构成", mechanism: "机制", trigger: "触发", effect: "效果",
  parameters: "参数", patternIds: "关联巧思", sources: "来源", migration: "迁移", tokens: "设计 Token",
  relatedEntries: "关联条目", install: "安装与取材", demoNote: "样例说明", gallery: "画廊", workflow: "工作流",
  prompt: "Prompt", negativePrompt: "负面 Prompt", license: "许可", upstream: "上游", accent: "强调色", background: "背景色",
  markers: "节拍", style: "画面风格", purpose: "用途", carriers: "载体", tech: "技术", rhythm: "节奏结构", types: "巧思类型",
  focus: "信息重点", timing: "时间与参数", sound: "声音", observations: "画面观察", layers: "画面分层",
  videoPrompt: "视频 Prompt", skillGuide: "Skill 指南", energyNote: "能量口径", energySegments: "能量段", en: "英文名",
};

export function terms(q: string) {
  return [...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean))];
}

export function makeIndex(fields: Field[]) {
  return { fields, text: fields.map(f => f.text).join("\n").toLowerCase() };
}
export type SearchIndex = ReturnType<typeof makeIndex>;

export function accepts(index: SearchIndex, words: string[]) {
  return words.every(word => index.text.includes(word));
}

export function bestField(fields: Field[], words: string[]) {
  if (!words.length) return;
  let best: Field | undefined, score = 0;
  for (const field of fields) {
    const text = field.text.toLowerCase();
    const count = words.reduce((n, word) => n + Number(text.includes(word)), 0);
    const value = count * 10 - (field.priority ?? 3);
    if (value > score) { best = field; score = value; }
    if (count === words.length && field.priority === 0) break;
  }
  return best;
}

export function sampleFields(d: Sample, asResult = false): Field[] {
  const fields: Field[] = [{ label: "样例", text: d.title, demo: d.id, priority: asResult ? 0 : 3 }];
  function add(label: string, text?: string) {
    if (text) fields.push({ label, text, demo: d.id });
  }
  add("样例 ID", d.id);
  add("样例分组", d.group);
  add("组件", d.component);
  add("样例说明", d.summary);
  d.keywords?.forEach(word => add("关键词", word));
  d.parameters?.forEach(p => add("样例参数", [p.name, p.value, p.note].filter(Boolean).join(" · ")));
  return fields;
}

const entries = new WeakMap<Entry, SearchIndex>();
export function entryIndex(e: Entry) { return entries.get(e)!; }
export function matches(e: Entry, words: string[]) {
  return !words.length || accepts(entryIndex(e), words);
}

export function initSearch({ data, facets, cardMeta }: AtlasConfig) {
  const titles = Object.fromEntries(KINDS.map(k => [k, new Map(data[k].map(e => [e.id, e.title]))]));
  for (const kind of KINDS) for (const e of data[kind]) {
    const fields: Field[] = [
      { label: "标题", text: e.title, priority: 0 }, { label: "编号", text: String(e.order).padStart(3, "0"), priority: 1 },
      { label: "ID", text: e.id, priority: 1 },
    ];
    const dict = data.labels[kind];
    for (const facet of facets[kind]) for (const raw of facet.values(e)) {
      const text = facet.display(raw);
      if (text) fields.push({ label: facet.label, text, priority: 1, source: facet.key === "source" ? raw : undefined });
    }
    for (const text of cardMeta(kind, e).chips) if (text && !fields.some(f => f.text === text)) {
      fields.push({ label: "标签", text, priority: 1 });
    }
    function collect(value: unknown, key: string, path: string, target: Partial<Field> = {}) {
      const label = labels[key] ?? "条目资料";
      if (typeof value === "string") {
        if (!value) return;
        const name = dict[path]?.[value] ?? dict[path.replace(/^([^.]+)\./, "$1[].")]?.[value];
        if (typeof name === "string") fields.push({ label, text: name, ...target });
        if (key === "patternIds" || /\.(pairsWellWith|conflicts)$/.test(path)) {
          const title = titles.patterns!.get(value);
          if (title) fields.push({ label: "关联巧思", text: title });
        }
        fields.push({ label, text: value, priority: key === "tags" || key === "subtitle" ? 1 : key === "summary" ? 2 : 3, ...target });
      } else if (Array.isArray(value)) {
        for (const item of value) collect(item, key, path, target);
      } else if (value && typeof value === "object") {
        const obj = value as Record<string, unknown>;
        if (key === "sources" && typeof obj.caseId === "string") target = { source: obj.caseId };
        if ((path === "rhythm.beats" || path === "markers") && typeof obj.t === "number") {
          target = { t: obj.t, label: `节拍 · ${obj.t}s` };
          fields.push({ ...target, label: "节拍", text: `${obj.t}s · ${obj.t.toFixed(2)}s · ${obj.t} 秒` });
        }
        if (key === "skillGuide" && typeof obj.id === "string") fields.push({ label: "Skill ID", text: obj.id });
        for (const [child, part] of Object.entries(obj)) {
          if (!skip.has(child)) collect(part, key, path + "." + child, target);
        }
      }
    }
    for (const [key, value] of Object.entries(e)) if (!skip.has(key) && key !== "title" && key !== "relatedEntries") collect(value, key, key);
    for (const ref of relatedEntries(data, kind, e)) {
      const title = titles[ref.kind]?.get(ref.id);
      if (title) fields.push({ label: "关联条目", text: title });
      if (ref.note) fields.push({ label: "关联条目", text: ref.note });
    }
    if (e.rhythm?.bpm) fields.push({ label: "节奏结构", text: `${e.rhythm.bpm} BPM` });
    if (e.rhythm?.duration) fields.push({ label: "时长", text: `${e.rhythm.duration}s · ${e.rhythm.duration} 秒` });
    if (kind === "cases") for (const pattern of data.patterns) {
      if (!e.patternIds?.includes(pattern.id) && pattern.sources?.some((s: Entry) => s.caseId === e.id)) {
        fields.push({ label: "关联巧思", text: pattern.title });
      }
    }
    for (const d of e.demos ?? []) fields.push(...sampleFields(d));
    entries.set(e, makeIndex(fields));
  }
}

export function entryHref(kind: Kind, e: Entry, q: string, field?: Field) {
  return href(`/${kind}/${e.id}`, { find: q.trim(), demo: field?.demo, source: field?.source, t: field?.t });
}
