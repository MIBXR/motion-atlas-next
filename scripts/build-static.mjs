import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { minifySync } from 'rolldown/experimental';
import { transform as minifyCSS } from 'lightningcss';
import ts from 'typescript';
import { ROOT } from './lib/catalog.mjs';
import { ASSET_THRESHOLD, assetSources, isPublishedArchive, pureSnapshotPrefixes, rewriteCSS, rewriteHTML } from './lib/site-assets.mjs';
import { checkDistReferences } from './lib/dist-references.mjs';

const catalogSource = sha => ({
  repository: 'MIBXR/motion-atlas-next',
  commit: sha,
  baseUrl: `https://raw.githubusercontent.com/MIBXR/motion-atlas-next/${sha}/`,
});
const directories = ['agent', 'demos', 'docs', 'kit', 'previews', 'prompts', 'site/runtime', 'site/icons'];
const output = path.join(ROOT, 'dist');
const repoPath = (root, file) => path.relative(root, file).split(path.sep).join('/');

function minifyPublished(text, filename) {
  let code;
  try {
    if (/\.css$/i.test(filename)) {
      code = minifyCSS({ filename, code: Buffer.from(text), minify: true }).code.toString('utf8');
    } else {
      // MotionKit resolves imports from source text before loading modules through Blob URLs.
      if (ts.preProcessFile(text, true, true).importedFiles.length) return text;
      const result = minifySync(filename, text, { compress: true, mangle: true });
      if (result.errors?.length || !result.code) return text;
      code = result.code;
      // Multiline strings can expose import examples to the loader after minification.
      if (/\bimport\b/.test(code)) return text;
    }
  } catch (error) {
    console.warn(`Keeping ${filename} unminified: ${error.message}`);
    return text;
  }
  return code && Buffer.byteLength(code) < Buffer.byteLength(text) ? code : text;
}

