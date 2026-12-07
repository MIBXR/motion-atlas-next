#!/usr/bin/env node
// 生成 HyperFrames Registry 的初始布局脚本 demo/initial.js。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const materialRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoRoot = path.join(materialRoot, 'demo');

export function buildHyperFramesInitial() {
  const readJson = name => JSON.parse(fs.readFileSync(path.join(demoRoot, name), 'utf8'));
  const registryCatalog = readJson('catalog-index.json');
  const registryPlayable = readJson('local-items.json');
  const registryLabels = readJson('labels.json');
  const registryInitial = Object.fromEntries(Object.entries(registryPlayable).map(([name, spec]) => {
    const item = registryCatalog.find(entry => entry.name === name);
    return [name, {
      title: registryLabels.items[name] || name,
      meta: [registryLabels.categories[item.category] || item.category, item.kind === 'template' ? '项目模板' : item.kind === 'block' ? '独立场景' : '场景组件', name, spec.duration + ' 秒', spec.width + ' × ' + spec.height].join(' · '),
      command: item.kind === 'template' ? 'npx hyperframes init <项目> --example ' + name : 'npx hyperframes add ' + name,
      url: item.url,
      link: item.kind === 'template' ? '查看模板源码' : '查看官网示例',
      ratio: spec.width / spec.height,
    }];
  }));
  const registryMarkup = '<div class="hf-layout"><aside class="hf-aside"><button class="hf-toggle" type="button"></button></aside><div class="hf-main"><div class="hf-stage"></div><section class="hf-info"><p class="hf-meta"></p><div class="hf-actions"><button class="hf-command" type="button"><code></code><span>复制命令</span></button><a></a></div></section></div></div>';
  const content = `/* 由 demos/materials/hyperframes-registry/source/build.mjs 从 Registry 数据生成，请勿手改 */
(() => {
  const items = ${JSON.stringify(registryInitial)};
  const base = new URL('../', document.currentScript.src).pathname;
  window.prepareHyperFramesRegistry = root => {
    const requested = location.pathname.startsWith(base) && new URLSearchParams(location.search).get('demo');
    const item = items[requested] || items['product-turntable'];
    root.classList.add('hf-pending');
    root.inert = true;
    root.style.setProperty('--hf-ratio', String(item.ratio));
    root.innerHTML = ${JSON.stringify(registryMarkup)};
    root.querySelector('.hf-toggle').textContent = '作品目录 · ' + item.title;
    root.querySelector('.hf-meta').textContent = item.meta;
    root.querySelector('code').textContent = item.command;
    const link = root.querySelector('.hf-actions a');
    link.href = item.url;
    link.textContent = item.link;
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
