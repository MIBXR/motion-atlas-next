import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('a superseded async selection cannot complete after the latest selection', async () => {
  const events = new Map();
  const replies = [];
  const parent = { postMessage: packet => replies.push(packet) };
  const location = new URL('https://atlas.example/demo/');
  const window = {
    parent, frameElement: { hasAttribute: () => true, getAttribute: () => '1' },
    addEventListener: (name, handler) => events.set(name, handler),
  };
  const source = readFileSync(new URL('../../site/runtime/embed-demo.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { window, document: {}, location, crypto, URL, AbortController, DOMException });
  const api = window.AtlasEmbedDemo;
  let finishFirst, firstSignal;
  const connection = api.connect({
    syncEmbeddedUrl: false,
    select(target, { signal }) {
      if (target.id === 'first') {
        firstSignal = signal;
        return new Promise(resolve => { finishFirst = resolve; });
      }
      connection.report(target);
    },
  });
  function select(reqId, id) {
    events.get('message')({ origin: location.origin, source: parent, data: {
      v: 1, session: 1, type: 'demo-select', payload: { documentId: api.documentId, reqId, target: { id } },
    } });
  }
  select(1, 'first');
  select(2, 'second');
  finishFirst();
  await Promise.resolve();
  assert.ok(firstSignal.aborted);
  assert.deepEqual(replies.filter(p => p.type === 'demo-ack').map(({ payload: p }) =>
    [p.reqId, p.status, p.reason ?? p.state?.id]), [
    [1, 'accepted', undefined], [1, 'rejected', 'superseded'], [2, 'done', 'second'],
  ]);
  assert.equal(api.state.id, 'second');
});
