import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadEntries } from './catalog.mjs';

export const ASSET_THRESHOLD = 32768;
const extensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.mp4', '.webm', '.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.woff', '.woff2', '.otf', '.ttf', '.glb', '.gltf', '.bin', '.blend', '.hdr', '.ply', '.kicad_pcb', '.step']);
export const demoSourcePath = /^demos\/(?:cases|patterns|materials)\/[^/]+\/source(?:\/|$)/;

export function pureSnapshotPrefixes() {
  return loadEntries().materials.filter(material => material.snapshotPath && !material.demo).map(material => material.snapshotPath);
}

export function isSourceArchivePath(filename, snapshots) {
  return demoSourcePath.test(filename) || snapshots.some(prefix => filename === prefix.slice(0, -1) || filename.startsWith(prefix));
}

function git(root, args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.error?.message || result.stderr.trim());
  return result.stdout;
}

export function assetSources(root, folders, commit) {
  if (!/^[0-9a-f]{40}$/i.test(commit ?? '')) throw new Error('--commit must be a 40-character hexadecimal commit');
  const baseUrl = `https://raw.githubusercontent.com/MIBXR/motion-atlas-next/${commit}/`;
  const snapshots = pureSnapshotPrefixes();
  // Uncommitted or modified media must stay local in preview dist because pinned GitHub URLs cannot serve those bytes.
  const dirty = new Set();
  for (const record of git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--', ...folders]).split('\0')) {
    if (record) dirty.add(record.slice(3));
  }
  const assets = {};
  for (const filename of git(root, ['ls-files', '-z']).split('\0').filter(Boolean)) {
    if (dirty.has(filename) || isSourceArchivePath(filename, snapshots)) continue;
    if (!folders.some(folder => filename.startsWith(folder + '/')) || !extensions.has(path.posix.extname(filename).toLowerCase())) continue;
    const bytes = fs.statSync(path.join(root, filename)).size;
    if (bytes < ASSET_THRESHOLD) continue;
    assets[filename] = bytes;
  }
  return { commit, baseUrl, assets };
}

const origin = 'https://motion-atlas.invalid';
export function rewriteURL(value, filename, sources) {
  if (!value || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value)) return value;
  const url = new URL(value.replaceAll('&amp;', '&'), `${origin}/${filename}`);
  const key = decodeURIComponent(url.pathname.slice(1));
  return Object.hasOwn(sources.assets, key) ? sources.baseUrl + key.split('/').map(encodeURIComponent).join('/') + url.search + url.hash : value;
}

export function rewriteCSS(text, filename, sources) {
  return text.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (all, quote, value) => {
    const url = rewriteURL(value.trim(), filename, sources);
    return url === value.trim() ? all : `url("${url}")`;
  });
}

export function rewriteSrcset(text, filename, sources) {
  if (!text || text.includes('data:')) return text;
  return text.split(',').map(part => {
    const trimmed = part.trim();
    if (!trimmed) return part;
    const [url, ...rest] = trimmed.split(/\s+/);
    const rewritten = rewriteURL(url, filename, sources);
    return rewritten === url ? part : part.replace(url, rewritten);
  }).join(',');
}

export function rewriteHTML(text, filename, sources) {
  const rewritten = text.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<(?:[^>"']|"[^"]*"|'[^']*')+>/gi, (token, offset) => {
    if (token.startsWith('<!--') || /^<script\b/i.test(token)) return token;
    if (/^<style\b/i.test(token)) return rewriteCSS(token, filename, sources);
    const isMedia = /^<(?:img|video|audio)\b/i.test(token);
    let mirroredMedia = false;
    let out = token.replace(/(\b(?:srcset|src|poster|href|style)\s*=\s*)(["'])(.*?)\2/gi, (all, prefix, quote, value) => {
      const attr = prefix.trim().split(/\s*=/)[0].toLowerCase();
      const url = attr === 'style' ? rewriteCSS(value, filename, sources) : attr === 'srcset' ? rewriteSrcset(value, filename, sources) : rewriteURL(value, filename, sources);
      if (isMedia && sources.baseUrl && (
        attr === 'src' && url.startsWith(sources.baseUrl) ||
        attr === 'srcset' && url.split(',').some(part => part.trimStart().startsWith(sources.baseUrl))
      )) mirroredMedia = true;
      if (url === value) return all;
      return prefix + quote + url.replaceAll('&', '&amp;') + quote;
    });
    if (/^<(?:video|audio)\b/i.test(token) && !/\ssrc\s*=/i.test(token)) {
      const children = text.slice(offset + token.length).match(/^(?:\s*<source\b[^>]*>)+/i)?.[0] ?? '';
      mirroredMedia = [...children.matchAll(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
        .some(([, double, single, bare]) => sources.baseUrl && rewriteURL(double ?? single ?? bare, filename, sources).startsWith(sources.baseUrl));
    }
    if (mirroredMedia && !/\bcrossorigin\b/i.test(out)) {
      out = out.replace(/\s*\/?>$/, end => ' crossorigin="anonymous"' + end);
    }
    return out;
  });
  const relative = target => path.posix.relative(path.posix.dirname(filename), target);
  const scripts = `<script src="${relative('data/asset-sources.js')}"></script><script src="${relative('site/runtime/asset-runtime.js')}"></script>`;
  return rewritten.replace(/(<head\b[^>]*>)([\s\S]*?)(?=<\/head\b|<body\b|$)/i, (_, opening, contents) => {
    const metadata = /<meta\b[^>]*\scharset\s*=[^>]*>(?:\s*<meta\b[^>]*\sname\s*=\s*["']?viewport\b[^>]*>)?/i;
    return opening + (metadata.test(contents) ? contents.replace(metadata, tags => tags + scripts) : scripts + contents);
  });
}
