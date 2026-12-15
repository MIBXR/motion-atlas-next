import { KINDS, KIND_NAME, type Kind, type Entry, type AtlasConfig } from "../core/types";
import { paramList, type Route } from "../core/router";
import { getFavorites, getListPrefs } from "../core/store";
import { terms, matches } from "../core/search";
import { previewPosition } from "./EntryPreview";
import badge from "@/registry/components/badge/badge.module.css";
import "./page-preview.css";

function node(tag: string, name: string, text?: string) {
  const el = document.createElement(tag);
  el.className = name;
  if (text) el.textContent = text;
  return el;
}

function stamp(text: string, info = false) {
  return node("span", [badge.badge, badge.md, info ? badge.info : ""].join(" "), text);
}

function cover(e: Entry, path?: string) {
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "async";
  const dark = document.documentElement.dataset.theme === "dark";
  const src = path || (dark && e.$.previewDark) || e.$.preview;
  if (src) img.src = src;
  img.style.objectPosition = previewPosition(e);
  return img;
}

function metadata(config: AtlasConfig, kind: Kind, e: Entry) {
  const tags = config.cardMeta(kind, e).chips.filter(Boolean).map(text => stamp(text));
  const labels = config.data.labels;
  if (kind === "materials") {
    if (e.upstream?.version) tags.push(stamp("v" + e.upstream.version));
    if (e.license?.name) tags.push(stamp(e.license.name, true));
  } else if (kind === "patterns") {
    const role = e.composition.role;
    if (e.types) {
      tags.pop();
      tags.push(...e.carriers.map((v: string) => stamp(labels.patterns.carriers[v] ?? v)));
      tags.push(stamp(labels.ROLE_NAME.role[role] ?? role, true));
    } else tags.push(stamp(labels.patterns["composition.role"]?.[role] ?? role, true));
  } else if (e.rhythm) {
    tags.splice(2, e.tech.length, ...e.carriers.map((v: string) => stamp(labels.cases.carriers[v] ?? v)),
      ...e.tech.map((v: string) => stamp(labels.cases.tech[v] ?? v, true)));
    tags.push(stamp(Number(e.rhythm.duration.toFixed(2)) + "s" + (e.rhythm.bpm ? " · " + e.rhythm.bpm + " BPM" : "")));
  } else {
    if (e.capturedAt) tags.push(stamp("采集 " + e.capturedAt));
    if (e.referenceUrl) tags.push(node("span", "preview-reference", "原站"));
  }
  return tags;
}

