import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

test('feed logs early plays and counts unique in-window plays from noon', async t => {
  const backend = fileURLToPath(new URL('../backend/', import.meta.url));
  const binary = process.env.PB_TEST_BINARY || path.join(backend, process.platform === 'win32' ? 'pocketbase.exe' : 'pocketbase');
  const dir = await mkdtemp(path.join(tmpdir(), 'hottest-feed-test-'));
  let child;
  t.after(async () => {
    if (child?.exitCode === null && child.signalCode === null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
    await rm(dir, { recursive: true, maxRetries: 3 });
  });
  const hooks = path.join(dir, 'hooks');
  await cp(path.join(backend, 'pb_hooks'), hooks, { recursive: true });
  await writeFile(path.join(hooks, 'date_probe.pb.js'), `
routerAdd("GET", "/api/test/date-probe", e => {
  const raw = require(\`${'${__hooks}'}/lib/game.js\`).event().getString("starts_at");
  return e.json(200, { raw, parsed: Date.parse(raw), iso: new Date(raw).toISOString() });
});
`);
  let fixture = {};
  const abc = createServer((_, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(fixture));
  });
  abc.listen(0, '127.0.0.1');
  await once(abc, 'listening');
  t.after(() => { abc.close(); abc.closeAllConnections(); });
  const feed = path.join(hooks, 'lib/feed.js');
  const source = await readFile(feed, 'utf8');
  const url = 'https://music.abcradio.net.au/api/v1/plays/triplej/now.json';
  assert.ok(source.includes(url));
  await writeFile(feed, source.replace(url, 'http://127.0.0.1:' + abc.address().port));
  const env = { ...process.env, HOTTEST_FEED_KEY: randomUUID() };
  delete env.HOTTEST_LOCAL;
  const flags = ['--dir=' + dir, '--hooksDir=' + hooks, '--migrationsDir=' + path.join(backend, 'pb_migrations'), '--automigrate=false'];
  const password = randomUUID();
  const identity = 'feed@example.com';
  for (const args of [['migrate', 'up'], ['superuser', 'create', identity, password]]) {
    const result = spawnSync(binary, [...args, ...flags], { env, windowsHide: true, timeout: 20000 });
    assert.equal(result.status, 0, args[0]);
  }
  const reserve = createServer();
  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const addr = '127.0.0.1:' + reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  child = spawn(binary, ['serve', '--http=' + addr, '--hooksWatch=false', ...flags], { env, windowsHide: true, stdio: 'ignore' });
  let token = '';
  async function api(route, method = 'GET', body) {
    const res = await fetch('http://' + addr + '/api/' + route, { method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: token, 'X-Feed-Key': env.HOTTEST_FEED_KEY } });
    assert.equal(res.status, 200, route);
    return res.json();
  }
  for (let i = 0; i < 80; i++) {
    if (await api('health').catch(() => false)) break;
    await delay(100);
  }
  token = (await api('collections/_superusers/auth-with-password', 'POST', { identity, password })).token;
  const config = async () => (await api('hottest/config')).event;
  const event = await config();
  const poll = () => api('hottest/feed/poll', 'POST', {});
  const play = (arid, seconds, countdown) => ({ arid, played_time: new Date(1700000000000 + seconds * 1000).toISOString(),
    recording: { title: arid, artists: [{ name: 'Artist' }], countdown } });
  const rank = count => ({ title: 'Hottest 100', count });
  const olderWarmup = play('older-warmup', -120);
  const warmup = play('warmup', -60);
  const beforeStart = play('before-start', -0.001, rank(4));
  const atStart = play('at-start', 0);
  const afterStart = play('after-start', 0.001);
  const beforeEnd = play('before-end', 599.999, rank(90));
  const atEnd = play('at-end', 600);
  const afterEnd = play('after-end', 600.001);
  fixture = { now: olderWarmup };
  assert.ok((await poll()).skipped);
  const update = body => api('collections/events/records/' + event.id, 'PATCH', body);
  const upcomingStart = new Date(Date.now() + 3600000).toISOString();
  await update({ feed_enabled: true, starts_at: upcomingStart, ends_at: new Date(Date.now() + 7200000).toISOString() });
  fixture = { prev: olderWarmup, now: warmup };
  await poll();
  fixture = { prev: warmup, now: beforeStart };
  await poll();
  const probe = await api('test/date-probe');
  assert.match(probe.raw, /^\d{4}-\d{2}-\d{2} /, 'PocketBase returns its stored space-separated date');
  assert.equal(probe.parsed, Date.parse(upcomingStart), 'PocketBase runtime parses its stored date');
  assert.equal(Date.parse(probe.iso), Date.parse(upcomingStart));
  assert.equal((await config()).next_position, 100);
  assert.equal((await api('collections/played/records')).totalItems, 3);
  assert.deepEqual((await api('hottest/history')).map(r => r.position), [0, 0, 0],
    'upcoming history keeps enough recent plays for radio delays');
  await update({ starts_at: atStart.played_time, ends_at: atEnd.played_time });
  fixture = { prev: beforeStart, now: atStart };
  await poll();
  await poll();
  assert.equal((await config()).next_position, 99);
  fixture = { prev: atStart, now: afterStart };
  await poll();
  fixture = { prev: afterStart, now: beforeEnd };
  await poll();
  fixture = { prev: atEnd, now: afterEnd };
  await poll();
  const rows = await api('collections/played/records?sort=played_at');
  assert.deepEqual(rows.items.map(r => r.countdown_position), [0, 0, 0, 100, 99, 90, 0, 0],
    'only plays at or after start and strictly before end consume positions');
  assert.equal((await config()).next_position, 89);
  assert.deepEqual((await api('hottest/history')).map(r => r.position), [90, 99, 100],
    'live and finished history excludes warm-up and end-boundary plays');
});
