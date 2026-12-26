import type * as React from "react";
import { notify } from "../ui/notifications";

export const TEXT_FILE = /\.(md|json|js|mjs|ts|tsx|css|txt)$|\/(README|LICENSE|LICENCE|COPYING|NOTICE|AUTHORS|PATENTS|COPYRIGHT)(?:[-_][^/.]+)?$/i;

async function textBlobUrl(href: string) {
  const response = await fetch(href);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const json = new URL(href, location.href).pathname.toLowerCase().endsWith(".json");
  const type = json ? "application/json;charset=utf-8" : "text/plain;charset=utf-8";
  const url = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type }));
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return url;
}

export async function downloadText(href: string, filename: string) {
  try {
    const link = document.createElement("a");
    link.href = await textBlobUrl(href);
    link.download = filename;
    link.click();
  } catch (error) {
    notify(error instanceof Error ? error.message : String(error), "error");
  }
}

export async function openText(event: React.MouseEvent, anchor = event.currentTarget as HTMLAnchorElement) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  const href = anchor.href;
  const tab = window.open("", "_blank");
  if (!tab) {
    notify("浏览器拦截了新标签页，请允许弹窗后重试。", "warning");
    return;
  }
  tab.opener = null;
  try {
    tab.location.replace(await textBlobUrl(href));
  } catch (error) {
    tab.close();
    notify(error instanceof Error ? error.message : String(error), "error");
  }
}
