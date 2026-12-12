import { renderMarkdown } from "./markdown";
import { makeIndex, type Field } from "./search";
import type { DocInfo } from "./types";

const sources = import.meta.glob<string>(["../../docs/**/*.md", "!../../docs/review.md"], {
  eager: true, query: "?raw", import: "default",
});

export function indexDocument(doc: DocInfo) {
  const text = sources["../../" + doc.path];
  const fields: Field[] = [
    { label: "标题", text: doc.title, priority: 0 },
    { label: "路径", text: doc.path, priority: 1 },
    { label: "分组", text: doc.group, priority: 1 },
  ];
  if (text) {
    const template = document.createElement("template");
    template.innerHTML = renderMarkdown(text, doc.path).html;
    let label = "正文", anchor = "";
    for (const block of template.content.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,dt,dd,pre,th,td,summary,figcaption")) {
      const value = block.textContent?.trim();
      if (!value) continue;
      const heading = /^H\d$/.test(block.tagName);
      if (heading) { label = value; anchor = block.id; }
      fields.push({ label: heading ? "章节" : label, text: value, anchor, priority: heading ? 2 : 3 });
    }
  }
  return makeIndex(fields);
}
