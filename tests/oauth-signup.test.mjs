// Exercise real PocketBase OAuth signup against an isolated local mock provider.
// No Google credentials, production data or external provider requests are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm, cp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

test('OAuth and email codes create/reuse users while unauthenticated signup and code reuse stay blocked', { timeout: 60000 }, async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const binary = process.env.PB_TEST_BINARY || path.join(root, 'backend', process.platform === 'win32' ? 'pocketbase.exe' : 'pocketbase');
  const data = await mkdtemp(path.join(tmpdir(), 'hottest-oauth-test-'));
  const env = { ...process.env };
  delete env.HOTTEST_LOCAL;
  const hooks = path.join(data, 'test-hooks');
  await cp(path.join(root, 'backend/pb_hooks'), hooks, { recursive: true });
  // This hook exists only in a temporary test directory. It intercepts outgoing
  // email instead of contacting SMTP and exposes it only on the loopback test app.
  await writeFile(path.join(hooks, 'capture_test.pb.js'), `
onMailerSend(e => { $app.store().set("test-mail:" + e.message.to[0].address, e.message.html); });
routerAdd("GET", "/__test/mail/{email}", e => e.json(200, { html: $app.store().get("test-mail:" + e.request.pathValue("email")) || "" }));
`);
  const flags = ['--dir=' + data, '--migrationsDir=' + path.join(root, 'backend/pb_migrations'), '--hooksDir=' + hooks];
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
    const raw = { email: 'forged@example.com', password: 'long-test-password', passwordConfirm: 'long-test-password', name: 'Forged signup', guest: false, rule_admin: true };
    assert.equal((await request('/api/collections/users/records', raw)).status, 400, 'anonymous direct signup is blocked');
    assert.equal((await request('/api/collections/users/records', { ...raw, context: 'oauth2' }, undefined, { 'X-Context': 'oauth2' })).status, 400, 'callers cannot spoof OAuth context');
    const first = await request('/api/collections/users/auth-with-oauth2', { ...credentials, createData: { rule_admin: true } });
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
    assert.equal(me.data.rule_admin, false, 'OAuth createData cannot grant the editor role');
    assert(!('rule_admin' in first.data.record), 'editor role remains hidden in regular auth responses');
    assert.equal((await request('/api/collections/users/records', undefined, first.data.token)).status, 403, 'OAuth signup does not open user listings');
    const hosted = await request('/api/hottest/games', {}, first.data.token);
    assert.equal(hosted.status, 200, 'OAuth account can host a game');
    const promote = async (endpoint, token) => (await fetch(url + endpoint, {
      method: 'PATCH', headers: { Authorization: token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ rule_admin: true }),
    })).status;
    assert.equal(await promote('/api/hottest/me', first.data.token), 400, 'profile allowlist protects rule role');
    assert.equal(await promote('/api/collections/users/records/' + me.data.id, first.data.token), 403, 'users cannot update their role directly');
    assert.equal((await request('/api/hottest/admin/rules', undefined, first.data.token)).status, 403, 'party hosting does not grant editor access');
    assert(providerRequests.includes('/token') && providerRequests.includes('/userinfo'), 'real OAuth token/userinfo path exercised');

    const methods = await request('/api/collections/users/auth-methods');
    assert.equal(methods.data.otp.enabled, true);
    assert.equal((await request('/api/collections/users/request-otp', { email: 'new-code@example.com' })).status, 503, 'no pending accounts or sendmail fallback when SMTP is disabled');
    const missing = await request('/api/collections/users/records?filter=' + encodeURIComponent('email="new-code@example.com"'), undefined, admin.data.token);
    assert.equal(missing.data.totalItems, 0);
    const smtp = await fetch(url + '/api/settings', { method: 'PATCH', headers: { Authorization: admin.data.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ smtp: { enabled: true, host: 'smtp.invalid', port: 465, tls: true, username: 'test', password: 'test-only' } }) });
    assert.equal(smtp.status, 200);
    const getCode = async email => {
      for (let attempt = 0; attempt < 50; attempt++) {
        const message = await request('/__test/mail/' + encodeURIComponent(email));
        const code = message.data.html.match(/\b(\d{8})\b/);
        if (code) return code[1];
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.fail('temporary mail capture received an email');
    };
    const otpRequest = await request('/api/collections/users/request-otp', { email: 'new-code@example.com', guest: false, verified: true, name: 'Untrusted name', rule_admin: true });
    assert.equal(otpRequest.status, 200, 'new email can request a code');
    assert(!otpRequest.data.token && !otpRequest.data.record, 'requesting a code grants no session or account details');
    const code = await getCode('new-code@example.com');
    const beforeLogin = await request('/api/collections/users/records?filter=' + encodeURIComponent('email="new-code@example.com"'), undefined, admin.data.token);
    const pending = beforeLogin.data.items[0];
    assert.equal(pending.verified, false, 'caller cannot pre-verify an email');
    assert.equal(pending.name, 'Player', 'caller cannot inject arbitrary signup data');
    assert.equal((await request('/api/collections/users/auth-with-otp', { otpId: otpRequest.data.otpId, password: code === '00000000' ? '11111111' : '00000000' })).status, 400, 'incorrect code is denied');
    const emailAuth = await request('/api/collections/users/auth-with-otp', { otpId: otpRequest.data.otpId, password: code });
    assert.equal(emailAuth.status, 200, 'valid code signs up the email account');
    assert.equal(emailAuth.data.record.verified, true);
    assert.equal((await request('/api/collections/users/auth-with-otp', { otpId: otpRequest.data.otpId, password: code })).status, 400, 'used code cannot be replayed');
    const emailMe = await request('/api/hottest/me', undefined, emailAuth.data.token);
    assert.equal(emailMe.data.guest, false);
    assert.equal(emailMe.data.rule_admin, false, 'email signup cannot grant the editor role');
    const emailGame = await request('/api/hottest/games', {}, emailAuth.data.token);
    assert.equal(emailGame.status, 200, 'verified email account can host');
    const guest = await request('/api/hottest/guest', { name: 'Code flow guest', rule_admin: true });
    assert.equal(guest.data.record.rule_admin, false, 'guest signup cannot grant the editor role');
    assert.equal(guest.status, 200);
    assert.equal((await request(`/api/hottest/games/${emailGame.data.game_code}/join`, {}, guest.data.token)).status, 200);
    assert.equal((await request('/api/hottest/transfer', { guest_token: guest.data.token }, first.data.token)).status, 200, 'existing guest proof can transfer participation into a signed-in account');
    const transferred = await request(`/api/hottest/games/${emailGame.data.game_code}`, undefined, first.data.token);
    assert.equal(transferred.status, 200);
    assert(transferred.data.players.some(player => player.id === first.data.record.id));
    assert(!transferred.data.players.some(player => player.id === guest.data.record.id));
    // Verify email-code sign-in reuses a Google identity, including its name.
    const googleCode = await request('/api/collections/users/request-otp', { email: 'oauth-test@example.com' });
    assert.equal(googleCode.status, 200);
    const googleEmailAuth = await request('/api/collections/users/auth-with-otp', { otpId: googleCode.data.otpId, password: await getCode('oauth-test@example.com') });
    assert.equal(googleEmailAuth.status, 200);
    assert.equal(googleEmailAuth.data.record.id, first.data.record.id, 'email code reuses the existing Google account');
    assert.equal(googleEmailAuth.data.record.name, first.data.record.name, 'existing display names are preserved');
    assert.equal((await request('/api/collections/users/request-otp', { email: 'new-code@example.com' })).status, 429, 'per-email cooldown prevents immediate resends');
    const burst = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await request('/api/collections/users/request-otp', { email: `burst-${attempt}@example.com` });
      burst.push(response.status);
      if (response.status === 429) break;
    }
    assert(burst.includes(429), 'per-IP request limit protects email allowance; statuses: ' + burst.join(','));
    const limits = await request('/api/collections/email_login_limits/records', undefined, emailAuth.data.token);
    assert.equal(limits.status, 403, 'email throttle records are private');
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
