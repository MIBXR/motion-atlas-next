import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildAll, walk } from './lib/catalog.mjs';
import { demoSourcePath, isSourceArchivePath, pureSnapshotPrefixes } from './lib/site-assets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
const failures = [];
const fail = (check, file, reason) => failures.push(`[${check}] ${file}: ${reason}`);
const toPosix = p => p.split(path.sep).join('/');
const repoRel = abs => toPosix(path.relative(root, abs));

function walkFiles(dir, { skipDirs = new Set(['.git', 'node_modules', 'dist']) } = {}, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(item.name)) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) walkFiles(full, { skipDirs }, acc);
    else if (item.isFile()) acc.push(full);
  }
  return acc;
}

function videoMetadata(file, size) {
  const descriptor = fs.openSync(file, 'r');
  try {
    const read = (offset, length) => {
      const bytes = Buffer.alloc(length);
      if (fs.readSync(descriptor, bytes, 0, length, offset) !== length) throw new Error('incomplete MP4 metadata');
      return bytes;
    };
    function* boxes({ start, end }) {
      for (let offset = start; offset + 8 <= end;) {
        const header = read(offset, 8);
        const next = offset + header.readUInt32BE();
        if (next < offset + 8 || next > end) throw new Error('invalid MP4 box size');
        yield { type: header.toString('ascii', 4), start: offset + 8, end: next };
        offset = next;
      }
    }
    const box = (parent, type) => {
      for (const child of boxes(parent)) {
        if (child.type === type) return child;
      }
      throw new Error(`missing MP4 box ${type}`);
    };
    for (const track of boxes(box({ start: 0, end: size }, 'moov'))) {
      if (track.type !== 'trak') continue;
      const media = box(track, 'mdia');
      if (read(box(media, 'hdlr').start + 8, 4).toString('ascii') !== 'vide') continue;
      const { start } = box(media, 'mdhd');
      const extended = read(start, 1)[0] === 1;
      const header = read(start + (extended ? 20 : 12), extended ? 12 : 8);
      const ticks = extended ? Number(header.readBigUInt64BE(4)) : header.readUInt32BE(4);
      const duration = ticks / header.readUInt32BE();
      const samples = box(box(box(media, 'minf'), 'stbl'), 'stsz');
      const frames = read(samples.start + 8, 4).readUInt32BE();
      return { duration, fps: frames / duration };
    }
    throw new Error('missing MP4 video track');
  } finally {
    fs.closeSync(descriptor);
  }
}

// --- Baseline Git hygiene (line endings, ignored tracked files, >50 MiB file-size guard) ---
for (const record of git('ls-files', '--eol', '-z')) {
  const tab = record.indexOf('\t');
  const info = record.slice(0, tab);
  if (!/\battr\/-text\b/.test(info) && /(?:^|\s)[iw]\/crlf(?:\s|$)/.test(info)) {
    fail('line-endings', record.slice(tab + 1), `CRLF line endings (${info.trim().replace(/\s+/g, ' ')})`);
  }
}
for (const file of git('ls-files', '-ci', '--exclude-standard', '-z')) {
  fail('ignored-types', file, 'tracked file matches an ignore rule');
}

