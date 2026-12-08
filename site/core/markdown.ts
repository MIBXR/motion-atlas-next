// Markdown 渲染：相对链接与图片以当前文档路径为基准。
import { marked } from "marked";
import { href } from "./router";
import { KIND_NAME, type Entry, type Kind } from "./types";

export interface TocItem { id: string; text: string; level: number }

const BASE = "https://content.local/";
const SITE_ORIGIN = "https://motion-atlas-library.mibxranime.chatgpt.site";
const REPOSITORY = "MIBXR/motion-atlas-next";
const ROOT_DOCUMENT = /^(?:README|CONTRIBUTING|AGENTS)\.[mM][dD]$/;
const SOURCE_PATH = /^demos\/(?:cases|patterns|materials)\/[^/]+\/source(?:\/|$)/;
const REPO_SOURCE_PATH = /^(?:site\/(?:app|core|ui|lib|tools|registry|vite)|scripts)(?:\/|$)|^entries\/labels\.json$/;
let pureSnapshotPrefixes: string[] = [];

export function configurePublishedArchives(materials: readonly Entry[]) {
  pureSnapshotPrefixes = materials
    .filter(material => typeof material.snapshotPath === "string" && material.snapshotPath && !material.demo)
    .map(material => material.snapshotPath as string);
}

function isPublishedArchivePath(path: string) {
  if (SOURCE_PATH.test(path)) return true;
  return pureSnapshotPrefixes.some(prefix => path === prefix.slice(0, -1) || path.startsWith(prefix));
}

function isDirectoryPath(path: string) {
  if (path.endsWith("/") || path.endsWith("/source")) return true;
  if (pureSnapshotPrefixes.some(prefix => path === prefix.slice(0, -1))) return true;
  if (REPO_SOURCE_PATH.test(path)) {
    const base = path.split("/").pop() ?? "";
    return !base.includes(".");
  }
  return false;
}

function pinnedRepository() {
  const sources = (globalThis as typeof globalThis & {
    MotionAtlasAssetSources?: { commit?: string; baseUrl?: string };
  }).MotionAtlasAssetSources;
  if (typeof sources?.commit === "string" && /^[0-9a-f]{40}$/i.test(sources.commit)) return sources;
}

export function publishedSourceUrls(path: string) {
  const isArchive = isPublishedArchivePath(path);
  const isRepoSource = REPO_SOURCE_PATH.test(path);
  if (!isArchive && !isRepoSource) return;
  const sources = pinnedRepository();
  const commit = sources?.commit;
  const ref = commit ?? (isRepoSource ? "main" : undefined);
  if (!ref) return;
  const isDir = isDirectoryPath(path);
  const encodedPath = (path.endsWith("/") ? path.slice(0, -1) : path).split("/").map(encodeURIComponent).join("/");
  return {
    raw: (commit && sources?.baseUrl ? sources.baseUrl : `https://raw.githubusercontent.com/${REPOSITORY}/${ref}/`) + encodedPath,
    repository: `https://github.com/${REPOSITORY}/${isDir ? "tree" : "blob"}/${ref}/${encodedPath}`,
  };
}

export function slugify(text: string): string {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s+/g, "-");
}

export function repositoryDocumentUrl(path: string, anchor?: string | null) {
  if (!ROOT_DOCUMENT.test(path)) return;
  const ref = pinnedRepository()?.commit ?? "main";
  return `https://github.com/${REPOSITORY}/blob/${ref}/${path}${anchor ? "#" + encodeURIComponent(anchor) : ""}`;
}

