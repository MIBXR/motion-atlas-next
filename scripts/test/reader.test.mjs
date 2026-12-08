import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function loadFunction(file, name) {
  const source = readFileSync(new URL('../../site/core/' + file, import.meta.url), 'utf8');
  const signature = new RegExp('^export function ' + name + '\\((\\w+): string\\)(?:: string)? \\{\\n([\\s\\S]*?)^\\}', 'm');
  const [, argument, body] = source.match(signature);
  const constant = source.match(/^const ROOT_DOCUMENT = .*;$/m)?.[0] ?? '';
  return runInNewContext(constant + '\n(' + argument + ') => {' + body + '}');
}

test('document paths stay within the repository after decoding', () => {
  const allowed = loadFunction('markdown.ts', 'isSafeDocumentPath');
  assert.equal(allowed('docs/guide.md'), true);
  assert.equal(allowed('https://elsewhere.example/guide.md'), false);
  assert.equal(allowed('docs/%252e%252e/package.json'), false);
  assert.equal(allowed('docs/%252e%252e/guide.md'), false);
  const encoded = depth => 'docs/%' + '25'.repeat(depth - 1) + '61.md';
  assert.equal(allowed(encoded(8)), true);
  assert.equal(allowed(encoded(9)), false);
});

test('malformed percent escapes survive route decoding', () => {
  const decode = loadFunction('router.ts', 'safeDecode');
  assert.equal(decode('#100%'), '#100%');
  assert.equal(decode('hello%20world'), 'hello world');
});