const entries = {};
const beforeEntries = failures.length;
for (const [kind, directory] of [['case', 'cases'], ['pattern', 'patterns'], ['material', 'materials']]) {
  const map = new Map();
  entries[kind] = map;
  for (const name of fs.readdirSync(path.join(root, 'entries', directory)).filter(name => name.endsWith('.json')).sort()) {
    const file = `entries/${directory}/${name}`;
    const entry = { ...JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')), _file: file };
    for (const field of ['demo', 'preview', 'research', 'fidelity', 'assetManifest', 'referencePreview']) {
      const value = entry[field];
      if (value !== undefined && (typeof value !== 'string' || !fs.statSync(path.join(root, value), { throwIfNoEntry: false })?.isFile())) {
        fail('entry-and-orphan-parity', file, `missing ${field} -> ${value}`);
      }
    }
    if (map.has(entry.id)) fail('entry-and-orphan-parity', file, `duplicate id ${entry.id} (already used by ${map.get(entry.id)._file})`);
    else map.set(entry.id, entry);
  }
}
if (failures.length > beforeEntries) {
  console.error(failures.join('\n'));
  process.exit(1);
}
const pureSnapshots = pureSnapshotPrefixes();
const isLicenseHtml = rel => /(?:^|\/)(?:CC-BY[^/]*|LICENSE[^/]*)\.html$/i.test(rel);

// Video preview MP4 metadata check
for (const entry of entries.case.values()) {
  const demo = fs.readFileSync(path.join(root, entry.demo), 'utf8');
  if (/\bMotionKit\.mountVideo\s*\(/.test(demo)) {
    const preview = path.posix.join(path.posix.dirname(entry.demo), 'video/preview.mp4');
    const file = path.join(root, preview);
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    const declaration = demo.match(/\bconst preview\s*=\s*\{([^}]+)\}/)?.[1];
    const duration = Number(declaration?.match(/\bduration\s*:\s*([\d.]+)/)?.[1]);
    const fps = Number(declaration?.match(/\bfps\s*:\s*([\d.]+)/)?.[1]);
    if (duration !== entry.rhythm?.duration) {
      fail('video-preview', entry.demo, `duration ${duration} does not match ${entry._file} (${entry.rhythm?.duration})`);
    }
    if (!stat?.isFile() || !stat.size) fail('video-preview', preview, 'missing or empty preview');
    else {
      try {
        const actual = videoMetadata(file, stat.size);
        if (!(Math.abs(actual.duration - duration) <= 0.03 && Math.abs(actual.fps - fps) <= 0.01)) {
          fail('video-preview', preview, `MP4 is ${actual.duration}s at ${actual.fps} fps, entrypoint declares ${duration}s at ${fps} fps`);
        }
      } catch (error) {
        fail('video-preview', preview, error.message);
      }
    }
  }
}

// Files over 50 MiB fail unless the owner approved them here: [path, reason].
const oversizeAllowed = new Map([
  ['demos/cases/pdoom-video/video/preview.mp4', '1080p 预渲染成片（p5.brush 无法实时播放）'],
]);
const maxBytes = 50 * 1024 * 1024;
const notes = [];
for (const file of new Set(git('ls-files', '--cached', '--others', '--exclude-standard', '-z'))) {
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute)) continue;
  const { size } = fs.statSync(absolute);
  if (size <= maxBytes) continue;
  const reason = `${size} bytes exceeds ${maxBytes} bytes (50 MiB)`;
  if (oversizeAllowed.has(file)) notes.push(`file-size: ${file}: ${reason} (allowed: ${oversizeAllowed.get(file)})`);
  else fail('file-size', file, reason);
}
if (notes.length) console.warn(notes.join('\n'));

const gateCounts = {};
const trackGate = (name, fn) => {
  const before = failures.length;
  const detail = fn();
  gateCounts[name] = { failed: failures.length - before, detail };
};

