import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';

test('suggestions close at exactly seven days before the event, including invalid dates', async () => {
  const source = await readFile(new URL('../backend/pb_hooks/lib/suggestions.js', import.meta.url), 'utf8');
  let now = Date.parse('2027-01-16T01:00:00Z');
  class Clock extends Date { static now() { return now; } }
  const context = { module: { exports: {} }, Date: Clock };
  vm.runInNewContext(source, context);
  const values = { starts_at: '2027-01-23T01:00:00Z', enabled: true, phase: 'auto', year: 2026 };
  const event = { getString: key => values[key], getBool: key => values[key], getInt: key => values[key] };
  const state = () => context.module.exports.state(event);
  assert.equal(state().open, false, 'closed at the exact boundary');
  assert.equal(state().closes_at, '2027-01-16T01:00:00.000Z');
  now--;
  assert.equal(state().open, true, 'open one millisecond before the boundary');
  values.enabled = false; assert.equal(state().open, false);
  values.enabled = true; values.starts_at = 'invalid';
  assert.equal(state().open, false); assert.equal(state().closes_at, null);
});

test('public suggestions validate official songs, stay private, respect closure and rate limits', { timeout: 60000 }, async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const binary = process.env.PB_TEST_BINARY || path.join(root, 'backend', process.platform === 'win32' ? 'pocketbase.exe' : 'pocketbase');
  const data = await mkdtemp(path.join(tmpdir(), 'hottest-suggestions-test-'));
  const flags = ['--dir=' + data, '--migrationsDir=' + path.join(root, 'backend/pb_migrations'), '--hooksDir=' + path.join(root, 'backend/pb_hooks')];
  const password = 'test-' + randomUUID();
  const env = { ...process.env }; delete env.HOTTEST_LOCAL;
  let child;
  try {
    for (const args of [['migrate', 'up'], ['superuser', 'create', 'suggestions-test@example.com', password]]) {
      const result = spawnSync(binary, [...args, ...flags], { env, encoding: 'utf8', timeout: 20000, windowsHide: true });
      assert.ifError(result.error); assert.equal(result.status, 0, 'temporary database setup succeeded: ' + result.stdout + result.stderr);
    }
    const reserve = createServer();
    await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
    const port = reserve.address().port;
    await new Promise(resolve => reserve.close(resolve));
    const url = `http://127.0.0.1:${port}`;
    child = spawn(binary, ['serve', '--http=127.0.0.1:' + port, '--automigrate=false', '--hooksWatch=false', ...flags], { env, windowsHide: true, stdio: 'ignore' });
    let startupError; child.on('error', e => { startupError = e; });
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (startupError) throw startupError;
      try { if ((await fetch(url + '/api/health', { signal: AbortSignal.timeout(500) })).ok) { ready = true; break; } } catch { /* Starting. */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(ready, 'temporary server started');
    const request = async (endpoint, body, token, method = body === undefined ? 'GET' : 'POST') => {
      const response = await fetch(url + endpoint, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
      return { status: response.status, data: await response.json() };
    };
    const auth = await request('/api/collections/_superusers/auth-with-password', { identity: 'suggestions-test@example.com', password });
    assert.equal(auth.status, 200); const token = auth.data.token;
    const settings = (await request('/api/settings', undefined, token)).data;
    assert(settings.rateLimits.rules.some(rule => rule.label === 'POST /api/hottest/rule-suggestions' && rule.maxRequests === 5));
    assert.equal((await request('/api/settings', { rateLimits: { ...settings.rateLimits, enabled: false } }, token, 'PATCH')).status, 200);
    const event = (await request('/api/hottest/config')).data.event;
    const eventPath = '/api/collections/events/records/' + event.id;
    const future = new Date(Date.now() + 14 * 86400000).toISOString();
    assert.equal((await request(eventPath, { starts_at: future, phase: 'auto', enabled: true }, token, 'PATCH')).status, 200);
    const song = (await request('/api/collections/songs/records', { name: 'Official song', artist: 'Artist', year: event.year, source_key: 'test', game_rule: 'Original rule' }, token)).data;
    const oldSong = (await request('/api/collections/songs/records', { name: 'Old song', artist: 'Artist', year: event.year - 1, source_key: 'old-test' }, token)).data;
    const endpoint = '/api/hottest/rule-suggestions';
    const storedEvent = (await request('/api/hottest/config')).data.event;
    assert.match(storedEvent.starts_at, /^\d{4}-\d{2}-\d{2} /, 'PocketBase returns its stored space-separated date');
    const suggestionState = (await request(endpoint)).data;
    assert.equal(suggestionState.open, true);
    assert.equal(Date.parse(suggestionState.closes_at), Date.parse(future) - 7 * 86400000,
      'PocketBase runtime parses the stored event date when calculating the deadline');
    assert.equal((await request(endpoint, { song: 'missing', rule: 'A rule' })).status, 400);
    assert.equal((await request(endpoint, { song: oldSong.id, rule: 'A rule' })).status, 400);
    for (const rule of ['', '   ', 'x'.repeat(501), 123]) assert.equal((await request(endpoint, { song: song.id, rule })).status, 400);
    const body = { song: song.id, rule: '  Test suggestion  ', status: 'accepted' };
    assert.equal((await request(endpoint, body)).status, 200);
    assert.equal((await request(endpoint, body)).status, 200, 'retry is idempotent');
    const stored = await request('/api/collections/rule_suggestions/records', undefined, token);
    assert.equal(stored.data.totalItems, 1);
    assert.equal(stored.data.items[0].rule, 'Test suggestion');
    assert.equal(stored.data.items[0].status, 'pending', 'clients cannot approve their suggestions');
    assert.equal((await request('/api/collections/songs/records/' + song.id)).data.game_rule, 'Original rule');
    for (const [recordPath, recordBody] of [['/api/collections/rule_suggestions/records', undefined], ['/api/collections/rule_suggestions/records', body], ['/api/collections/rule_suggestions/records/' + stored.data.items[0].id, undefined]]) {
      assert.equal((await request(recordPath, recordBody)).status, 403, 'raw records API stays private');
    }
    assert.equal((await request(eventPath, { starts_at: new Date(Date.now() + 6 * 86400000).toISOString() }, token, 'PATCH')).status, 200);
    assert.equal((await request(endpoint)).data.open, false);
    assert.equal((await request(endpoint, body)).status, 403, 'server rejects submissions after cutoff');
    assert.equal((await request(eventPath, { starts_at: future }, token, 'PATCH')).status, 200);
    assert.equal((await request('/api/settings', { rateLimits: settings.rateLimits }, token, 'PATCH')).status, 200);
    const statuses = [];
    for (let i = 0; i < 8; i++) { const result = await request(endpoint, { song: song.id, rule: 'Rate test ' + i }); statuses.push(result.status); if (result.status === 429) break; }
    assert(statuses.includes(429), 'public submission limit is enforced: ' + statuses);
  } finally {
    if (child && child.exitCode === null) { const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited; }
    await rm(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
