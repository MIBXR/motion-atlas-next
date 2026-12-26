import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { localReference, mapSrcset } from './site-assets.mjs';

function checkScript(text, filename, check) {
  if (!/\b(?:import|export|URL)\b/.test(text)) return;
  const script = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  function modulePath(node, kind) {
    if (node && ts.isStringLiteralLike(node) && /^(?:\.\.?\/|\/)/.test(node.text)) check(node.text, kind);
  }
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      modulePath(node.moduleSpecifier, 'js-module');
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      modulePath(node.arguments[0], 'js-dynamic-import');
    } else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL'
        && node.arguments?.[1]?.getText(script) === 'import.meta.url' && ts.isStringLiteralLike(node.arguments[0])) {
      check(node.arguments[0].text, 'js-meta-url');
    }
    ts.forEachChild(node, visit);
  }
  visit(script);
}

function checkStyle(text, check) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')]*))\s*\)/gi)) {
    check(match[1] ?? match[2] ?? match[3], 'css-url');
  }
  for (const match of css.matchAll(/@import\s*(['"])(.*?)\1/gi)) check(match[2], 'css-import');
}

function checkHTML(text, filename, check) {
  const tags = /<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<[a-z][\w:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  for (const [token, tag, attributes, body] of text.matchAll(tags)) {
    if (token.startsWith('<!--')) continue;
    if (tag?.toLowerCase() === 'style') checkStyle(body, check);
    if (tag?.toLowerCase() === 'script') {
      if (/\btype\s*=\s*["']?importmap\b/i.test(attributes)) {
        const map = JSON.parse(body);
        for (const imports of [map.imports, ...Object.values(map.scopes ?? {})]) {
          for (const target of Object.values(imports ?? {})) {
            if (typeof target === 'string' && /^(?:\.\.?\/|\/)/.test(target)) check(target, 'importmap');
          }
        }
      } else if (/\btype\s*=\s*["']?module\b/i.test(attributes)) {
        checkScript(body, filename, check);
      }
    }
    for (const match of (attributes ?? token).matchAll(/\s(src|href|poster|srcset|style)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+))/gi)) {
      const name = match[1].toLowerCase();
      const value = match[2] ?? match[3] ?? match[4];
      if (name === 'style') checkStyle(value, check);
      else if (name === 'srcset') mapSrcset(value, url => { check(url, 'html-srcset'); return url; });
      else check(value, `html-${name}`);
    }
  }
}

export function checkDistReferences(distDir, sourceRoot, assets, violations) {
  const files = new Set(), dirs = new Set();
  for (const item of fs.readdirSync(distDir, { recursive: true, withFileTypes: true })) {
    const rel = path.relative(distDir, path.join(item.parentPath, item.name)).split(path.sep).join('/');
    (item.isDirectory() ? dirs : files).add(rel);
  }
  let count = 0;
  for (const filename of files) {
    if (!/^(?:demos|site\/vendor-shared)\/.*\.(?:html?|css|m?js)$/i.test(filename)) continue;
    const check = (raw, kind) => {
      if (!raw || raw.includes('${') || raw.includes('{{')) return;
      const key = localReference(raw, filename)?.key;
      if (!key || files.has(key) || files.has(key + '/index.html')) return;
      const target = key.replace(/\/$/, '');
      // A module may use new URL("../assets", import.meta.url) as a directory base.
      if ((key.endsWith('/') || kind === 'js-meta-url') && dirs.has(target)) return;
      if (kind === 'js-meta-url' && Object.hasOwn(assets, key)) return;
      if (fs.existsSync(path.join(sourceRoot, target)) || key.startsWith('site/vendor-shared/')) {
        violations.push(`dist reference closure [${kind}]: ${filename} references "${raw}" -> ${key}, missing from dist/`);
      }
    };
    const text = fs.readFileSync(path.join(distDir, filename), 'utf8');
    if (/\.html?$/i.test(filename)) checkHTML(text, filename, check);
    else if (/\.css$/i.test(filename)) checkStyle(text, check);
    else checkScript(text, filename, check);
    count++;
  }
  return count;
}