// --- Gate 1: no-runtime-source-ref ---
trackGate('no-runtime-source-ref', () => {
  let entryRefsChecked = 0;
  let runtimeFilesScanned = 0;
  const checkEntryRuntimePath = (fromFile, field, raw) => {
    if (!raw || typeof raw !== 'string') return;
    entryRefsChecked++;
    const clean = raw.split(/[?#]/)[0];
    if (isSourceArchivePath(clean, pureSnapshots)) {
      fail('no-runtime-source-ref', fromFile, `${field} points into archived source/snapshot: ${raw}`);
    }
  };
  for (const map of Object.values(entries)) {
    for (const item of map.values()) {
      checkEntryRuntimePath(item._file, 'demo', item.demo);
      checkEntryRuntimePath(item._file, 'preview', item.preview);
      for (const demo of item.demos || []) checkEntryRuntimePath(item._file, `demos[${demo.id}].entrypoint`, demo.entrypoint);
      for (const src of item.sources || []) checkEntryRuntimePath(item._file, 'sources[].focus.entrypoint', src.focus?.entrypoint);
      for (const g of item.gallery || []) checkEntryRuntimePath(item._file, 'gallery[].path', g.path);
    }
  }
  const refRegex = /(["'`])\s*((?:source\/|[^"'`\r\n]*?(?:\/source\/|demos\/materials\/[^"'`\r\n/]+\/))[^"'`\r\n]*)\1|\burl\(\s*((?:source\/|[^"')\r\n]*?(?:\/source\/|demos\/materials\/[^"')\r\n/]+\/))[^"')\r\n]*)\s*\)/gi;
  for (const abs of walkFiles(path.join(root, 'demos'))) {
    const rel = repoRel(abs);
    if (isSourceArchivePath(rel, pureSnapshots)) continue;
    if (rel.endsWith('/assets-manifest.json') || isLicenseHtml(rel)) continue;
    if (!/\.(?:html?|css|m?js|json)$/i.test(rel)) continue;
    runtimeFilesScanned++;
    let text = fs.readFileSync(abs, 'utf8');
    if (/\.(?:m?js|css)$/i.test(rel)) {
      text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
    } else if (/\.html?$/i.test(rel)) {
      text = text.replace(/<!--[\s\S]*?-->/g, '');
    }
    const dir = path.dirname(abs);
    for (const match of text.matchAll(refRegex)) {
      const raw = (match[2] ?? match[3] ?? '').trim();
      if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(raw) || raw.includes('${') || raw.includes('{{')) continue;
      const clean = raw.split(/[?#]/)[0];
      let decoded;
      try { decoded = decodeURIComponent(clean); } catch { decoded = clean; }
      const targetRel = repoRel(decoded.startsWith('/') ? path.join(root, decoded.slice(1)) : path.resolve(dir, decoded));
      if (targetRel.startsWith('..')) continue;
      if (isSourceArchivePath(targetRel, pureSnapshots)) {
        fail('no-runtime-source-ref', rel, `runtime reference points to archived path ${raw} -> ${targetRel}`);
      }
    }
  }
  return `${entryRefsChecked} entry refs, ${runtimeFilesScanned} runtime files`;
});

// --- Gate 2: no-license-only-in-source ---
trackGate('no-license-only-in-source', () => {
  let licenseDocs = 0;
  const legalPathRe = /(?:^|\/)(?:licen[cs]es?|ofl|credits|attribution|copying|notice|third[-_]party|cc-by|cc0)(?:[._/-]|$)|[-_](?:licen[cs]e|ofl|credits|attribution|notice)(?:[._/-]|$)/i;
  const legalTextRe = /(?:许可原文|署名原文|权利说明|MIT\s*许可|Apache[^\s]*许可|OFL\s*许可|CC\s*BY)/i;
  for (const abs of walkFiles(path.join(root, 'demos'))) {
    const rel = repoRel(abs);
    if (!/^demos\/(?:cases|patterns|materials)\/[^/]+\/LICENSES\.md$/.test(rel)) continue;
    if (pureSnapshots.some(prefix => rel.startsWith(prefix))) continue;
    licenseDocs++;
    const body = fs.readFileSync(abs, 'utf8').replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]+`/g, '');
    const dir = path.dirname(abs);
    for (const match of body.matchAll(/\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
      const label = match[1].trim();
      const raw = match[2].trim();
      if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(raw)) continue;
      const clean = raw.split(/[?#]/)[0];
      if (!clean) continue;
      let decoded;
      try { decoded = decodeURIComponent(clean); } catch { decoded = clean; }
      const targetRel = repoRel(decoded.startsWith('/') ? path.join(root, decoded.slice(1)) : path.resolve(dir, decoded));
      if (!demoSourcePath.test(targetRel)) continue;
      if (legalPathRe.test(targetRel) || legalTextRe.test(label)) {
        fail('no-license-only-in-source', rel, `legal license/attribution link [${label}](${raw}) points into source/ (${targetRel})`);
      }
    }
  }
  return `${licenseDocs} LICENSES.md files`;
});

// --- Gate 3: demo-tree-hygiene ---
trackGate('demo-tree-hygiene', () => {
  let dirsChecked = 0;
  let vendorDirsChecked = 0;
  const versionedPkgRe = /^[^@/\s][^/\s]*@[^\s/]+$/;
  const visitHygiene = directory => {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, item.name);
      const rel = repoRel(full);
      if (isSourceArchivePath(rel, pureSnapshots)) continue;
      if (item.isDirectory()) {
        dirsChecked++;
        if (item.name === 'node_modules') {
          fail('demo-tree-hygiene', rel, 'forbidden node_modules/ directory');
          continue;
        }
        if (item.name === 'out') {
          fail('demo-tree-hygiene', rel, 'forbidden runtime out/ directory');
        }
        if (path.basename(directory) === 'vendor') {
          if (item.name.startsWith('@')) {
            const scopedChildren = fs.readdirSync(full, { withFileTypes: true }).filter(c => c.isDirectory());
            if (!scopedChildren.length) fail('demo-tree-hygiene', rel, 'empty scoped vendor directory');
            for (const child of scopedChildren) {
              vendorDirsChecked++;
              if (!versionedPkgRe.test(child.name)) {
                fail('demo-tree-hygiene', `${rel}/${child.name}`, 'scoped vendor package must match @scope/<pkg>@<ver>');
              }
            }
          } else {
            vendorDirsChecked++;
            if (!versionedPkgRe.test(item.name)) {
              fail('demo-tree-hygiene', rel, 'vendor directory must match <pkg>@<ver>');
            }
          }
        }
        visitHygiene(full);
      } else if (item.isFile()) {
        if (item.name.endsWith('.map')) fail('demo-tree-hygiene', rel, 'forbidden source map (.map)');
        if (item.name === '.gitignore' || item.name === '.gitattributes') fail('demo-tree-hygiene', rel, 'forbidden sub-directory dotfile');
        if (item.name === 'motion-kit.js') fail('demo-tree-hygiene', rel, 'forbidden motion-kit.js copy under demos/ (reference kit/motion-kit.js directly)');
      }
    }
  };
  visitHygiene(path.join(root, 'demos'));
  return `${dirsChecked} runtime dirs, ${vendorDirsChecked} vendor packages`;
});

// --- Gate 4: entry-and-orphan-parity ---
trackGate('entry-and-orphan-parity', () => {
  for (const [kind, dirName] of [['case', 'cases'], ['pattern', 'patterns'], ['material', 'materials']]) {
    const map = entries[kind];
    const seen = new Map();
    for (const item of map.values()) {
      if (!Number.isInteger(item.order) || item.order < 1) {
        fail('entry-and-orphan-parity', item._file, `order must be a positive integer (got ${item.order})`);
      } else if (seen.has(item.order)) {
        fail('entry-and-orphan-parity', item._file, `duplicate order ${item.order} (already used by ${seen.get(item.order)})`);
      } else {
        seen.set(item.order, item.id);
      }
    }
    const demoDir = path.join(root, 'demos', dirName);
    if (fs.existsSync(demoDir)) {
      for (const name of fs.readdirSync(demoDir)) {
        if (!map.has(name)) fail('entry-and-orphan-parity', `demos/${dirName}/${name}`, `orphan directory with no entry in entries/${dirName}/`);
      }
    }
    const prevDir = path.join(root, 'previews', dirName);
    if (fs.existsSync(prevDir)) {
      for (const name of fs.readdirSync(prevDir)) {
        const base = name.replace(/\.(?:png|jpe?g|webp|avif|gif|svg)$/i, '');
        const stem = base.replace(/-(?:mobile|portrait|reference|ref|desktop|light|dark)$/i, '');
        if (!map.has(name) && !map.has(base) && !map.has(stem)) {
          fail('entry-and-orphan-parity', `previews/${dirName}/${name}`, `orphan preview with no entry in entries/${dirName}/`);
        }
      }
    }
    const docDir = path.join(root, 'docs', dirName);
    if (fs.existsSync(docDir)) {
      for (const name of fs.readdirSync(docDir)) {
        if (name === 'README.md') continue;
        const base = name.replace(/\.md$/i, '');
        if (!map.has(base)) fail('entry-and-orphan-parity', `docs/${dirName}/${name}`, `orphan document with no entry in entries/${dirName}/`);
      }
    }
  }
  for (const entry of entries.case.values()) {
    for (const id of entry.patternIds || []) {
      const pattern = entries.pattern.get(id);
      if (!pattern) fail('entry-and-orphan-parity', entry._file, `patternIds references missing pattern ${id}`);
      else if (!(pattern.sources || []).some(source => source.caseId === entry.id)) {
        fail('entry-and-orphan-parity', entry._file, `patternIds ${id} has no reciprocal sources[].caseId ${entry.id} in ${pattern._file}`);
      }
    }
  }
  for (const entry of entries.pattern.values()) {
    for (const { caseId } of entry.sources || []) {
      const source = entries.case.get(caseId);
      if (!source) fail('entry-and-orphan-parity', entry._file, `sources[].caseId references missing case ${caseId}`);
      else if (!(source.patternIds || []).includes(entry.id)) {
        fail('entry-and-orphan-parity', entry._file, `sources[].caseId ${caseId} has no reciprocal patternIds ${entry.id} in ${source._file}`);
      }
    }
    for (const field of ['pairsWellWith', 'conflicts']) {
      for (const id of entry.composition?.[field] || []) {
        if (!entries.pattern.has(id)) fail('entry-and-orphan-parity', entry._file, `composition.${field} references missing pattern ${id}`);
      }
    }
  }
  for (const entry of entries.material.values()) {
    if (entry.snapshotPath && !fs.existsSync(path.join(root, entry.snapshotPath))) fail('entry-and-orphan-parity', entry._file, `missing snapshotPath ${entry.snapshotPath}`);
    for (const { kind, id } of entry.relatedEntries || []) {
      if (!entries[kind]?.has(id)) fail('entry-and-orphan-parity', entry._file, `relatedEntries references missing ${kind} ${id}`);
    }
  }
  return `${entries.case.size} cases, ${entries.pattern.size} patterns, ${entries.material.size} materials`;
});

// --- Gate 5: html-css-and-markdown-links ---
trackGate('html-css-and-markdown-links', () => {
  let htmlFilesChecked = 0;
  let mdFilesChecked = 0;
  let mdLinksChecked = 0;
  const local = ref => ref && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(ref) && !ref.includes('${') && !ref.includes('{{') && !/^__[A-Z0-9_]+__$/.test(ref);
  const publicRoot = path.join(root, 'site/public');
  function resolveAsset(dir, ref) {
    if (dir === publicRoot || dir.startsWith(publicRoot + path.sep)) {
      const file = ref.startsWith('/') ? path.join(publicRoot, ref) : path.resolve(dir, ref);
      const relative = toPosix(path.relative(publicRoot, file));
      if (relative === 'app/main.tsx') return path.join(root, 'site', relative);
      if (relative.startsWith('kit/')) return path.join(root, relative);
      return file;
    }
    return ref.startsWith('/') ? path.join(root, ref.slice(1)) : path.resolve(dir, ref);
  }

  function checkCSS(label, css, dir) {
    const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of cleaned.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/g)) {
      let ref;
      try { ref = decodeURIComponent(match[1]); } catch { ref = match[1]; }
      if (!local(ref)) continue;
      const clean = ref.split(/[?#]/)[0];
      if (clean && !fs.existsSync(resolveAsset(dir, clean))) fail('html-css-and-markdown-links', label, `missing stylesheet asset ${ref}`);
    }
  }
  function checkHTML(label, html, dir) {
    htmlFilesChecked++;
    const cleaned = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, m => (m.match(/^<script\b[^>]*>/i)?.[0] || '') + '</script>');
    for (const tag of cleaned.matchAll(/<(?:script|img|link|source|video|audio|iframe)\b[^>]*>/gi)) {
      for (const match of tag[0].matchAll(/\b(?:src|href|poster|data-src)=(["'])([^"']*)\1/gi)) {
        let ref;
        try { ref = decodeURIComponent(match[2]); } catch { ref = match[2]; }
        if (!local(ref)) continue;
        const clean = ref.split(/[?#]/)[0];
        if (!clean) continue;
        const file = resolveAsset(dir, clean);
        if (!fs.existsSync(file)) fail('html-css-and-markdown-links', label, `missing local asset ${ref}`);
        else if (/^<link\b/i.test(tag[0]) && file.endsWith('.css')) checkCSS(label, fs.readFileSync(file, 'utf8'), path.dirname(file));
      }
      const srcset = tag[0].match(/\bsrcset=(["'])([^"']*)\1/i)?.[2];
      if (srcset && !srcset.startsWith('data:')) {
        for (const [, raw] of srcset.matchAll(/(?:^|,)\s*(\S*[^\s,])(?:\s+[^,]*)?(?=,|$)/g)) {
          if (!local(raw)) continue;
          const clean = raw.split(/[?#]/)[0];
          if (clean && !fs.existsSync(resolveAsset(dir, clean))) fail('html-css-and-markdown-links', label, `missing srcset asset ${raw}`);
        }
      }
    }
    for (const style of cleaned.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) checkCSS(label, style[1], dir);
    for (const style of cleaned.matchAll(/\bstyle=(["'])([^"']*)\1/gi)) checkCSS(label, style[2], dir);
  }
  function visitHtml(directory, styles = false) {
    if (!fs.existsSync(directory)) return;
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, item.name);
      const rel = repoRel(file);
      if (isSourceArchivePath(rel, pureSnapshots)) continue;
      if (item.isDirectory()) {
        visitHtml(file, styles);
      } else {
        if (item.name.endsWith('.html') && !isLicenseHtml(rel)) checkHTML(rel, fs.readFileSync(file, 'utf8'), directory);
        else if (styles && item.name.endsWith('.css')) checkCSS(rel, fs.readFileSync(file, 'utf8'), directory);
      }
    }
  }
  checkHTML('site/index.html', fs.readFileSync(path.join(root, 'site/index.html'), 'utf8'), publicRoot);
  for (const [dir, styles] of [
    ['demos/cases', false],
    ['demos/patterns', false],
    ['demos/materials', false],
    ['site/public', true],
    ['scripts/templates', true],
    ['site/runtime', true],
    ['site/icons', true],
    ['kit', true],
  ]) {
    visitHtml(path.join(root, dir), styles);
  }

  // Markdown links & online reachability (aligned with site/core/markdown.ts & build-static.mjs)
  const isOnlineReachable = p => {
    if (/^(README|CONTRIBUTING|AGENTS)\.md$/.test(p)) return true;
    if (/^entries\/(?:cases|patterns|materials)\/[^/]+\.json$/.test(p)) return true;
    if (/^(?:site\/(?:app|core|ui|lib|tools|registry|vite)|scripts)(?:\/|$)|^entries\/labels\.json$/.test(p)) return true;
    if (isSourceArchivePath(p, pureSnapshots)) return true;
    if (/^(?:agent|demos|docs|kit|previews|prompts|site\/runtime|site\/icons)\//.test(p) || p === 'asset-cache-worker.js') return true;
    return false;
  };
  const mdFiles = [
    ...['README.md', 'CONTRIBUTING.md', 'AGENTS.md'].map(name => path.join(root, name)),
    ...walkFiles(path.join(root, 'docs')).filter(f => f.endsWith('.md')),
    ...walkFiles(path.join(root, 'prompts')).filter(f => f.endsWith('.md')),
    ...walkFiles(path.join(root, 'demos')).filter(f => /^demos\/(?:cases|patterns|materials)\/[^/]+\/(?:fidelity|LICENSES)\.md$/.test(repoRel(f))),
  ];
  for (const abs of mdFiles) {
    mdFilesChecked++;
    const rel = repoRel(abs);
    const body = fs.readFileSync(abs, 'utf8').replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]+`/g, '');
    const dir = path.dirname(abs);
    for (const match of body.matchAll(/(!?)\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
      const raw = match[2].trim();
      if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(raw)) continue;
      const clean = raw.split(/[?#]/)[0];
      if (!clean) continue;
      mdLinksChecked++;
      let decoded;
      try { decoded = decodeURIComponent(clean); } catch { decoded = clean; }
      const targetAbs = decoded.startsWith('/') ? path.join(root, decoded.slice(1)) : path.resolve(dir, decoded);
      const targetRel = repoRel(targetAbs);
      if (targetRel === '..' || targetRel.startsWith('../') || path.isAbsolute(targetRel)) {
        fail('html-css-and-markdown-links', rel, `relative link escapes repo: ${raw}`);
      } else if (!fs.existsSync(targetAbs)) {
        fail('html-css-and-markdown-links', rel, `broken Markdown link ${raw} -> ${targetRel}`);
      } else if (dir !== root && !isOnlineReachable(targetRel)) {
        fail('html-css-and-markdown-links', rel, `Markdown link ${raw} -> ${targetRel} is unreachable in published dist/`);
      }
    }
  }
  return `${htmlFilesChecked} HTML files, ${mdFilesChecked} Markdown files (${mdLinksChecked} relative links)`;
});

// --- Gate 6: no-stale-generated-artifacts ---
trackGate('no-stale-generated-artifacts', () => {
  const { files } = buildAll();
  let filesChecked = 0;

  for (const [rel, expected] of Object.entries(files)) {
    filesChecked++;
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      fail('no-stale-generated-artifacts', rel, 'missing generated file (run npm run build)');
      continue;
    }
    if (fs.readFileSync(abs, 'utf8') !== expected) {
      fail('no-stale-generated-artifacts', rel, 'out of date with entries/ (run npm run build)');
    }
  }
  for (const dir of ['agent', 'prompts', 'data']) {
    for (const rel of walk(dir)) {
      if (!(rel in files)) fail('no-stale-generated-artifacts', rel, `stale extra file in ${dir}/ (run npm run build)`);
    }
  }
  return `${filesChecked} generated files synchronized`;
});

// --- Gate 7: no-monkey-patch-or-whitelist ---
trackGate('no-monkey-patch-or-whitelist', () => {
  const forbidden = ['runtimeSourceFiles', 'directMediaScripts', 'localCharacterImages', 'patchCharacterImages', 'kitBytes'];
  const targets = ['scripts/build-static.mjs', 'scripts/lib/site-assets.mjs', 'site/runtime/asset-runtime.js'];
  for (const rel of targets) {
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const token of forbidden) {
      if (new RegExp(`\\b${token}\\b`).test(text)) {
        fail('no-monkey-patch-or-whitelist', rel, `forbidden legacy escape-hatch identifier "${token}"`);
      }
    }
  }
  return `${targets.length} build/runtime scripts clean`;
});

// --- Gate 9: repro-script-inputs ---
trackGate('repro-script-inputs', () => {
  let scriptsChecked = 0;
  let scriptInputsVerified = 0;
  let fidelityChecked = 0;
  for (const abs of walkFiles(path.join(root, 'demos'))) {
    const rel = repoRel(abs);
    if (/^demos\/(?:cases|patterns|materials)\/[^/]+\/fidelity\.md$/.test(rel)) {
      fidelityChecked++;
      const body = fs.readFileSync(abs, 'utf8').replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]+`/g, '');
      const dir = path.dirname(abs);
      for (const match of body.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
        const raw = match[1].trim();
        if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(raw)) continue;
        const clean = raw.split(/[?#]/)[0];
        if (!clean) continue;
        let decoded;
        try { decoded = decodeURIComponent(clean); } catch { decoded = clean; }
        const targetAbs = decoded.startsWith('/') ? path.join(root, decoded.slice(1)) : path.resolve(dir, decoded);
        if (!fs.existsSync(targetAbs)) fail('repro-script-inputs', rel, `missing referenced local file ${raw}`);
      }
      continue;
    }
    if (!rel.includes('/source/') || !/(?:^|\/)audio\.py$/.test(rel)) continue;
    scriptsChecked++;
    const text = fs.readFileSync(abs, 'utf8');
    const dir = path.dirname(abs);
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*#/.test(line) || /\b(?:dump|write|export)\b|["']w[b+]?["']/.test(line)) continue;
      // Match 'out/file.json', '{HERE}/out/file.json', and os.path.join(..., 'out', 'file.json')
      for (const match of line.matchAll(/["']([^"'\n]*out\/[^"'\n]+\.json)["']/g)) {
        const ref = match[1].replace(/^\{[^}]+\}\//, '');
        scriptInputsVerified++;
        if (!fs.existsSync(path.join(dir, ref))) {
          fail('repro-script-inputs', rel, `missing repro script input ${ref}`);
        }
      }
      for (const match of line.matchAll(/["']out["']\s*,\s*["']([^"'\n]+\.json)["']/g)) {
        const ref = `out/${match[1]}`;
        scriptInputsVerified++;
        if (!fs.existsSync(path.join(dir, ref))) {
          fail('repro-script-inputs', rel, `missing repro script input ${ref}`);
        }
      }
    }
  }
  return `${fidelityChecked} fidelity.md, ${scriptsChecked} audio.py (${scriptInputsVerified} out/*.json inputs)`;
});

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  const count = Object.values(entries).reduce((total, list) => total + list.size, 0);
  const summary = Object.entries(gateCounts).map(([name, info]) => `  - ${name}: PASS (${info.detail})`).join('\n');
  console.log(`PASS: ${count} entries (${entries.case.size} cases, ${entries.pattern.size} patterns, ${entries.material.size} materials); line endings, ignored tracked files, video previews, file sizes, and all 8 static gates pass (Gate 8 dist-publish-contract runs in build:site):\n${summary}`);
}
