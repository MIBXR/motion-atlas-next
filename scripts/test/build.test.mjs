import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import childProcess, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { buildDocs, ROOT } from '../lib/catalog.mjs';
import { assetSources } from '../lib/site-assets.mjs';

test('the media map includes clean files starting at 32 KiB and stores numeric byte counts', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-assets-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'previews'));
  const paths = [32767, 32768, 32769].map(bytes => {
    const file = 'previews/' + bytes + '.png';
    fs.writeFileSync(path.join(root, file), Buffer.alloc(bytes));
    return file;
  });
  const git = t.mock.method(childProcess, 'spawnSync', (cmd, [action]) => {
    assert.equal(cmd, 'git');
    if (action === 'status') return { status: 0, stdout: '' };
    assert.equal(action, 'ls-files');
    return { status: 0, stdout: paths.join('\0') + '\0' };
  });
  syncBuiltinESMExports();
  t.after(() => { git.mock.restore(); syncBuiltinESMExports(); });
  const commit = 'a'.repeat(40);
  assert.deepEqual(assetSources(root, ['previews'], commit), {
    commit, baseUrl: 'https://raw.githubusercontent.com/MIBXR/motion-atlas-next/' + commit + '/',
    assets: { 'previews/32768.png': 32768, 'previews/32769.png': 32769 },
  });
});

test('a document without a matching grouping rule appears under 其他', () => {
  const path = 'docs/unassigned-example.md';
  assert.equal(buildDocs({ [path]: '# Example' }, {}).find(doc => doc.path === path)?.group, '其他');
});

function atlas(...args) {
  return spawnSync(process.execPath, ['scripts/atlas.mjs', ...args, '--json'], { cwd: ROOT, encoding: 'utf8' });
}

test('the CLI rejects invalid search limits and filters search and lookup by kind', () => {
  for (const value of ['bad', '0', '101']) {
    const result = atlas('search', '--limit', value);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--limit/);
  }
  const result = atlas('search', '--kind', 'materials', '--limit', '2');
  assert.equal(result.status, 0, result.stderr);
  const hits = JSON.parse(result.stdout);
  assert.deepEqual(hits.map(hit => hit.kind), ['materials', 'materials']);
  const lookup = atlas('show', hits[0].id, '--kind', 'cases');
  assert.equal(lookup.status, 1);
  assert.match(lookup.stderr, /没有 id/);
});
