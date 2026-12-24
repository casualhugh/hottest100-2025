import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, requestJson } from '../frontend/src/game/request.ts';
import { readTransfer, writeTransfer } from '../frontend/src/game/transfer.ts';
import { loadCatalogue } from '../frontend/src/game/catalogue-loader.ts';
import { recoverStoredSession } from '../frontend/src/game/session.ts';

function authToken(exp) {
  return `test.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.test`;
}

test('session recovery removes only expired or corrupted authentication', () => {
  const values = new Map([['vote-draft', '["song"]'], ['display:winter', 'display-key']]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    removeItem: key => values.delete(key),
  };
  values.set('pocketbase_auth', '{damaged');
  assert.equal(recoverStoredSession(storage, 2_000_000), 'removed');
  assert.equal(values.get('vote-draft'), '["song"]');
  assert.equal(values.get('display:winter'), 'display-key');

  values.set('pocketbase_auth', JSON.stringify({ token: authToken(1), record: { id: 'guest' } }));
  assert.equal(recoverStoredSession(storage, 2_000_000), 'removed');

  const valid = JSON.stringify({ token: authToken(4_000_000_000), record: { id: 'guest', name: 'Saved guest', guest: true } });
  values.set('pocketbase_auth', valid);
  assert.equal(recoverStoredSession(storage, 2_000_000), 'valid');
  assert.equal(values.get('pocketbase_auth'), valid, 'valid account and guest sessions are preserved byte-for-byte');
});

test('missing static catalogue falls back to public songs with year filtering and pagination', async () => {
  const original = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async url => {
      calls.push(url);
      if (url.startsWith('/catalogue-')) return new Response('{}', { status: 404 });
      const query = new URL(url).searchParams;
      assert.equal(query.get('filter'), 'year = 2026');
      return new Response(JSON.stringify({ items: [{ id: query.get('page') }], totalPages: 2 }));
    };
    assert.deepEqual(await loadCatalogue(2026, 'https://example.test'), [{ id: '1' }, { id: '2' }]);
    assert.equal(calls.length, 3);
    globalThis.fetch = async url => url.startsWith('/catalogue-')
      ? new Response('{}', { status: 404 })
      : new Response(JSON.stringify({ items: [], totalPages: 0 }));
    await assert.rejects(loadCatalogue(2026, 'https://example.test'), /2026 song list hasn’t been loaded/);
  } finally { globalThis.fetch = original; }
});

test('builds without a static catalogue use PocketBase without a guaranteed 404', async () => {
  const original = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async url => {
      calls.push(String(url));
      return new Response(JSON.stringify({ items: [{ id: 'api-song' }], totalPages: 1 }));
    };
    assert.deepEqual(await loadCatalogue(2026, 'https://example.test', undefined, []), [{ id: 'api-song' }]);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /^https:\/\/example\.test\/api\/collections\/songs\/records\?/);
  } finally { globalThis.fetch = original; }
});

test('requests preserve terminal HTTP errors for workflow recovery', async () => {
  const original = globalThis.fetch;
  try {
    for (const status of [401, 403, 404, 500]) {
      globalThis.fetch = async () => new Response(JSON.stringify({ message: 'Game unavailable' }), { status });
      await assert.rejects(requestJson('http://test.invalid'), e => e instanceof ApiError && e.status === status && e.message === 'Game unavailable');
    }
  } finally { globalThis.fetch = original; }
});
test('a hanging request aborts on timeout and does not block future requests', async () => {
  const original = globalThis.fetch;
  let aborted = false;
  try {
    globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); }, { once: true });
    });
    await assert.rejects(requestJson('http://test.invalid', {}, 10), e => e instanceof ApiError && e.code === 'timeout');
    assert.equal(aborted, true);
    globalThis.fetch = async () => new Response(JSON.stringify({ recovered: true }));
    assert.deepEqual(await requestJson('http://test.invalid'), { recovered: true });
  } finally { globalThis.fetch = original; }
});
test('requests work when an older browser has fetch but no AbortController', async () => {
  const originalFetch = globalThis.fetch;
  const originalController = globalThis.AbortController;
  try {
    globalThis.AbortController = undefined;
    globalThis.fetch = async (_url, init) => {
      assert.equal(init.signal, undefined);
      return new Response(JSON.stringify({ compatible: true }));
    };
    assert.deepEqual(await requestJson('http://test.invalid'), { compatible: true });
  } finally { globalThis.fetch = originalFetch; globalThis.AbortController = originalController; }
});
test('caller cancellation aborts work without being misreported as a timeout', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    const controller = new AbortController();
    const pending = requestJson('http://test.invalid', { signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, e => e.name === 'AbortError');
  } finally { globalThis.fetch = original; }
});
test('guest transfer proof survives reload and storage failures stop preparation', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const proof = { guestToken: 'test-only-proof', guestId: 'guest', accountId: 'account' };
  writeTransfer(storage, 'pending', proof);
  assert.deepEqual(readTransfer(storage, 'pending'), proof);
  values.set('pending', '{broken'); assert.equal(readTransfer(storage, 'pending'), undefined);
  values.set('pending', JSON.stringify({ guestToken: 123 })); assert.equal(readTransfer(storage, 'pending'), undefined);
  assert.throws(() => writeTransfer({ setItem() { throw new Error('Storage blocked'); } }, 'pending', proof), /Storage blocked/);
});