function renderDetail(content: HTMLElement, config: AtlasConfig, route: Route, kind: Kind, e: Entry) {
  const motion = document.documentElement.dataset.lib === "motion";
  const head = node("header", "preview-heading");
  const number = String(e.order).padStart(3, "0");
  head.append(node("div", "preview-crumb", KIND_NAME[kind] + "　›　" + number), node("h1", "preview-title", e.title));
  const subtitle = kind === "cases" ? [e.subtitle, e.en].filter(Boolean).join(" · ") : e.summary;
  if (subtitle) head.append(node("p", "detail-sub", subtitle));
  const meta = node("div", "detail-meta");
  meta.append(...metadata(config, kind, e));
  head.append(meta);
  const body = node("div", "preview-columns");
  content.append(head, body);
  const left = node("div", "preview-media");
  const stage = node("div", "preview-screen");
  const gallery = kind === "materials" && !e.demo && e.gallery?.length;
  const timeline = motion && kind !== "materials";
  if (gallery) {
    left.classList.add("preview-gallery");
    left.append(node("h2", "", "画廊　" + e.gallery.length));
    const group = node("div", "");
    const grid = node("div", "preview-tiles");
    const first = e.gallery[0].kind;
    if (e.gallery.some((g: Entry) => g.kind !== first)) {
      group.append(node("h3", "sub", config.data.labels.materials["gallery[].kind"]?.[first] ?? first));
    }
    const ratio = motion ? "16/9" : e.galleryRatio ?? "4/3";
    stage.style.aspectRatio = ratio;
    grid.append(stage);
    for (const item of e.gallery.slice(1, 4)) {
      if (item.kind !== first) break;
      const img = cover(e, item.path);
      img.style.aspectRatio = ratio;
      grid.append(img);
    }
    group.append(grid);
    left.append(group);
  } else if (timeline) {
    stage.classList.add("preview-video");
    if ((route.params.get("orient") || e.orients?.[0]) === "portrait") stage.classList.add("preview-portrait");
    left.append(stage, node("div", "preview-track"), node("div", "preview-time"));
  } else if (kind !== "materials" || e.demo) {
    const demo = e.demos?.find((d: Entry) => d.id === route.params.get("demo")) ?? e.demos?.[0];
    const source = kind === "patterns" && (e.sources.find((s: Entry) => s.caseId === route.params.get("source")) || e.sources[0]);
    const from = source && new Set(e.sources.map((s: Entry) => s.caseId)).size > 1;
    const tools = node("div", "preview-tools");
    if (!motion) tools.append(node("span", "preview-field preview-viewport"));
    if (from || e.demos?.length > 1) tools.append(node("span", "preview-field preview-picker", from ? config.data.cases.find(c => c.id === source.caseId)?.title : demo?.summary && demo.title));
    tools.append(node("span", "preview-field preview-actions"));
    left.append(tools);
    const description = source?.focus?.instruction || demo?.summary;
    const title = source?.focus?.label || (e.demos?.length === 1 ? demo?.title : undefined);
    if (description) {
      const note = node("p", "locate-note");
      if (title) note.append(node("strong", "", title));
      note.append(description);
      left.append(note);
    }
    stage.classList.add(motion ? "preview-material" : "preview-frame");
    left.append(stage);
  }
  if (left.childElementCount) body.append(left);
  const right = node("div", "preview-article");
  const title = kind === "patterns" ? "机制" : kind === "cases" ? "概览" : "安装与取材";
  const nav = node("div", "preview-chapters");
  nav.append(stamp(title, true));
  for (let i = 0; i < 3; i++) nav.append(node("span", "preview-mark"));
  const section = node("div", "preview-section");
  section.append(node("h2", "", title));
  if (kind === "patterns") {
    for (const [label, value] of [["机制", e.mechanism], ["触发", e.trigger], ["效果", e.effect]]) {
      if (typeof value !== "string") continue;
      const row = node("div", "preview-row");
      row.append(node("span", "muted", label), node("span", "", value));
      section.append(row);
    }
  } else section.append(node("p", "", kind === "cases" ? e.summary : e.install || e.summary));
  right.append(nav, section);
  body.append(right);
  return stage.parentNode ? stage : null;
}

