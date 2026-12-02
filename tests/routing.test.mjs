import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAppBase, isAppPath, sharedAppUrl, launchedPreviewRedirect } from '../frontend/src/game/routing.ts';

test('preview and launch paths are explicit and invalid deployment settings fail', () => {
  assert.equal(normalizeAppBase(), '/');
  assert.equal(normalizeAppBase('/'), '/');
  assert.equal(normalizeAppBase(' /_/ '), '/_');
  for (const invalid of ['preview', '//other.site', '/random', '/_?secret=1']) assert.throws(() => normalizeAppBase(invalid), /VITE_APP_BASE_PATH/);
});
test('preview entry is confined to its path boundary', () => {
  for (const path of ['/_', '/_/', '/_/game/winter', '/_/votes/winter']) assert.equal(isAppPath(path, '/_'), true);
  for (const path of ['/', '/game/winter', '/_other', '/pair']) assert.equal(isAppPath(path, '/_'), false);
  assert.equal(isAppPath('/game/winter', '/'), true);
});
test('invite and TV pairing links include the deployment prefix', () => {
  const origin = 'https://hottest100game.com';
  assert.equal(sharedAppUrl('/join/winter', origin, '/_'), `${origin}/_/join/winter`);
  assert.equal(sharedAppUrl('/pair', origin, '/_'), `${origin}/_/pair`);
  assert.equal(sharedAppUrl('/login?next=%2Fnew%3Fpair%3DABCDEF', origin, '/_'), `${origin}/_/login?next=%2Fnew%3Fpair%3DABCDEF`);
  assert.equal(sharedAppUrl('/join/winter', origin, '/'), `${origin}/join/winter`);
  assert.throws(() => sharedAppUrl('//external.site', origin, '/_'), /local route/);
});
test('launch preserves old preview bookmarks and their query strings', () => {
  assert.equal(launchedPreviewRedirect('/_/votes/winter', '?joining=1', '#votes', '/'), '/votes/winter?joining=1#votes');
  assert.equal(launchedPreviewRedirect('/_', '', '', '/'), '/');
  assert.equal(launchedPreviewRedirect('/_//external.site', '', '', '/'), '/external.site');
  assert.equal(launchedPreviewRedirect('/_/game/winter', '', '', '/_'), undefined);
  assert.equal(launchedPreviewRedirect('/_other', '', '', '/'), undefined);
});