export function isSafeDocumentPath(path: string) {
  if (!ROOT_DOCUMENT.test(path) && !/^(?:docs|prompts|demos|entries)\/.+\.[mM][dD]$/.test(path)) return false;
  try {
    const decoded = decodeURIComponent(path);
    return !/[\\?#\x00-\x1f\x7f-\x9f]/.test(decoded) && !decoded.split("/").includes("..");
  } catch {
    return false;
  }
}

function allowedUrl(target: string, base: string) {
  const url = URL.parse(target, base);
  return url && /^(?:https?|mailto|tel):$/.test(url.protocol) ? url : null;
}

/** 把内容根相对路径转换成工作台里的目标：文档、条目或直接打开的文件。 */
export function resolveLocal(target: string, fromDoc: string, image = false, query?: string): { kind: "doc" | "entry" | "route" | "file" | "external"; url: string } | null {
  const u = allowedUrl(target, BASE + fromDoc);
  if (!u) return null;
  if (u.origin === SITE_ORIGIN && u.hash.startsWith("#/")) return { kind: "route", url: u.hash };
  if (u.origin + "/" !== BASE) return { kind: "external", url: u.href };
  const p = decodeURIComponent(u.pathname.slice(1));
  const hash = decodeURIComponent(u.hash.slice(1));
  const repositoryUrl = repositoryDocumentUrl(p, hash);
  if (repositoryUrl) return { kind: "external", url: repositoryUrl };
  if (p === "docs.html" && u.searchParams.get("file")) return { kind: "doc", url: href("/docs", { path: u.searchParams.get("file")!, h: hash }) };
  const markdown = /\.md$/i.test(p);
  const source = publishedSourceUrls(p);
  if (source && (image || !markdown)) {
    return { kind: "external", url: image ? source.raw + u.search + u.hash : source.repository + u.hash };
  }
  if (markdown) return { kind: "doc", url: href("/docs", { path: p, h: hash, dq: p === fromDoc ? query || undefined : undefined }) };
  const entry = /^entries\/(cases|patterns|materials)\/([^/]+)\.json$/.exec(p);
  if (entry) return { kind: "entry", url: href(`/${entry[1]}/${entry[2]}`) };
  const index = /^demos\/(cases|materials|patterns)\/[^/]+\/$/.test(p) ? "index.html" : "";
  return { kind: "file", url: "./" + u.pathname.slice(1) + index + u.search + u.hash };
}

export function renderMarkdown(md: string, docPath: string, query?: string): { html: string; toc: TocItem[]; title?: string } {
  const text = md.replace(/^[﻿​-‍⁠]+/, "");
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const body = frontmatter ? text.slice(frontmatter[0].length) : text;
  const raw = marked.parse(body, { async: false, gfm: true }) as string;
  const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, "text/html");
  const root = doc.body.firstElementChild!;
  root.querySelectorAll("script, iframe, object, embed, form, input, textarea, button, select, style, link, meta, base, template, noscript, svg foreignObject, svg animate, svg set, svg animateTransform, svg animateMotion").forEach(el => el.remove());
  for (const el of root.querySelectorAll("*")) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc" || name === "formaction"
        || (["href", "src", "xlink:href"].includes(name) && !allowedUrl(attr.value, BASE))) {
        el.removeAttributeNode(attr);
      }
    }
  }
  const toc: TocItem[] = [];
  const used = new Map<string, number>();
  root.querySelectorAll("h1,h2,h3,h4").forEach(h => {
    const base = slugify(h.textContent || "") || "section";
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    const id = n ? `${base}-${n}` : base;
    h.id = id;
    const level = Number(h.tagName[1]);
    if (level >= 2 && level <= 3) toc.push({ id, text: h.textContent || "", level });
  });
  root.querySelectorAll("a[href]").forEach(a => {
    const t = resolveLocal(a.getAttribute("href")!, docPath, false, query);
    if (!t) { a.removeAttribute("href"); return; }
    a.setAttribute("href", t.url);
    if (t.kind === "external" || t.kind === "file") { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener"); }
    else a.removeAttribute("target");
  });
  root.querySelectorAll("img[src]").forEach(img => {
    const t = resolveLocal(img.getAttribute("src")!, docPath, true);
    if (!t) { img.removeAttribute("src"); return; }
    img.setAttribute("src", t.kind === "external" ? t.url : t.url.replace(/#.*$/, ""));
    img.setAttribute("loading", "lazy");
  });
  root.querySelectorAll("table").forEach(t => {
    const wrap = doc.createElement("div");
    wrap.className = "md-table";
    t.replaceWith(wrap);
    wrap.appendChild(t);
  });
  const meta = frontmatter?.[1] ?? "";
  const title = root.querySelector("h1")?.textContent?.trim()
    || (/^title:\s*(.+)$/m.exec(meta) ?? /^name:\s*(.+)$/m.exec(meta))?.[1]?.trim().replace(/^["']|["']$/g, "");
  return { html: root.innerHTML, toc, title };
}

export function kindLabel(kind: Kind) { return KIND_NAME[kind]; }