function renderList(content: HTMLElement, config: AtlasConfig, route: Route, kind: Kind) {
  const all = config.data[kind];
  const params = route.params;
  const prefs = getListPrefs();
  const words = terms(params.get("q") || "");
  const pins = params.get("fav") === "1" ? getFavorites()[kind] : null;
  const facets = config.facets[kind];
  const selected = facets.map(f => ({ f, values: paramList(params, f.key) })).filter(row => row.values.length);
  const items = pins || words.length || selected.length
    ? all.filter(e => (!pins || pins.includes(e.id)) && (!words.length || matches(e, words)) &&
        selected.every(({ f, values }) => f.values(e).some(v => values.includes(v))))
    : all.slice();
  if ((params.get("sort") ?? prefs.sort) === "title") items.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  if ((params.get("dir") ?? prefs.dir) === "desc") items.reverse();
  const heading = node("h1", "preview-list-title", KIND_NAME[kind]);
  heading.append(node("span", "muted", " " + items.length + " / " + all.length));
  const tools = node("div", "preview-list-bar");
  tools.append(node("span", "preview-field muted", params.get("q") || "搜索关键词，空格分隔"), node("span", "preview-field", "编号　名称"), node("span", "preview-field preview-direction"), node("span", "preview-field", "只看收藏"), node("span", "preview-field preview-layout"));
  const body = node("div", "preview-library");
  const sidebar = node("aside", "preview-facets");
  if (content.dataset.narrow !== "true") for (const facet of facets) {
    sidebar.append(node("h3", "", facet.label));
    const values = facet.order ?? [...new Set(all.flatMap(e => facet.values(e)))].sort((a, b) => facet.display(a).localeCompare(facet.display(b), "zh-CN"));
    for (const raw of values.slice(0, 12)) sidebar.append(node("p", "muted", facet.display(raw)));
  }
  const grid = node("div", "preview-grid");
  if ((params.get("view") ?? prefs.view) === "list") grid.classList.add("preview-rows");
  const list = grid.classList.contains("preview-rows");
  const columns = list ? 1 : Math.max(1, Math.floor((Number(content.dataset.width) - (content.dataset.narrow === "true" ? 0 : 244)) / 276));
  const limit = Math.min(15, columns * Math.ceil(innerHeight / (list ? 108 : 340)));
  for (const entry of items.slice(0, limit)) {
    const card = node("div", "preview-item");
    const image = node("div", "preview-thumb");
    image.append(cover(entry), node("span", "preview-id", String(entry.order).padStart(3, "0")));
    const copy = node("div", "preview-copy");
    copy.append(node("h3", "", entry.title));
    const info = config.cardMeta(kind, entry);
    if (info.subtitle) copy.append(node("p", "", info.subtitle));
    if (entry.summary) copy.append(node("p", "muted", entry.summary));
    const chips = node("div", "preview-chips");
    chips.append(...info.chips.filter(Boolean).slice(0, 3).map(t => stamp(t)));
    copy.append(chips);
    card.append(image, copy);
    grid.append(card);
  }
  body.append(sidebar, grid);
  content.classList.add("preview-list");
  content.append(heading, tools, body);
}

function renderOther(content: HTMLElement, config: AtlasConfig, route: Route) {
  const key = route.segs[0];
  if (!key) {
    const hero = node("header", "home-hero");
    const total = KINDS.map(k => config.data[k].length + " 个" + KIND_NAME[k]).join(" · ");
    hero.append(node("p", "eyebrow", config.tagline), node("h1", "", config.name), node("p", "home-lede", total),
      node("div", "preview-field home-search muted", "搜索标题、标签与拆解（空格分词）"));
    content.append(hero);
    const tiles = node("div", "home-kinds");
    for (const kind of KINDS) {
      const tile = node("div", "preview-section");
      tile.append(node("h2", "", KIND_NAME[kind]), node("div", "preview-swatch"));
      tiles.append(tile);
    }
    content.append(tiles);
    return;
  }
  const tool = config.tools.find(t => t.id === route.segs[1]);
  const title = tool?.title ?? (key === "favorites" ? "收藏" : key === "compare" ? "案例对照" : "文档");
  content.append(node("h1", "preview-title", title));
  const area = node("div", "preview-outline");
  for (let i = 0; i < 3; i++) area.append(node("div", "preview-line"));
  content.append(area);
}

export function createPagePreview(route: Route, main: HTMLElement, config: AtlasConfig) {
  const bounds = main.getBoundingClientRect();
  const element = node("div", "page-preview");
  element.style.left = bounds.left + "px";
  element.style.width = bounds.width + "px";
  element.inert = true;
  element.setAttribute("aria-hidden", "true");
  const kind = KINDS.find(key => key === route.segs[0]);
  const entry = kind && config.data[kind].find(item => item.id === route.segs[1]);
  const content = node("div", "preview-content");
  content.dataset.width = String(bounds.width);
  content.dataset.narrow = String(bounds.width <= 820);
  let stage = null;
  if (kind && entry) stage = renderDetail(content, config, route, kind, entry);
  else if (kind) renderList(content, config, route, kind);
  else renderOther(content, config, route);
  element.append(content);
  document.body.append(element);
  return { element, stage, dispose: () => element.remove() };
}
