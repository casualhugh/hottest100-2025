import { test, expect } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';

let server: ChildProcess, directory: string, url: string, superToken: string;
let host: { token: string; record: { id: string } };
let editor: typeof host;
let event: { id: string; year: number };
const records = '/api/collections/';
const game = '/api/hottest/';
const adminPath = game + 'admin/rules';
const source = { id: 'editor_source', source_key: 'source', name: 'Winter Waltz', artist: 'Tést Band', aliases: ['Mystery Group'], game_rule: '' };
const target = { id: 'editor_target', source_key: 'target', name: 'Ice Parade', artist: 'Rehearsal Artists', aliases: [], game_rule: '' };
const filled = { id: 'editor_filled', source_key: 'filled', name: 'Frozen Lake', artist: 'Rehearsal Artists', aliases: [], game_rule: 'Old rule!' };

async function request(path: string, body?: unknown, token = '', method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch(url + path, {
    method, headers: { 'Content-Type': 'application/json', Authorization: token },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  return { status: response.status, data: await response.json() };
}
function change(id: string, rule: string, expected_rule: string, extra: Record<string, unknown> = {}, token = editor.token) {
  return request(`${adminPath}/${id}`, { event: event.id, year: event.year, rule, expected_rule, ...extra }, token, 'PATCH');
}
async function provision() {
  const root = resolve('..');
  const binary = process.env.PB_TEST_BINARY || resolve(root, 'backend', process.platform === 'win32' ? 'pocketbase.exe' : 'pocketbase');
  directory = await mkdtemp(join(tmpdir(), 'hottest-admin-rules-'));
  const flags = [`--dir=${directory}`, `--migrationsDir=${resolve(root, 'backend/pb_migrations')}`, `--hooksDir=${resolve(root, 'backend/pb_hooks')}`];
  const email = 'rules-test@example.com', password = randomUUID();
  const env = { ...process.env, HOTTEST_LOCAL: '1' };
  for (const args of [['migrate', 'up'], ['superuser', 'create', email, password]]) {
    const result = spawnSync(binary, [...args, ...flags], { env, encoding: 'utf8', timeout: 20000, windowsHide: true });
    expect(result.status, result.stdout + result.stderr).toBe(0);
  }
  const reserve = createServer();
  await new Promise<void>(done => reserve.listen(0, '127.0.0.1', done));
  const address = reserve.address();
  if (!address || typeof address === 'string') throw new Error('No rehearsal port available.');
  await new Promise<void>(done => reserve.close(() => done()));
  url = `http://127.0.0.1:${address.port}`;
  server = spawn(binary, ['serve', `--http=127.0.0.1:${address.port}`, '--automigrate=false', '--hooksWatch=false', ...flags],
    { env, windowsHide: true, stdio: 'ignore' });
  await expect.poll(async () => {
    try { return (await fetch(url + '/api/health', { signal: AbortSignal.timeout(500) })).status; }
    catch { return 0; }
  }).toBe(200);
  const login = await request(records + '_superusers/auth-with-password', { identity: email, password });
  expect(login.status).toBe(200);
  superToken = login.data.token;
  const config = (await request(game + 'config')).data;
  expect(config.local).toBe(true);
  event = config.event;
  editor = (await request(game + 'local/host', { name: 'Rules test editor', rule_admin: true })).data;
  host = (await request(game + 'local/host', { name: 'Rules test host' })).data;
  expect((await request(game + 'me', undefined, editor.token)).data.rule_admin).toBe(false);
  expect((await request(records + 'users/records/' + editor.record.id, { rule_admin: true }, superToken, 'PATCH')).status).toBe(200);
  const songs = [source, target, filled].map(song => ({ ...song, year: event.year }));
  expect((await request(game + 'local/catalogue', { songs }, host.token)).status).toBe(200);
  const eventPath = records + 'events/records/' + event.id;
  expect((await request(eventPath, { starts_at: new Date(Date.now() + 14 * 86400000).toISOString() }, superToken, 'PATCH')).status).toBe(200);
}

test.beforeAll(provision);
test.afterAll(async () => {
  if (server && server.exitCode === null) {
    const exited = new Promise(done => server.once('exit', done));
    server.kill();
    await exited;
  }
  if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('mobile editor saves, retries, copies, undoes, accepts and corrects the live song', async ({ page }) => {
  expect((await request(game + 'rule-suggestions', { song: source.id, rule: 'A public idea!' })).status).toBe(200);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(auth => localStorage.setItem('pocketbase_auth', JSON.stringify(auth)), editor);
  let fail = true;
  await page.route('http://127.0.0.1:8090/api/**', async route => {
    const original = new URL(route.request().url());
    if (original.pathname === `${adminPath}/${source.id}` && route.request().method() === 'PATCH' && fail) {
      fail = false;
      return route.fulfill({ status: 503, json: { message: 'Temporary test failure' } });
    }
    await route.fulfill({ response: await route.fetch({ url: url + original.pathname + original.search }) });
  });
  let wordnetRequests = 0;
  page.on('request', outgoing => { if (outgoing.url().includes('rules-wordnet')) wordnetRequests++; });
  await page.goto('/');
  await page.getByRole('link', { name: 'Edit game rules' }).click();
  await expect(page.getByText('1 / 3 complete · 2 left')).toBeVisible();
  expect(wordnetRequests).toBe(0);
  const search = page.getByRole('searchbox', { name: 'Search song, artist or rule' });
  await page.getByRole('button', { name: 'Missing rules', exact: true }).click();
  await search.fill('mystery group');
  await page.getByRole('button', { name: 'Add rule for Winter Waltz, 1 pending suggestions' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Song rule').fill('  Everyone freeze in place.  ');
  await dialog.getByRole('button', { name: 'Save rule', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Not saved');
  await expect(dialog.getByLabel('Song rule')).toHaveValue('  Everyone freeze in place.  ');
  await dialog.getByRole('button', { name: 'Retry save' }).click();
  await expect(dialog).toBeHidden();
  await expect(search).toHaveValue('mystery group');
  await expect(page.getByText('2 / 3 complete · 1 left')).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.getByRole('button', { name: /Edit rule for Winter Waltz/ })).toContainText('Everyone freeze in place');
  await page.getByRole('button', { name: /Find similar songs for Winter Waltz/ }).click();
  await expect(page.getByText('Loading WordNet…')).toBeHidden();
  expect(wordnetRequests).toBe(1);
  await expect(page.getByRole('button', { name: 'Copy rule for Winter Waltz' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy rule for Ice Parade' }).click();
  await expect(page.getByText('3 / 3 complete · 0 left')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy rule for Ice Parade' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy rule for Ice Parade' })).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  page.once('dialog', message => message.dismiss());
  await page.getByRole('button', { name: 'Replace rule for Frozen Lake' }).click();
  expect((await request(records + 'songs/records/' + filled.id)).data.game_rule).toBe(filled.game_rule);
  await page.getByRole('button', { name: 'Text search', exact: true }).click();
  await page.getByRole('button', { name: /Edit rule for Winter Waltz/ }).click();
  await expect(dialog.getByText('A public idea!')).toBeVisible();
  page.once('dialog', message => message.accept());
  await dialog.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: /Edit rule for Winter Waltz/ })).toContainText('A public idea!');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit rule for Winter Waltz, 1 pending suggestions' })).toContainText('Everyone freeze in place');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 430, height: 740 });
  const played = await request(game + 'local/simulate', { song: source.id, phase: 'live', position: 100,
    played_at: new Date(Date.now() - 60000).toISOString() }, host.token);
  expect(played.status).toBe(200);
  await page.getByRole('button', { name: 'Now playing', exact: true }).click();
  await page.getByRole('button', { name: /Edit rule for Winter Waltz/ }).click();
  await dialog.getByLabel('Song rule').fill('Corrected live?');
  await dialog.getByRole('button', { name: 'Save rule', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect((await request(game + 'history')).data[0].rule).toBe('Corrected live?');
  await page.getByRole('button', { name: /Edit rule for Winter Waltz/ }).click();
  page.once('dialog', message => message.accept());
  await dialog.getByRole('button', { name: 'Clear rule', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect((await request(game + 'history')).data[0].rule).toBe('');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('Undone for Winter Waltz')).toBeVisible();
  await page.goto('/play');
  await expect(page.locator('.rule-fit')).toContainText('Corrected live?');
  const party = await request(game + 'games', {}, host.token);
  expect(party.status).toBe(200);
  await page.goto('/pair');
  const code = page.locator('.pair-code');
  await expect(code).toBeVisible();
  expect((await request(`${game}games/${party.data.game_code}/pair`, { code: await code.innerText() }, host.token)).status).toBe(200);
  await expect(page).toHaveURL(new RegExp(`/display/${party.data.game_code}$`));
  await expect(page.locator('.rule-fit')).toContainText('Corrected live?');
});

test('admin endpoints validate role, stale writes, scope and suggestion transitions', async ({ page }) => {
  const guest = (await request(game + 'guest', { name: 'Guest', rule_admin: true })).data;
  const notAllowed = [undefined, guest.token, host.token];
  for (const token of notAllowed) {
    const denied = await request(adminPath, undefined, token);
    expect([401, 403]).toContain(denied.status);
    const mutation = await change(target.id, 'Unauthorized', '', {}, token || '');
    expect([401, 403]).toContain(mutation.status);
  }
  expect((await request(adminPath, undefined, editor.token)).status).toBe(200);
  expect((await change(target.id, 'Stale', 'Wrong version')).status).toBe(409);
  expect((await change(target.id, 'Wrong event', '', { year: event.year - 1 })).status).toBe(409);
  expect((await change(target.id, '', '')).status).toBe(400);
  expect((await change(target.id, 'x'.repeat(2001), '')).status).toBe(400);
  expect((await change(target.id, 'Invalid field', '', { artist: 'New artist' })).status).toBe(400);
  const before = (await request(adminPath, undefined, editor.token)).data;
  const old = (await request(records + 'songs/records', { name: 'Old song', source_key: 'old', year: event.year - 1 }, superToken)).data;
  expect((await change(old.id, 'Wrong song year', '')).status).toBe(400);
  const suggestion = (await request(records + 'rule_suggestions/records', {
    song: source.id, event: event.id, status: 'pending', rule: 'Check suggestion', submitted_at: new Date().toISOString(),
  }, superToken)).data;
  expect((await change(target.id, suggestion.rule, '', { mode: 'accept', suggestion: suggestion.id })).status).toBe(400);
  const original = before.songs.find((song: typeof source) => song.id === source.id).game_rule;
  expect((await change(source.id, 'Different text', original, { mode: 'accept', suggestion: suggestion.id })).status).toBe(409);
  expect((await change(source.id, suggestion.rule, original, { mode: 'accept', suggestion: suggestion.id })).status).toBe(200);
  expect((await change(source.id, suggestion.rule, suggestion.rule, { mode: 'accept', suggestion: suggestion.id })).status).toBe(409);
  expect((await change(source.id, original, suggestion.rule, { mode: 'undo', clear: !original, suggestion: suggestion.id })).status).toBe(200);
  const file = join(directory, 'catalogue.json');
  const importRow = { ...filled, year: event.year, game_rule: '' };
  await writeFile(file, JSON.stringify([importRow]));
  const imported = spawnSync(process.execPath, ['../utils/import-catalogue.mjs', file, '--apply'], {
    env: { ...process.env, PB_URL: url, PB_ADMIN_TOKEN: superToken }, encoding: 'utf8', timeout: 10000,
  });
  expect(imported.status, imported.stdout + imported.stderr).toBe(0);
  expect((await request(game + 'local/catalogue', { songs: [importRow] }, host.token)).status).toBe(200);
  expect((await request(records + 'songs/records/' + filled.id)).data.game_rule).toBe(filled.game_rule);
  expect((await request(records + 'users/records/' + editor.record.id, { rule_admin: false }, superToken, 'PATCH')).status).toBe(200);
  expect((await request(adminPath, undefined, editor.token)).status).toBe(403);
  expect((await change(target.id, 'Revoked', '')).status).toBe(403);

  await page.route('http://127.0.0.1:8090/api/**', async route => {
    const original = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: url + original.pathname + original.search }) });
  });
  await page.addInitScript(auth => localStorage.setItem('pocketbase_auth', JSON.stringify({
    token: auth.token, record: { ...auth.record, name: 'Forged editor', guest: false, rule_admin: true },
  })), host);
  await page.goto('/admin/rules');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Edit game rules' })).toHaveCount(0);
});
