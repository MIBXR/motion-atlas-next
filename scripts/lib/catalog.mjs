// entries/、demos/、docs/ → 网站数据与 Agent 资料包。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const labels = JSON.parse(fs.readFileSync(new URL('../../entries/labels.json', import.meta.url), 'utf8'));

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SCHEMA_VERSION = 1;

export const TAXONOMY = {
  carriers: labels.cases.carriers,
  styles: labels.cases.style,
  purposes: labels.cases.purpose,
  techs: labels.cases.tech,
  types: labels.patterns.types,
  roles: labels.patterns['composition.role'],
  materialTypes: labels.materials.type,
};

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
export function checkedPath(root, relative) {
  const parts = relative.split('/');
  if (/[\\\0<>:"|?*]/.test(relative) || parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error('Unsafe path: ' + relative);
  }
  let target = root;
  for (const part of parts) {
    target = path.join(target, part);
    if (fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Symlink is forbidden: ' + target);
  }
  return target;
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

function listJSON(dir) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs).filter((f) => f.endsWith('.json')).map((f) => {
    const file = `${dir}/${f}`;
    let data;
    try { data = JSON.parse(read(file)); } catch (e) { throw new Error(`${file} 不是有效 JSON：${e.message}`); }
    return { file, data };
  });
}

function walk(dir) {
  const abs = checkedPath(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out.sort();
}

export function fileManifest(files) {
  return files.filter(exists).map((p) => {
    const name = path.posix.basename(p);
    const role = /^(?:licen[cs]es?|notice|copying|ofl)(?:[._-]|$)|[-_](?:licen[cs]e|notice|ofl)(?:[._-]|$)/i.test(name) ? 'license'
      : p.includes('/source/') ? 'process'
      : p.includes('/vendor/') ? 'vendor'
      : p.includes('/fonts/') ? 'font'
      : p.startsWith('previews/') ? 'preview'
      : p.startsWith('entries/') ? 'entry'
      : /\.(?:md|txt)$/.test(p) ? 'doc'
      : /\.(?:html|css|m?js|tsx?)$/.test(p) ? 'source' : 'asset';
    return { path: p, bytes: fs.statSync(path.join(ROOT, p)).size, role };
  });
}

export function loadEntries() {
  const cases = listJSON('entries/cases').map((x) => ({ ...x.data, _file: x.file })).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.id.localeCompare(b.id));
  const patterns = listJSON('entries/patterns').map((x) => ({ ...x.data, _file: x.file })).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.id.localeCompare(b.id));
  const materials = listJSON('entries/materials').map((x) => ({ ...x.data, _file: x.file })).sort((a, b) => a.order - b.order);
  for (const e of cases) {
    for (const [field, taxonomy] of [['style', 'styles'], ['purpose', 'purposes']]) {
      if (typeof e[field] !== 'string' || !Object.hasOwn(TAXONOMY[taxonomy], e[field])) throw new Error(`${e._file}: 未知或缺少 ${field} ${e[field]}`);
    }
    if (!Array.isArray(e.tech) || !e.tech.length) throw new Error(`${e._file}: tech 必须为非空数组`);
    for (const value of e.tech) {
      if (typeof value !== 'string' || !Object.hasOwn(TAXONOMY.techs, value)) throw new Error(`${e._file}: 未知 tech ${value}`);
    }
  }
  for (const e of materials) {
    if (!Object.hasOwn(TAXONOMY.materialTypes, e.type)) throw new Error(`${e._file}: 未知素材类型 ${e.type}`);
    if (e.snapshotPath) {
      if (e.snapshotPath !== `demos/materials/${e.id}/` || !e.snapshotEntry || !exists(e.snapshotPath + e.snapshotEntry)) throw new Error(`${e._file}: 快照目录或主文档不存在`);
    } else if (e.demo !== `demos/materials/${e.id}/index.html` || !exists(e.demo)) throw new Error(`${e._file}: 素材入口不存在`);
  }
  return { cases, patterns, materials };
}

const clean = (e) => { const { _file, ...rest } = e; return rest; };
const demoDir = (demo) => path.posix.dirname(demo);

function previewFor(kind, id) {
  for (const ext of ['jpg', 'png', 'webp']) {
    const p = `previews/${kind}/${id}.${ext}`;
    if (exists(p)) return p;
  }
  return null;
}