export function prepareStatic(assetsMode = 'local', commit) {
  if (assetsMode !== 'local' && assetsMode !== 'github') {
    throw new Error('Usage: node scripts/build-static.mjs --assets=local|github [--commit <40-digit hex>]');
  }
  const site = assetsMode === 'github';
  if (commit !== undefined && !/^[0-9a-f]{40}$/i.test(commit)) {
    throw new Error('--commit must be a 40-character hexadecimal commit');
  }
  if (!fs.existsSync(output)) {
    throw new Error('dist/ not found. Run `vite build` before scripts/build-static.mjs.');
  }
  const sources = site ? assetSources(ROOT, directories, commit) : { assets: {} };
  const pureSnapshots = site ? pureSnapshotPrefixes() : [];
  const archived = filename => isPublishedArchive(filename, pureSnapshots);
  const links = { ...sources, archived };
  const moved = new Map();

  for (const directory of directories) {
    fs.cpSync(path.join(ROOT, directory), path.join(output, directory), {
      recursive: true,
      filter(file) {
        const filename = repoPath(ROOT, file);
        if (sources.assets[filename] || (site && archived(filename))) return false;
        return true;
      },
    });
  }
  fs.copyFileSync(path.join(ROOT, 'asset-cache-worker.js'), path.join(output, 'asset-cache-worker.js'));

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const scriptOrStyle = /\.(?:m?js|css)$/i;
const demoRuntime = /^demos\/.*\.(?:html?|m?js|css)$/i;
const reference = /(["'`])([^"'`\s<>\\]+\.(?:m?js|css)(?:[?#][^"'`\s<>\\]*)?)\1|\burl\(\s*([^"')\s]+)\s*\)/gi;
const externalURL = /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i;
const demoRoot = filename => filename.split('/').slice(0, 3).join('/');

function referencePath(value, filename) {
  const [pathname] = value.split(/[?#]/, 1);
  if (pathname.includes('${')) return;
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return; }
  return pathname.startsWith('/') ? decoded.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(filename), decoded));
}

function stripMissingSourceMap(text, filename) {
  return text.replace(/(?:^|\n)[\t ]*\/\/#[\t ]*sourceMappingURL=(\S+)\s*$/, (directive, value) => {
    if (externalURL.test(value)) return directive;
    const target = referencePath(value, filename);
    return target && /\.map$/i.test(target) && !fs.existsSync(path.join(output, target)) ? '\n' : directive;
  });
}

function vendorDependencies(filename, text) {
  const dependencies = [];
  for (const [, , value] of text.matchAll(/(["'\x60])(\.\.?\/[^"'\x60\s]+)\1/g)) dependencies.push(value);
  const urls = filename.endsWith('.css')
    ? /(?:\burl\(\s*|@import\s+)(?:["'])?([^"')\s;]+)/gi
    : /\bnew\s+URL\(\s*["']([^"']+)["']/g;
  for (const [, value] of text.matchAll(urls)) {
    if (!externalURL.test(value) && !value.startsWith('/')) dependencies.push(value);
  }
  return dependencies;
}

function vendorGroup(copies) {
  const basename = path.posix.basename(copies[0]);
  if (copies.some(copy => path.posix.basename(copy) !== basename)) return;
  const members = new Map();
  const names = new Set([basename]);
  for (const name of names) {
    const files = copies.map(copy => path.posix.join(path.posix.dirname(copy), name));
    if (files.some(file => !fs.existsSync(path.join(output, file)))) return;
    const bytes = fs.readFileSync(path.join(output, files[0]));
    const hash = sha256(bytes);
    if (files.slice(1).some(file => sha256(fs.readFileSync(path.join(output, file))) !== hash)) return;
    members.set(name, { files, hash });
    for (const dependency of vendorDependencies(name, bytes.toString('utf8'))) {
      if (!/^\.\/[^/?#]+$/.test(dependency) || !scriptOrStyle.test(dependency)) return;
      names.add(dependency.slice(2));
    }
  }
  return members;
}

function shareVendor(filenames) {
  const groups = new Map();
  for (const filename of filenames) {
    if (!filename.startsWith('demos/') || !filename.includes('/vendor/') || !scriptOrStyle.test(filename)) continue;
    const file = path.join(output, filename);
    if (fs.statSync(file).size < 51200) continue;
    const hash = sha256(fs.readFileSync(file));
    if (!groups.has(hash)) groups.set(hash, []);
    groups.get(hash).push(filename);
  }

  const byBasename = new Map(), copiesToKeep = new Set();
  const candidates = [...groups].filter(([, copies]) => copies.length >= 2).flatMap(([hash, copies]) => {
    if (!vendorDependencies(copies[0], fs.readFileSync(path.join(output, copies[0]), 'utf8')).length) {
      return [{ copies: copies.map(file => [[file, 'site/vendor-shared/' + hash.slice(0, 8) + '-' + path.posix.basename(copies[0])]]), coupled: false }];
    }
    const members = vendorGroup(copies);
    if (!members) return [];
    const groupHash = sha256(JSON.stringify([...members].sort(([a], [b]) => a.localeCompare(b)).map(([name, { hash }]) => [name, hash]))).slice(0, 8);
    const dir = 'site/vendor-shared/' + groupHash;
    return [{ copies: copies.map((_, index) => [...members].map(([name, { files }]) => [files[index], dir + '/' + name])), coupled: true }];
  }).sort((a, b) => Number(b.coupled) - Number(a.coupled));

  for (const group of candidates) {
    for (const copy of group.copies) {
      for (const [filename] of copy) {
        const name = path.posix.basename(filename);
        if (!byBasename.has(name)) byBasename.set(name, new Set());
        byBasename.get(name).add(filename);
      }
    }
  }
  const basenames = [...byBasename.keys()];
  for (const filename of filenames) {
    if (!demoRuntime.test(filename)) continue;
    const text = fs.readFileSync(path.join(output, filename), 'utf8');
    if (!basenames.some(name => text.includes(name))) continue;
    for (const [, , quoted, unquoted] of text.matchAll(reference)) {
      const value = quoted ?? unquoted;
      if (externalURL.test(value)) continue;
      const basename = path.posix.basename(value.split(/[?#]/, 1)[0]);
      if (!byBasename.has(basename) || filenames.has(referencePath(value, filename))) continue;
      for (const copy of byBasename.get(basename)) {
        if (demoRoot(copy) === demoRoot(filename)) copiesToKeep.add(copy);
      }
    }
  }

  const shared = new Set();
  for (const group of candidates) {
    const copies = group.copies.filter(copy => copy.every(([file]) => !copiesToKeep.has(file) && !moved.has(file)));
    if (copies.length < 2) continue;
    for (const copy of copies) {
      for (const [file, target] of copy) {
        if (!shared.has(target)) {
          fs.mkdirSync(path.join(output, path.posix.dirname(target)), { recursive: true });
          fs.copyFileSync(path.join(output, file), path.join(output, target));
          shared.add(target);
        }
        moved.set(file, target);
        fs.unlinkSync(path.join(output, file));
      }
    }
  }
  return shared;
}

function rewriteMoved(text, filename) {
  return text.replace(reference, (all, quote, quoted, unquoted) => {
    const value = quoted ?? unquoted;
    if (externalURL.test(value)) return all;
    const target = moved.get(referencePath(value, filename));
    if (!target) return all;
    const suffix = value.slice(value.split(/[?#]/, 1)[0].length);
    const url = path.posix.relative(path.posix.dirname(filename), target) + suffix;
    return all.replace(value, url);
  });
}

const files = [], names = new Set();
function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.includes('@')) names.add(entry.name);
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(file);
    else files.push(file);
  }
}
collect(output);
let rewrittenFiles = 0, replacements = 0;
for (const file of files) {
  if (!/\.(?:html?|m?js|css|json|svg|md)$/i.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  let count = 0;
  const rewritten = text.replace(/[^/\\\s"'<>()[\]{}?#=]*%40[^/\\\s"'<>()[\]{}?#=]*/g, value => {
    if (!names.has(decodeURIComponent(value))) return value;
    count += (value.match(/%40/g) || []).length;
    return value.replaceAll('%40', '@');
  });
  if (!count) continue;
  fs.writeFileSync(file, rewritten);
  rewrittenFiles++;
  replacements += count;
}
console.log(`%40 paths · ${rewrittenFiles} files · ${replacements} replacements`);

let filenames = new Set(files.map(file => repoPath(output, file)));
fs.mkdirSync(path.join(output, 'data'), { recursive: true });
if (site) {
  const shared = shareVendor(filenames);
  filenames = new Set([...filenames].filter(filename => !moved.has(filename)).concat([...shared], ['data/asset-sources.js']));
  fs.writeFileSync(path.join(output, 'data/asset-sources.js'), `globalThis.MotionAtlasAssetSources = ${JSON.stringify(sources)};\n`);
} else {
  fs.copyFileSync(path.join(ROOT, 'data/asset-sources.js'), path.join(output, 'data/asset-sources.js'));
  filenames.add('data/asset-sources.js');
}

let bytes = 0, count = 0, minifiedBytes = 0;
for (const filename of filenames) {
  const file = path.join(output, filename);
  const script = /\.m?js$/i.test(filename);
  if (script || site && /\.(?:html?|css)$/i.test(filename)) {
    const text = fs.readFileSync(file, 'utf8');
    let rewritten = site && demoRuntime.test(filename) ? rewriteMoved(text, filename) : text;
    if (script) rewritten = stripMissingSourceMap(rewritten, filename);
    else if (/\.html?$/i.test(filename)) rewritten = rewriteHTML(rewritten, filename, links);
    else rewritten = rewriteCSS(rewritten, filename, links);
    if (site && scriptOrStyle.test(filename) && (filename.startsWith('demos/') || filename.startsWith('site/vendor-shared/'))) {
      const compact = minifyPublished(rewritten, filename);
      minifiedBytes += Buffer.byteLength(rewritten) - Buffer.byteLength(compact);
      rewritten = compact;
    }
    if (rewritten !== text) fs.writeFileSync(file, rewritten);
  } else if (site && /\.json$/i.test(filename)) {
    const text = fs.readFileSync(file, 'utf8');
    let data;
    try { data = JSON.parse(text); } catch { data = undefined; }
    if (data !== undefined) {
      if (filename === 'agent/catalog.json') data.source = catalogSource(sources.commit);
      fs.writeFileSync(file, JSON.stringify(data));
    }
  }
  count++;
  bytes += fs.statSync(file).size;
}
if (!site && commit) {
  const catalogPath = path.join(output, 'agent/catalog.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  catalog.source = catalogSource(commit);
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
}
if (site) {
  assertDistPublishContract(output, pureSnapshots, commit, bytes);
  console.log(`Minified demo JS/CSS · ${minifiedBytes} bytes saved`);
}
  const omittedBytes = Object.values(sources.assets).reduce((sum, bytes) => sum + bytes, 0);
  console.log(`static site ready · dist/ · ${assetsMode} · ${count} files · ${bytes} bytes (${(bytes / 1024 / 1024).toFixed(2)} MiB)`);
  if (site) console.log(`GitHub media · ${Object.keys(sources.assets).length} files · ${omittedBytes} bytes · commit ${sources.commit}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let assetsMode = 'local', commit;
  while (args.length) {
    const arg = args.shift();
    if (/^--assets=(?:local|github)$/.test(arg)) assetsMode = arg.split('=')[1];
    else if (arg === '--commit' && args.length) commit = args.shift();
    else throw new Error('Usage: node scripts/build-static.mjs --assets=local|github [--commit <40-digit hex>]');
  }
  prepareStatic(assetsMode, commit);
}

export function assertDistPublishContract(distDir, snapshots, expectedCommit, totalBytes, sourceRoot = ROOT) {
  const violations = [];
  const expectedRepo = 'MIBXR/motion-atlas-next';
  const expectedBaseUrl = expectedCommit ? `https://raw.githubusercontent.com/${expectedRepo}/${expectedCommit}/` : '';
  const distDemosDir = path.join(distDir, 'demos');
  if (fs.existsSync(distDemosDir)) {
    const checkDemos = directory => {
      for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
        const target = path.join(directory, item.name);
        const rel = repoPath(distDir, target);
        if (isPublishedArchive(rel, snapshots)) {
          violations.push(`dist/demos contains forbidden archive: ${rel}`);
        } else if (item.isDirectory()) {
          checkDemos(target);
        }
      }
    };
    checkDemos(distDemosDir);
  }
  if (fs.existsSync(path.join(distDir, 'entries'))) violations.push('dist/entries/ must not exist in published output');
  if (fs.existsSync(path.join(distDir, 'scripts'))) violations.push('dist/scripts/ must not exist in published output');
  const distDataDir = path.join(distDir, 'data');
  const dataEntries = fs.existsSync(distDataDir) ? fs.readdirSync(distDataDir).sort() : [];
  if (dataEntries.length !== 1 || dataEntries[0] !== 'asset-sources.js') {
    violations.push(`dist/data/ must contain only ["asset-sources.js"], found ${JSON.stringify(dataEntries)}`);
  }
  const catalogPath = path.join(distDir, 'agent/catalog.json');
  const agentDir = path.dirname(catalogPath);
  if (fs.existsSync(agentDir) && fs.readdirSync(agentDir).some(name => name !== 'catalog.json')) {
    violations.push('dist/agent/ must contain only catalog.json');
  }
  const assetSourcesPath = path.join(distDir, 'data/asset-sources.js');
  if (!fs.existsSync(catalogPath)) violations.push('dist/agent/catalog.json is missing');
  if (!fs.existsSync(assetSourcesPath)) violations.push('dist/data/asset-sources.js is missing');
  let verifiedAssetCount = 0;
  let assetMap = {};
  if (fs.existsSync(catalogPath) && fs.existsSync(assetSourcesPath)) {
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    const assetMatch = fs.readFileSync(assetSourcesPath, 'utf8').match(/(?:globalThis|window|self)\.MotionAtlasAssetSources\s*=\s*(\{[\s\S]*\})\s*;\s*$/);
    const assetData = assetMatch ? JSON.parse(assetMatch[1]) : null;
    const catalogCommit = catalog?.source?.commit;
    const catalogBaseUrl = catalog?.source?.baseUrl;
    const catalogRepo = catalog?.source?.repository;
    const assetCommit = assetData?.commit;
    const assetBaseUrl = assetData?.baseUrl;
    if (!expectedCommit || !/^[0-9a-f]{40}$/i.test(expectedCommit) || catalogCommit !== expectedCommit || assetCommit !== expectedCommit) {
      violations.push(`commit mismatch: --commit=${expectedCommit}, catalog=${catalogCommit}, asset-sources=${assetCommit}`);
    }
    if (catalogRepo !== expectedRepo) {
      violations.push(`catalog repository mismatch: expected=${expectedRepo}, got=${catalogRepo}`);
    }
    if (catalogBaseUrl !== expectedBaseUrl || assetBaseUrl !== expectedBaseUrl) {
      violations.push(`baseUrl mismatch: expected=${expectedBaseUrl}, catalog=${catalogBaseUrl}, asset-sources=${assetBaseUrl}`);
    }
    if (!assetData?.assets || typeof assetData.assets !== 'object' || Array.isArray(assetData.assets)) {
      violations.push('Missing or invalid assets map');
    } else if (Object.values(assetData.assets).some(bytes => !Number.isSafeInteger(bytes) || bytes < ASSET_THRESHOLD)) {
      violations.push(`Mapped media sizes must be integers at least ${ASSET_THRESHOLD / 1024} KiB`);
    } else {
      assetMap = assetData.assets;
    }
    if (expectedCommit && /^[0-9a-f]{40}$/i.test(expectedCommit)) {
      let commitExists = false;
      try {
        execFileSync('git', ['cat-file', '-e', `${expectedCommit}^{commit}`], { cwd: sourceRoot, stdio: 'ignore' });
        commitExists = true;
      } catch {
        violations.push(`commit ${expectedCommit} does not exist in Git repository`);
      }
      if (commitExists && assetData?.assets && typeof assetData.assets === 'object') {
        const treeRaw = execFileSync('git', ['ls-tree', '-r', '--name-only', '-z', expectedCommit], {
          cwd: sourceRoot,
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        });
        const commitTree = new Set(treeRaw.split('\0').filter(Boolean));
        const assetKeys = Object.keys(assetData.assets);
        verifiedAssetCount = assetKeys.length;
        const missing = assetKeys.filter(key => !commitTree.has(key));
        if (missing.length) {
          const sample = missing.slice(0, 10).join(', ') + (missing.length > 10 ? ` (+${missing.length - 10} more)` : '');
          violations.push(`${missing.length} offloaded asset(s) missing from commit ${expectedCommit}: ${sample}`);
        }
      }
    }
  }
  const checkedFiles = checkDistReferences(distDir, sourceRoot, assetMap, violations);
  if (violations.length) {
    throw new Error(`dist-publish-contract FAILED (${violations.length} violations):\n- ${violations.join('\n- ')}`);
  }
  if (totalBytes > 200000000) console.warn(`Warning: dist exceeds 200 MB: ${totalBytes} bytes.`);
  console.log(`dist-publish-contract PASS (no archives, minimal dist/data & dist/agent, ${checkedFiles} HTML/CSS/JS files checked, commit ${expectedCommit}, ${verifiedAssetCount} assets verified in Git tree).`);
}
