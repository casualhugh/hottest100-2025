// Exercise real PocketBase OAuth signup against an isolated local mock provider.
// No Google credentials, production data or external provider requests are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

test('OAuth creates and reuses users while anonymous and forged-context signup stay blocked', { timeout: 60000 }, async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const binary = process.env.PB_TEST_BINARY || path.join(root, 'backend', process.platform === 'win32' ? 'pocketbase.exe' : 'pocketbase');
  const data = await mkdtemp(path.join(tmpdir(), 'hottest-oauth-test-'));
  const env = { ...process.env };
  delete env.HOTTEST_LOCAL;
  const flags = ['--dir=' + data, '--migrationsDir=' + path.join(root, 'backend/pb_migrations'), '--hooksDir=' + path.join(root, 'backend/pb_hooks')];
  let child;
  const providerRequests = [];
  const provider = createServer((req, res) => {
    providerRequests.push(req.url);
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/token') return res.end(JSON.stringify({ access_token: 'isolated-test-token', token_type: 'Bearer', expires_in: 3600 }));
    if (req.url === '/userinfo') return res.end(JSON.stringify({ sub: 'isolated-google-user', id: 'isolated-google-user', email: 'oauth-test@example.com', email_verified: true, verified_email: true, name: 'OAuth test player' }));
    res.writeHead(404).end('{}');
  });
  try {
    for (const args of [['migrate', 'up'], ['superuser', 'create', 'test-admin@example.com', 'test-' + randomUUID()]]) {
      // Capture the random password locally; never log process arguments.
      if (args[0] === 'superuser') env.TEST_ADMIN_PASSWORD = args[3];
      const result = spawnSync(binary, [...args, ...flags], { env, encoding: 'utf8', timeout: 20000, windowsHide: true });
      assert.ifError(result.error);
      assert.equal(result.status, 0, 'temporary database setup succeeded');
    }
    await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
    const providerUrl = `http://127.0.0.1:${provider.address().port}`;
    // Reserve a loopback port, then release it immediately before PocketBase binds.
    const reserve = createServer();
    await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
    const port = reserve.address().port;
    await new Promise(resolve => reserve.close(resolve));
    const url = `http://127.0.0.1:${port}`;
    const processEnv = { ...env };
    delete processEnv.TEST_ADMIN_PASSWORD;
    child = spawn(binary, ['serve', '--http=127.0.0.1:' + port, '--automigrate=false', '--hooksWatch=false', ...flags], { env: processEnv, windowsHide: true, stdio: 'ignore' });
    let startupError;
    child.on('error', error => { startupError = error; });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (startupError) throw startupError;
      try { if ((await fetch(url + '/api/health', { signal: AbortSignal.timeout(500) })).ok) { ready = true; break; } } catch { /* Wait for the temporary server. */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(ready, 'temporary PocketBase server started');
    const request = async (endpoint, body, token, headers = {}) => {
      const response = await fetch(url + endpoint, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
      return { status: response.status, data: await response.json() };
    };
    const admin = await request('/api/collections/_superusers/auth-with-password', { identity: 'test-admin@example.com', password: env.TEST_ADMIN_PASSWORD });
    assert.equal(admin.status, 200);
    const collectionResponse = await fetch(url + '/api/collections/users', { method: 'PATCH', headers: { Authorization: admin.data.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ oauth2: { enabled: true, providers: [{ name: 'google', clientId: 'local-test-client', clientSecret: 'local-test-secret', tokenURL: providerUrl + '/token', userInfoURL: providerUrl + '/userinfo' }] } }) });
    assert.equal(collectionResponse.status, 200, 'local mock provider configured');
    const collection = await collectionResponse.json();
    assert.equal(collection.createRule, '@request.context = "oauth2"');
    const credentials = { provider: 'google', code: 'local-test-code', codeVerifier: 'a'.repeat(43), redirectUrl: url + '/api/oauth2-redirect' };
    const setRule = async createRule => {
      const response = await fetch(url + '/api/collections/users', { method: 'PATCH', headers: { Authorization: admin.data.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ createRule }) });
      assert.equal(response.status, 200);
    };
    await setRule(null);
    const lockedSignup = await request('/api/collections/users/auth-with-oauth2', credentials);
    assert.equal(lockedSignup.status, 403, 'previous locked creation rule reproduces the sign-in failure');
    assert.equal(lockedSignup.data.message, 'Only superusers can perform this action.');
    await setRule(collection.createRule);
    const raw = { email: 'forged@example.com', password: 'long-test-password', passwordConfirm: 'long-test-password', name: 'Forged signup', guest: false };
    assert.equal((await request('/api/collections/users/records', raw)).status, 400, 'anonymous direct signup is blocked');
    assert.equal((await request('/api/collections/users/records', { ...raw, context: 'oauth2' }, undefined, { 'X-Context': 'oauth2' })).status, 400, 'callers cannot spoof OAuth context');
    const first = await request('/api/collections/users/auth-with-oauth2', credentials);
    assert.equal(first.status, 200, 'first OAuth signup succeeds: ' + JSON.stringify(first.data.message || first.data.data || {}));
    assert.equal(first.data.record.email, 'oauth-test@example.com');
    assert(!('guest' in first.data.record), 'internal guest flag remains hidden in records API responses');
    const again = await request('/api/collections/users/auth-with-oauth2', credentials);
    assert.equal(again.status, 200);
    assert.equal(again.data.record.id, first.data.record.id, 'returning OAuth sign-in reuses the account');
    assert.equal((await request('/api/collections/users/records', raw, first.data.token)).status, 400, 'signed-in users cannot directly create accounts either');
    const me = await request('/api/hottest/me', undefined, first.data.token);
    assert.equal(me.status, 200);
    assert.equal(me.data.id, first.data.record.id);
    assert.equal(me.data.guest, false, 'OAuth signup creates a signed-in account, not a guest');
    assert.equal((await request('/api/collections/users/records', undefined, first.data.token)).status, 403, 'OAuth signup does not open user listings');
    const hosted = await request('/api/hottest/games', {}, first.data.token);
    assert.equal(hosted.status, 200, 'OAuth account can host a game');
    assert(providerRequests.includes('/token') && providerRequests.includes('/userinfo'), 'real OAuth token/userinfo path exercised');
  } finally {
    if (child && child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    }
    await new Promise(resolve => provider.close(resolve));
    provider.closeAllConnections();
    await rm(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