function embedRuntimeFiles(htmlPaths) {
  const runtime = new Set();
  for (const p of htmlPaths) {
    if (!exists(p)) continue;
    const html = fs.readFileSync(checkedPath(ROOT, p), 'utf8');
    if (html.includes('site/runtime/material-shell.css')) {
      for (const suffix of ['.js', '.css', '-LICENSE.txt']) runtime.add('site/runtime/material-shell' + suffix);
    }
    for (const file of ['kit/motion-kit.js', 'site/runtime/embed-theme.js', 'site/runtime/embed-demo.js', 'site/runtime/demo-scrollbars.css']) {
      if (html.includes(file)) runtime.add(file);
    }
  }
  return [...runtime];
}

export function entryFiles(e) {
  const kind = (e.snapshotPath || e.demo).split('/')[1];
  const sourceIds = kind === 'patterns' ? (e.sources || []).map(s => s.caseId) : [];
  const dirs = [(e.snapshotPath || demoDir(e.demo)).replace(/\/$/, ''), ...sourceIds.map(id => `demos/cases/${id}`)];
  const walked = [...new Set(dirs)].flatMap(walk);
  const htmlFiles = new Set([
    ...(e.demo ? [e.demo.split(/[?#]/)[0]] : []),
    ...(e.demos || []).map(demo => demo.entrypoint.split(/[?#]/)[0]),
    ...walked.filter(p => p.endsWith('.html')),
  ]);
  const runtimes = embedRuntimeFiles(htmlFiles);
  const previews = [previewFor(kind, e.id), previewFor(kind, `${e.id}-portrait`)].filter(Boolean);
  const documents = [`docs/${kind}/${e.id}.md`, ...sourceIds.map(id => `docs/cases/${id}.md`), e.research].filter(p => p && exists(p));
  return [...new Set(walked.concat(runtimes, `entries/${kind}/${e.id}.json`, sourceIds.map(id => `entries/cases/${id}.json`), previews, documents, (e.gallery || []).map(image => image.path), e.sourceFiles || []))].sort();
}

function promptDoc(kind, e) {
  const L = [];
  L.push(`# ${e.title}`, '');
  const prompt = e.prompt.replaceAll('](../rubric.md)', '](../../demos/materials/mg-styles-15/rubric.md)').replace(/\]\(\.\.\/demos\/[^)]+\)/g, `](../../${e.demo})`);
  L.push('## 实现 Prompt', '', prompt, '');
  if (e.videoPrompt) L.push('## 视频生成 Prompt', '', e.videoPrompt, '');
  if (e.negativePrompt) L.push('## 负向约束', '', e.negativePrompt, '');
  if (e.timing?.length) L.push('## 参数', '', ...e.timing.map((t) => `- **${t.name}**：${t.value}${t.note ? `（${t.note}）` : ''}`), '');
  if (e.tokens?.motion?.length) L.push('## 动效 Token', '', ...e.tokens.motion.map((t) => `- **${t.name}**：${t.value}`), '');
  if (e.constraints?.length) L.push('## 制作约束', '', ...e.constraints.map((c) => `- ${c}`), '');
  if (e.migration?.length) L.push('## 迁移', '', ...e.migration.map((m) => `- \`${m.field}\`：${m.how}`), '');
  const libraryLink = `https://motion-atlas-library.mibxranime.chatgpt.site/#/${kind}/${e.id}`;
  L.push(`[${e.snapshotPath ? '打开原文' : '打开 Demo'}](../../${e.snapshotPath ? e.snapshotPath + e.snapshotEntry : e.demo}) · [在库中查看](${libraryLink})`, '');
  return L.join('\n');
}

export function buildAll() {
  const entries = loadEntries();
  const files = {};
  const documentsFor = (kind, e) => Object.fromEntries([
    ['research', e.research ?? `docs/${kind}/${e.id}.md`],
    ['fidelity', `demos/${kind}/${e.id}/fidelity.md`],
    ['licenses', `demos/${kind}/${e.id}/LICENSES.md`],
  ].filter(([, p]) => exists(p)));
  const cases = entries.cases.map(c => ({ ...clean(c), ...documentsFor('cases', c), preview: previewFor('cases', c.id), previewPortrait: previewFor('cases', `${c.id}-portrait`) }));
  const patterns = entries.patterns.map(p => ({ ...clean(p), ...documentsFor('patterns', p), preview: previewFor('patterns', p.id), previewPortrait: previewFor('patterns', `${p.id}-portrait`) }));
  const materials = entries.materials.map(r => ({ ...clean(r), ...documentsFor('materials', r), preview: r.preview || r.gallery?.[0]?.path || previewFor('materials', r.id), ...(r.snapshotPath ? { snapshotFiles: walk(r.snapshotPath.replace(/\/$/, '')) } : {}) }));

  for (const [kind, list] of Object.entries({ cases, patterns, materials })) {
    for (const e of list) if (e.prompt) files[`prompts/${kind}/${e.id}.md`] = promptDoc(kind, e);
  }

  files['docs/cases/README.md'] = ['# 案例索引', '', '| 案例 | 资料 |', '| --- | --- |', ...cases.map(c => `| [${c.title}](https://motion-atlas-library.mibxranime.chatgpt.site/#/cases/${c.id}) | ${c.research ? `[研究](${c.id}.md)` : `[条目](../../entries/cases/${c.id}.json)`} |`), ''].join('\n');
  files['docs/materials/README.md'] = [
    '# 素材使用索引', '',
    '[浏览素材库](https://motion-atlas-library.mibxranime.chatgpt.site/#/materials) · [Agent 取材](../agent.md) · [维护规范](../../CONTRIBUTING.md#三类组织规范)', '',
    '| 素材 | 类型 | 中文使用说明 |', '| --- | --- | --- |',
    ...materials.map(e => {
      let link = `[条目详情](https://motion-atlas-library.mibxranime.chatgpt.site/#/materials/${e.id})`;
      if (e.research) {
        const title = docTitle(read(e.research), e.research);
        const prefix = e.title.split(' · ')[0] + ' · ';
        const topic = title.startsWith(prefix) ? title.slice(prefix.length) : title;
        link = `[${topic}](${path.posix.relative('docs/materials', e.research)})`;
      }
      return `| ${e.title} | ${TAXONOMY.materialTypes[e.type]} | ${link} |`;
    }), '',
  ].join('\n');
  files['data/asset-sources.js'] = '/* 由 scripts/build.mjs 生成，请勿手改 */\nglobalThis.MotionAtlasAssetSources = {"assets":{}};\n';
  // README 计数块
  if (exists('README.md')) {
    const readme = read('README.md');
    const block = `<!-- atlas-counts:start -->\n**${cases.length} 个案例**　·　**${patterns.length} 个巧思**　·　**${materials.length} 个素材**　·　**${cases.filter((c) => c.timeline).length} 个可逐帧渲染的 Demo**\n<!-- atlas-counts:end -->`;
    files['README.md'] = readme.replace(/<!-- atlas-counts:start -->[\s\S]*?<!-- atlas-counts:end -->/, block);
  }

  // Agent 资料包
  const bundleSummaries = { cases: [], patterns: [], materials: [] };
  const kitFile = 'kit/motion-kit.js';
  const entryDocuments = e => Object.fromEntries(['research', 'fidelity', 'licenses'].filter(key => e[key]).map(key => [key, read(e[key])]));
  for (const c of cases) {
    const demoFiles = entryFiles(c);
    const bundle = {
      schemaVersion: SCHEMA_VERSION, kind: 'case', id: c.id, entry: c,
      documents: {
        ...entryDocuments(c),
        prompt: files[`prompts/cases/${c.id}.md`],
      },
      entrypoint: c.demo,
      files: fileManifest(demoFiles),
    };
    const json = JSON.stringify(bundle, null, 2) + '\n';
    files[`agent/cases/${c.id}.json`] = json;
    bundleSummaries.cases.push({
      id: c.id, title: c.title, summary: c.summary, carriers: c.carriers, style: c.style, purpose: c.purpose, tech: c.tech, tags: c.tags || [],
      useCases: c.useCases || [], avoid: c.avoid || [], patternIds: c.patternIds || [], seekable: !!c.timeline,
      bundle: `agent/cases/${c.id}.json`,
    });
  }
  for (const p of patterns) {
    const demoFiles = entryFiles(p);
    const bundle = {
      schemaVersion: SCHEMA_VERSION, kind: 'pattern', id: p.id, pattern: p,
      sourceCases: (p.sources || []).map((s) => ({ caseId: s.caseId, bundle: `agent/cases/${s.caseId}.json` })),
      documents: { ...entryDocuments(p), ...(p.prompt ? { prompt: files[`prompts/patterns/${p.id}.md`] } : {}) },
      entrypoint: p.demo,
      files: fileManifest(demoFiles),
    };
    const json = JSON.stringify(bundle, null, 2) + '\n';
    files[`agent/patterns/${p.id}.json`] = json;
    bundleSummaries.patterns.push({
      id: p.id, title: p.title, summary: p.summary, types: p.types, carriers: p.carriers, role: p.composition?.role || null,
      sourceCases: (p.sources || []).map((s) => s.caseId), pairsWellWith: p.composition?.pairsWellWith || [],
      bundle: `agent/patterns/${p.id}.json`,
    });
  }
  for (const r of materials) {
    const snapshotDocuments = (r.snapshotFiles || []).filter(p => p.endsWith('.md') && p !== r.snapshotPath + r.snapshotEntry).map(p => [p, read(p)]);
    const bundle = {
      schemaVersion: SCHEMA_VERSION, kind: 'material', id: r.id, material: r,
      documents: {
        ...entryDocuments(r),
        ...(r.snapshotPath ? { snapshot: read(r.snapshotPath + r.snapshotEntry), references: Object.fromEntries(snapshotDocuments) } : {}),
        ...(r.prompt ? { prompt: files[`prompts/materials/${r.id}.md`] } : {}),
      },
      entrypoint: r.snapshotPath ? r.snapshotPath + r.snapshotEntry : r.demo,
      files: fileManifest(entryFiles(r)),
    };
    files[`agent/materials/${r.id}.json`] = JSON.stringify(bundle, null, 2) + '\n';
    bundleSummaries.materials.push({
      id: r.id, title: r.title, summary: r.summary, type: r.type,
      useCases: r.useCases, avoid: r.avoid,
      snapshotPath: r.snapshotPath, snapshotEntry: r.snapshotEntry, demo: r.demo, relatedEntries: r.relatedEntries,
      bundle: `agent/materials/${r.id}.json`,
    });
  }
  for (const kind of ['cases', 'patterns', 'materials']) {
    files[`agent/${kind}/index.json`] = JSON.stringify({ schemaVersion: SCHEMA_VERSION, kind, count: bundleSummaries[kind].length, [kind]: bundleSummaries[kind] }, null, 2) + '\n';
  }
  const catalog = {
    schemaVersion: SCHEMA_VERSION,
    name: 'Motion Atlas',
    description: '影像与操作台参考库，收录按时间线播放的影像视频、交互操作台与展示台案例，以及巧思、节拍表、Prompt 与可运行的 Demo。',
    taxonomy: TAXONOMY,
    protocol: {
      seek: 'entry.timeline 为 true 时，Demo 通过 window.__motion 提供 ready、seek(t)、play()、pause()、on(fn)、画幅、setMuted(muted)、getState() 和 dispose()；orients 为空表示自适应布局。',
      urlParams: '?embed 隐藏控制条；?render 关闭自动播放供逐帧渲染；?realtime 选择实时源码；?t=秒 定位；?orient=landscape|portrait 固定画幅；?autoplay=0 不自动播放；?sound=1|0 设置初始声音意图。',
      stage: '固定画幅舞台横屏 1920×1080 / 竖屏 1080×1920，整体等比缩放；MotionKit.audio 乐谱可通过 window.__motion.audio 离线导出 WAV。见 docs/pipeline.md。',
      mountFilm: '时间纯函数作品提供 renderAt(t)、时长、尺寸与 fps，通过 MotionKit.mountFilm 创建舞台、播放控制与 window.__motion。',
      mountVideo: 'MotionKit.mountVideo 播放预渲染 MP4，并在 seek(t) 完成前等待目标画面。',
      replay: 'MotionKit.replay 按 segments 拼接来源案例的实时画面或预渲染 MP4 片段，通过同一时间轴定位与播放。',
      materialSync: '可运行素材通过 site/runtime/embed-demo.js 与宿主运行 v:1 双向热切协议（demo-ready / demo-state / demo-select / demo-ack），支持深浅色的素材通过 site/runtime/embed-theme.js 与工作台同步主题。',
      kit: kitFile,
    },
    counts: { cases: cases.length, patterns: patterns.length, materials: materials.length },
    caseCatalog: 'agent/cases/index.json',
    patternCatalog: 'agent/patterns/index.json',
    materialCatalog: 'agent/materials/index.json',
    cases: bundleSummaries.cases,
    patterns: bundleSummaries.patterns,
    materials: bundleSummaries.materials,
  };
  files['agent/catalog.json'] = JSON.stringify(catalog, null, 2) + '\n';

  files['data/atlas.json'] = JSON.stringify(buildAtlas(entries, files), null, 2) + '\n';
  return { files, cases, patterns, materials };
}

function buildAtlas(entries, files) {
  const data = {};
  for (const kind of ['cases', 'patterns', 'materials']) {
    data[kind] = entries[kind].map(raw => {
      const e = clean(raw);
      const demoDir = `demos/${kind}/${e.id}/`;
      const $ = {};
      $.previewDark = previewFor(kind, `${e.id}-dark`) ?? undefined;
      if (kind === 'materials') $.preview = e.preview ?? e.gallery?.[0]?.path ?? previewFor(kind, e.id);
      else {
        $.preview = previewFor(kind, e.id);
        $.previewPortrait = previewFor(kind, `${e.id}-portrait`);
      }
      $.research = e.research ?? (exists(`docs/${kind}/${e.id}.md`) ? `docs/${kind}/${e.id}.md` : undefined);
      $.fidelity = e.fidelity ?? (exists(demoDir + 'fidelity.md') ? demoDir + 'fidelity.md' : undefined);
      $.licenses = exists(demoDir + 'LICENSES.md') ? demoDir + 'LICENSES.md' : undefined;
      const promptPath = `prompts/${kind}/${e.id}.md`;
      if (Object.hasOwn(files, promptPath)) $.prompt = promptPath;
      $.agent = `agent/${kind}/${e.id}.json`;
      if (e.snapshotPath && e.snapshotEntry) {
        $.snapshot = e.snapshotPath + e.snapshotEntry;
        $.references = Object.entries(labels.references.path)
          .filter(([file]) => file.endsWith('.md') && exists(e.snapshotPath + file))
          .map(([file, label]) => ({ path: e.snapshotPath + file, label }));
      }
      return { ...e, $ };
    });
  }
  return { entries: data, docs: buildDocs(files), labels };
}

function walkMd(rel, out) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return;
  for (const d of fs.readdirSync(abs, { withFileTypes: true })) {
    if (d.name === 'node_modules' || d.name === '.git') continue;
    const child = rel + '/' + d.name;
    if (d.isDirectory() || (d.isSymbolicLink() && fs.statSync(path.join(ROOT, child)).isDirectory())) walkMd(child, out);
    else if (d.name.toLowerCase().endsWith('.md')) out.add(child);
  }
}

function docTitle(text, file) {
  let body = text.replace(/^[\uFEFF\u200B-\u200D\u2060]+/, '').replace(/\r\n?/g, '\n');
  const front = {};
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(body);
  if (fm) {
    body = body.slice(fm[0].length);
    for (const line of fm[1].split('\n')) {
      const m = /^(title|name):\s*(.+)$/.exec(line);
      if (m) front[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
  }
  body = body.replace(/<!--[\s\S]*?-->/g, '').replace(/^(```|~~~)[\s\S]*?^\1/gm, '');
  const h1 = /^#\s+(.+?)\s*#*\s*$/m.exec(body)?.[1];
  let title = h1 ?? front.title ?? front.name ?? path.basename(file).replace(/\.md$/i, '');
  title = title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*`]/g, '').trim();
  return title || path.basename(file);
}

export function buildDocs(generated, rules = labels.DOC_GROUPS.path) {
  const files = new Set(Object.keys(generated).filter(p => /^docs\/.+\.md$/i.test(p)));
  walkMd('docs', files);
  const groups = [...new Set(Object.values(rules))];
  const prefixes = Object.keys(rules).filter(key => key.endsWith('/')).sort((a, b) => b.length - a.length);
  files.delete('docs/review.md');
  const docs = [...files].map(p => {
    const group = rules[p] ?? rules[prefixes.find(prefix => p.startsWith(prefix))] ?? '其他';
    return { path: p, title: docTitle(generated[p] ?? read(p), p), group };
  });
  const pinned = {
    '项目指南': ['docs/guide.md', 'docs/agent.md', 'docs/architecture.md'],
    '方法与研究': ['docs/methodology.md', 'docs/rhythm.md', 'docs/pipeline.md', 'docs/prompting.md'],
  };
  const rank = ({ path, group }) => {
    const list = pinned[group];
    if (!list) return path.endsWith('/README.md') ? 0 : 1;
    const index = list.indexOf(path);
    return index < 0 ? list.length : index;
  };
  return docs.sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group) || rank(a) - rank(b)
    || a.title.localeCompare(b.title, 'zh-Hans-CN') || a.path.localeCompare(b.path));
}

export { rel, walk, exists, read };
