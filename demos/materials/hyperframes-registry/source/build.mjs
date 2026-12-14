#!/usr/bin/env node
// 生成 HyperFrames Registry 的初始布局脚本 demo/initial.js。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const materialRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoRoot = path.join(materialRoot, 'demo');

export function buildHyperFramesInitial() {
  const readJson = name => JSON.parse(fs.readFileSync(path.join(demoRoot, name), 'utf8'));
  const registryPlayable = readJson('local-items.json');
  const registryInitial = Object.fromEntries(Object.entries(registryPlayable).map(([name, spec]) =>
    [name, spec.width / spec.height]));
  const content = `/* 由 demos/materials/hyperframes-registry/source/build.mjs 从 Registry 数据生成，请勿手改 */
(() => {
  const items = ${JSON.stringify(registryInitial)};
  const base = new URL('../', document.currentScript.src).pathname;
  window.prepareHyperFramesRegistry = root => {
    const requested = location.pathname.startsWith(base) && new URLSearchParams(location.search).get('demo');
    const ratio = items[requested] || items['product-turntable'];
    root.classList.add('hf-pending');
    root.inert = true;
    root.style.setProperty('--hf-ratio', String(ratio));
  };
})();
`;
  return { path: path.join(demoRoot, 'initial.js'), content };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = buildHyperFramesInitial();
  const prev = fs.existsSync(out.path) ? fs.readFileSync(out.path, 'utf8') : null;
  if (prev !== out.content) fs.writeFileSync(out.path, out.content);
  console.log(`${prev === out.content ? 'unchanged' : 'wrote'} ${path.relative(process.cwd(), out.path).split(path.sep).join('/')}`);
}
