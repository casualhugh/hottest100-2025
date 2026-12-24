import { test, expect, type Page } from '@playwright/test';
import postcss from 'postcss';
import { readFile } from 'node:fs/promises';

const host = { id: 'host', name: 'Hugh', guest: false, collectionId: 'users', collectionName: 'users' };
const event = { id: 'event', title: 'Hottest 100', year: 2026, enabled: true, phase: 'live', starts_at: '2026-01-01T00:00:00Z', ends_at: '2099-01-01T00:00:00Z', default_delay: 30 };
const songs = [{ id: 'one', name: 'First Song', artist: 'Artist One', year: 2026 }, { id: 'two', name: 'Second Song', artist: 'Artist Two', year: 2026 }];

async function mockGame(page: Page, guest = false) {
  const record = { ...host, guest };
  const token = `test.${Buffer.from(JSON.stringify({ exp: 4070908800 })).toString('base64url')}.test`;
  await page.addInitScript(auth => localStorage.setItem('pocketbase_auth', JSON.stringify(auth)), { token, record });
  const state = {
    removed: false, closed: false, delay: 30, songs: ['one'], name: host.name,
    configFailures: 0, authRejected: false, identityFailures: 0,
    games: [{ id: 'game', game_code: 'winter', owner: guest ? 'other-host' : host.id }],
    pairableCodes: ['winter'], pairedCode: '', configAuthorization: [] as (string | undefined)[],
  };
  await page.route('**/catalogue-2026.json', r => r.fulfill({ json: songs }));
  await page.route('**/event-config.json', r => r.fulfill({ json: event }));
  await page.route('**/*.m3u8', r => r.abort());
  await page.route('**/api/realtime*', r => r.abort());
  await page.route('**/api/hottest/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/hottest', '');
    if (path === '/config') {
      state.configAuthorization.push(route.request().headers().authorization);
      if (state.configFailures-- > 0) return route.fulfill({ status: 503, json: { message: 'Temporarily unavailable.' } });
      return route.fulfill({ json: { event, local: false } });
    }
    if (path === '/me') {
      if (state.authRejected) return route.fulfill({ status: 401, json: { message: 'Expired session.' } });
      if (state.identityFailures-- > 0) return route.fulfill({ status: 503, json: { message: 'Try again.' } });
      if (route.request().method() === 'PATCH') state.name = route.request().postDataJSON().name.trim();
      return route.fulfill({ json: { ...record, name: state.name } });
    }
    if (path === '/my-games') return route.fulfill({ json: state.removed || state.closed ? [] : state.games });
    if (path === '/history') return route.fulfill({ json: [] });
    const pairing = /^\/games\/([^/]+)\/pair$/.exec(path);
    if (pairing) {
      const code = decodeURIComponent(pairing[1]);
      if (!state.pairableCodes.includes(code)) return route.fulfill({ status: 403, json: { message: 'Join this game before connecting a TV.' } });
      state.pairedCode = code; return route.fulfill({ json: { success: true } });
    }
    const gameRequest = /^\/games\/([^/]+)$/.exec(path);
    if (gameRequest) {
      const code = decodeURIComponent(gameRequest[1]);
      if (state.closed) return route.fulfill({ status: 404, json: { message: 'Game closed.' } });
      if (state.removed) return route.fulfill({ status: 403, json: { message: 'You are no longer in this game.' } });
      const summary = state.games.find(game => game.game_code === code);
      if (!summary) return route.fulfill({ status: 404, json: { message: 'Game closed.' } });
      return route.fulfill({ json: { id: summary.id, game_code: code, event: 'event', owner: summary.owner, delay: state.delay, players: [{ id: host.id, name: state.name, songs: state.songs }] } });
    }
    return route.fulfill({ status: 404, json: { message: 'Unexpected test request.' } });
  });
  return state;
}

test('home fits short screens and shows seconds throughout the final day', async ({ page }) => {
  await mockGame(page);
  const start = Date.parse('2027-01-23T02:00:00Z');
  await page.clock.install({ time: start - 86405000 });
  await page.clock.pauseAt(start - 86400000);
  const config = { ...event, phase: 'auto', starts_at: new Date(start).toISOString() };
  await page.route('**/api/hottest/config', r => r.fulfill({ json: { event: config, local: false } }));
  await page.route('**/api/hottest/rule-suggestions', r => r.fulfill({ json: {
    year: event.year, open: true, server_time: new Date().toISOString(), closes_at: event.ends_at
  } }));
  await page.goto('/');
  await expect(page.locator('.rule-suggestions summary')).toBeVisible();
  const digits = page.locator('.countdown strong');
  await expect(digits).toHaveText(['1', '00', '00']);
  for (const [width, height] of [[960, 480], [1024, 540], [1280, 600], [1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollHeight), String(height)).toBeLessThanOrEqual(height);
  }
  await page.clock.fastForward(1000);
  await expect(digits).toHaveText(['23', '59', '59']);
  await page.clock.fastForward(82800000);
  await expect(digits).toHaveText(['0', '59', '59']);
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.clock.fastForward(3599000);
  await expect(page.locator('.live-pill')).toHaveText('Hottest 100 live');
});

test('live tag appears once and hands back to the normal rules', async ({ page }) => {
  await mockGame(page);
  await page.clock.install();
  await page.route('**/api/hottest/history', r => r.fulfill({ json: [{
    id: 'tag', title: 'First Song', artist: 'Artist One', song: 'one', rule: 'Swap seats.',
    position: 95, played_at: new Date(Date.now() - 60000).toISOString()
  }] }));
  await page.goto('/game/winter');
  await expect(page.locator('.rule-label')).toHaveText('Song rule');
  await page.clock.runFor(7500);
  await expect(page.locator('.rule-label')).toHaveText('Your votes');
  await page.clock.runFor(7500);
  await expect(page.locator('.rule-label')).toHaveText('Countdown challenge');
  await page.clock.runFor(15000);
  await expect(page.getByText(/Tag @hughs\.clues/)).toBeVisible();
  await page.clock.runFor(7500);
  await expect(page.locator('.rule-label')).toHaveText('Your votes');
  await page.clock.runFor(30000);
  await expect(page.locator('.rule-label')).toHaveText('Countdown challenge');
});

for (const phase of ['upcoming', 'live']) {
  test(`game display shows the current track while ${phase}`, async ({ page }) => {
    await mockGame(page);
    const config = { ...event, phase, starts_at: new Date(Date.now() + 3600000).toISOString() };
    await page.route('**/api/hottest/config', r => r.fulfill({ json: { event: config, local: false } }));
    await page.route('**/api/hottest/history', r => r.fulfill({ json: [{
      id: 'play', title: 'Sick', artist: 'Sly Withers', song: 'one', rule: 'Everyone swaps seats.',
      position: phase === 'live' ? 100 : 0,
      // Upcoming station metadata is immediate; only live countdown rules use the radio delay.
      played_at: new Date(Date.now() - (phase === 'live' ? 60000 : 1000)).toISOString()
    }] }));
    await page.addInitScript(() => localStorage.setItem('hide-game-code', 'true'));
    await page.setViewportSize({ width: 767, height: 740 });
    await page.goto('/game/winter');
    await expect(page.locator('.song-artist')).toHaveText('Sly Withers');
    if (phase === 'upcoming') {
      await expect(page.locator('.song-title')).toHaveText('Sick');
      await expect(page.getByText('(Not part of countdown)')).toBeVisible();
      await expect(page.locator('.players-strip')).toContainText('0/1');
      await expect(page.getByText('Everyone swaps seats.')).toHaveCount(0);
    } else {
      await expect(page.locator('.song-title')).toHaveText('#100 Sick');
      await expect(page.getByText('Everyone swaps seats.')).toBeVisible();
      await expect(page.locator('.players-strip')).toContainText('1/1');
    }
  });
}

test('home offers the host a resume action and members their joined games', async ({ page }) => {
  await mockGame(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Resume hosting' })).toHaveAttribute('href', '/game/winter');
  await page.getByRole('button', { name: 'Choose one of your games' }).click();
  await page.getByRole('list', { name: 'Your games' }).getByRole('button', { name: /winter/ }).click();
  await expect(page.getByLabel('Game code', { exact: true })).toHaveValue('winter');
  await page.getByRole('button', { name: 'Rejoin game', exact: true }).click();
  await expect(page).toHaveURL(/\/game\/winter$/);
  await expect(page.getByRole('button', { name: 'Display settings' })).toBeVisible();
});

test('public availability retries after an outage without sending the saved session', async ({ page }) => {
  const state = await mockGame(page); state.configFailures = 1;
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByText('The game server is unavailable. Reconnecting…')).toBeVisible();
  expect(state.configAuthorization).toEqual([undefined]);
  await page.clock.fastForward(5500);
  await expect(page.getByRole('link', { name: 'Resume hosting' })).toBeVisible();
  expect(state.configAuthorization).toEqual([undefined, undefined]);
});

test('a temporary identity failure preserves a valid saved guest session', async ({ page }) => {
  const state = await mockGame(page, true); state.identityFailures = 1;
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign out Hugh' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pocketbase_auth')!).record.id)).toBe('host');
});

test('a valid token repairs a corrupted stored identity record', async ({ page }) => {
  await mockGame(page, true);
  await page.addInitScript(() => {
    const saved = JSON.parse(localStorage.getItem('pocketbase_auth')!);
    localStorage.setItem('pocketbase_auth', JSON.stringify({ token: saved.token, record: 'damaged' }));
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign out Hugh' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pocketbase_auth')!).record.id)).toBe('host');
});

test('an authentication rejection does not report the public backend as offline', async ({ page }) => {
  const state = await mockGame(page); state.authRejected = true;
  await page.goto('/');
  await expect(page.getByLabel('Game code', { exact: true })).toBeVisible();
  await expect(page.getByText('The game server is unavailable. Reconnecting…')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('pocketbase_auth'))).toBeNull();
});

for (const guest of [false, true]) {
  test(`${guest ? 'a regular participant' : 'the host'} can confirm their only active game when pairing a TV`, async ({ page }) => {
    const state = await mockGame(page, guest);
    await page.goto('/connect?pair=ABCDEF');
    await expect(page.locator('.pair-game-card')).toContainText(guest ? 'Joined' : 'Hosting');
    await page.getByRole('button', { name: 'Connect TV to winter' }).click();
    await expect(page).toHaveURL(/\/game\/winter$/);
    expect(state.pairedCode).toBe('winter');
  });
}

test('TV pairing lists multiple memberships with the current game first', async ({ page }) => {
  const state = await mockGame(page);
  state.games = [
    { id: 'first', game_code: 'winter', owner: host.id },
    { id: 'second', game_code: 'summer', owner: 'other-host' },
  ];
  state.pairableCodes = ['winter', 'summer'];
  await page.addInitScript(() => localStorage.setItem('current-game:http://127.0.0.1:8090', 'summer'));
  await page.goto('/connect?pair=ABCDEF');
  const options = page.locator('.pair-game-option');
  await expect(options).toHaveCount(2);
  await expect(options.first()).toContainText('summer');
  await expect(options.first()).toContainText('Currently viewing');
  await expect(options.nth(1)).toContainText('Hosting');
  await options.nth(1).click();
  await page.getByRole('button', { name: 'Connect TV to winter' }).click();
  expect(state.pairedCode).toBe('winter');
});

test('TV pairing retains manual game-code entry as a fallback', async ({ page }) => {
  const state = await mockGame(page); state.games = [];
  await page.goto('/connect?pair=ABCDEF');
  await page.getByLabel('Game code', { exact: true }).fill('winter');
  await page.getByRole('button', { name: 'Connect TV', exact: true }).click();
  expect(state.pairedCode).toBe('winter');
});

test('a guest can find social sign-in from home or their party and return to that party', async ({ page }) => {
  await mockGame(page, true);
  await page.route('**/api/collections/users/auth-methods', route => route.fulfill({ json: { oauth2: { enabled: false, providers: [] } } }));
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in to keep your games', exact: true })).toHaveAttribute('href', '/login?next=%2F');
  await page.goto('/settings/winter');
  await page.getByRole('link', { name: 'Sign in to save your place', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Apple' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to party', exact: true })).toHaveAttribute('href', '/settings/winter');
});

test('a guest changes their own name without replacing their membership or votes', async ({ page }) => {
  const state = await mockGame(page, true);
  await page.goto('/settings/winter');
  await page.getByRole('button', { name: 'Change display name', exact: true }).click();
  await page.getByLabel('Display name', { exact: true }).fill('  DJ Hugh  ');
  await page.getByRole('button', { name: 'Save name', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Your name has been updated.');
  await expect(page.locator('.player-row').first()).toContainText('DJ Hugh (you)');
  expect(state.name).toBe('DJ Hugh');
  expect(state.songs).toEqual(['one']);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pocketbase_auth')!).record.id)).toBe('host');
});

test('a failed name change keeps the current name and allows correction or cancellation', async ({ page }) => {
  const state = await mockGame(page, true);
  await page.route('**/api/hottest/me', async route => {
    if (route.request().method() === 'PATCH') return route.fulfill({ status: 503, json: { message: 'Try again shortly.' } });
    return route.fallback();
  });
  await page.goto('/settings/winter');
  await page.getByRole('button', { name: 'Change display name', exact: true }).click();
  await page.getByLabel('Display name', { exact: true }).fill('New name');
  await page.getByRole('button', { name: 'Save name', exact: true }).click();
  await expect(page.locator('.error')).toContainText('Try again shortly');
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('New name');
  expect(state.name).toBe('Hugh');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveCount(0);
});

test('guest sign-out requires a choice and cancellation keeps access', async ({ page }) => {
  await mockGame(page, true); await page.goto('/');
  await page.getByRole('button', { name: 'Sign out Hugh', exact: true }).click();
  const warning = page.getByRole('dialog', { name: 'Sign out as a guest?', exact: true });
  await expect(warning).toBeVisible();
  await expect(warning.getByRole('link', { name: 'Sign in to keep my games', exact: true })).toHaveAttribute('href', '/login?next=%2F');
  await warning.getByRole('button', { name: 'Stay signed in', exact: true }).click();
  await expect(warning).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out Hugh', exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pocketbase_auth')!).token)).not.toBe('');
  await page.getByRole('button', { name: 'Sign out Hugh', exact: true }).click();
  await warning.getByRole('button', { name: 'Sign out anyway', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out Hugh', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pocketbase_auth') || '{}').token || '')).toBe('');
});

test('account users can sign out without the guest warning', async ({ page }) => {
  await mockGame(page); await page.goto('/');
  await page.getByRole('button', { name: 'Sign out Hugh', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Sign out as a guest?', exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out Hugh', exact: true })).toHaveCount(0);
});

for (const guest of [false, true]) {
  test(`a returning ${guest ? 'guest' : 'signed-in player'} joins without a confirmation click`, async ({ page }) => {
    await mockGame(page, guest);
    let joins = 0;
    await page.route('**/api/hottest/games/winter/join', route => { joins++; return route.fulfill({ json: { game_code: 'winter', players: [{ id: host.id, songs: ['one'] }] } }); });
    await page.goto('/join/winter');
    await expect(page).toHaveURL(/\/game\/winter$/);
    await expect(page.getByRole('button', { name: 'Display settings', exact: true })).toBeVisible();
    expect(joins).toBe(1);
    await expect(page.getByRole('button', { name: 'Join game', exact: true })).toHaveCount(0);
  });
}

test('a failed automatic join offers retry without looping requests', async ({ page }) => {
  await mockGame(page, true);
  let joins = 0;
  await page.route('**/api/hottest/games/winter/join', route => {
    joins++;
    return route.fulfill(joins === 1 ? { status: 503, json: { message: 'Temporary outage.' } } : { json: { game_code: 'winter', players: [{ id: host.id, songs: ['one'] }] } });
  });
  await page.goto('/join/winter');
  await expect(page.locator('.error')).toContainText('Temporary outage');
  expect(joins).toBe(1);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page).toHaveURL(/\/game\/winter$/);
  expect(joins).toBe(2);
});

for (const skip of [false, true]) {
  test(`a player without votes lands in vote entry and can ${skip ? 'skip it' : 'save a partial list and play'}`, async ({ page }) => {
    const state = await mockGame(page, true); state.songs = [];
    await page.route('**/api/hottest/games/winter/join', route => route.fulfill({ json: { game_code: 'winter', players: [{ id: host.id, songs: [] }] } }));
    await page.route('**/api/hottest/games/winter/votes/host', route => {
      state.songs = route.request().postDataJSON().songs;
      return route.fulfill({ json: { success: true } });
    });
    await page.goto('/join/winter');
    await expect(page).toHaveURL(/\/votes\/winter\?joining=1$/);
    await expect(page.getByRole('heading', { name: 'Add your votes', exact: true })).toBeVisible();
    if (skip) await page.getByRole('link', { name: 'Skip for now', exact: true }).click();
    else {
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await page.getByLabel('Song or artist').fill('First');
      await page.getByRole('button', { name: 'First Song Artist One' }).click();
      await page.getByRole('button', { name: 'Save and play', exact: true }).click();
    }
    await expect(page).toHaveURL(/\/game\/winter$/);
    expect(state.songs).toHaveLength(skip ? 0 : 1);
  });
}

test('one radio session continues through party controls and vote entry', async ({ page }) => {
  await mockGame(page);
  await page.addInitScript(() => {
    // Isolate player ownership/navigation from the external broadcast and autoplay policies.
    const playing = new WeakSet<HTMLMediaElement>();
    HTMLMediaElement.prototype.canPlayType = () => 'probably';
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { configurable: true, get: () => '', set: () => {} });
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get() { return !playing.has(this); } });
    HTMLMediaElement.prototype.play = function () {
      playing.add(this); this.dataset.playCalls = String(Number(this.dataset.playCalls || 0) + 1);
      this.dispatchEvent(new Event('play')); return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () {
      playing.delete(this); this.dataset.pauseCalls = String(Number(this.dataset.pauseCalls || 0) + 1);
      this.dispatchEvent(new Event('pause'));
    };
  });
  await page.goto('/game/winter');
  await page.getByRole('button', { name: 'Play radio', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause radio', exact: true })).toBeVisible();
  await page.locator('audio').evaluate(el => { el.dataset.session = 'original-radio'; });
  await page.getByRole('button', { name: 'Display settings', exact: true }).click();
  await page.getByRole('link', { name: 'Manage party', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause radio', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Edit my votes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause radio', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByLabel('Song or artist').fill('Second');
  await expect(page.locator('audio')).toHaveCount(1);
  await expect(page.locator('audio')).toHaveAttribute('data-session', 'original-radio');
  await expect(page.locator('audio')).toHaveAttribute('data-play-calls', '1');
  await expect(page.locator('audio')).not.toHaveAttribute('data-pause-calls');
  await page.getByRole('button', { name: 'Pause radio', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play radio', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back to party', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play radio', exact: true })).toBeVisible();
  await expect(page.locator('audio')).toHaveAttribute('data-pause-calls', '1');
});

for (const failed of [false, true]) {
  test(`vote editing is locked during ${failed ? 'a failed' : 'a successful'} save`, async ({ page }) => {
    const state = await mockGame(page);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/hottest/games/winter/votes/host', async route => {
      await gate;
      if (failed) return route.fulfill({ status: 503, json: { message: 'Try again.' } });
      state.songs = route.request().postDataJSON().songs;
      return route.fulfill({ json: { success: true } });
    });
    await page.goto('/votes/winter');
    await expect(page.getByRole('button', { name: 'Screenshot', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('input[type=file]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByLabel('Song or artist').fill('Second');
    await page.getByRole('button', { name: 'Second Song Artist Two' }).click();
    await page.getByRole('button', { name: 'Save votes', exact: true }).click();
    await expect(page.getByLabel('Song or artist')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Screenshot', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Remove First Song', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Saving votes...', exact: true })).toBeDisabled();
    release();
    await expect(page.getByLabel('Song or artist')).toBeEnabled();
    if (failed) {
      await expect(page.getByRole('status')).toContainText('Not saved');
      expect(await page.evaluate(() => localStorage.getItem('votes:2026:winter:host'))).toContain('two');
    } else {
      await expect(page.getByRole('status')).toHaveText('2 votes saved');
      expect(await page.evaluate(() => localStorage.getItem('votes:2026:winter:host'))).toBeNull();
    }
    await expect(page.getByRole('link', { name: 'Back to party' })).toHaveAttribute('href', '/settings/winter');
  });
}

for (const closed of [false, true]) {
  test(`${closed ? 'closed games' : 'removed players'} return home with an explanation`, async ({ page }) => {
    const state = await mockGame(page, true);
    await page.clock.install();
    await page.goto('/game/winter');
    await expect(page.getByRole('button', { name: 'Display settings' })).toBeVisible();
    if (closed) state.closed = true; else state.removed = true;
    await page.clock.fastForward(11000);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.home-notice')).toContainText(closed ? 'closed' : 'no longer in');
  });
}

test('a stalled history request shows a connection warning and can recover', async ({ page }) => {
  await mockGame(page);
  await page.clock.install();
  await page.goto('/play');
  await expect(page.getByRole('button', { name: 'Display settings' })).toBeVisible();
  await expect(page.locator('.connection')).toHaveCount(0);
  await page.route('**/api/hottest/history', () => { /* Intentionally never settle: request timeout must recover. */ });
  await page.clock.fastForward(11000);
  await page.clock.fastForward(11000);
  await expect(page.locator('.connection')).toContainText('Reconnecting');
  await page.unroute('**/api/hottest/history');
  await page.clock.fastForward(11000);
  await expect(page.locator('.connection')).toHaveCount(0);
});

test('a pending guest transfer remains recoverable after a failed attempt', async ({ page }) => {
  await mockGame(page);
  await page.addInitScript(() => localStorage.setItem('pending-guest-transfer:http://127.0.0.1:8090', JSON.stringify({ guestToken: 'guest-proof', guestId: 'guest', accountId: 'host' })));
  let attempts = 0;
  await page.route('**/api/hottest/transfer', route => {
    attempts++;
    return route.fulfill(attempts === 1 ? { status: 503, json: { message: 'Temporary outage.' } } : { json: { success: true } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Finish moving my votes' }).click();
  await expect(page.locator('.error')).toContainText('Temporary outage');
  expect(await page.evaluate(() => localStorage.getItem('pending-guest-transfer:http://127.0.0.1:8090'))).toContain('guest-proof');
  await page.getByRole('button', { name: 'Finish moving my votes' }).click();
  await expect(page.getByRole('complementary', { name: 'Guest vote recovery' })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('pending-guest-transfer:http://127.0.0.1:8090'))).toBeNull();
});

test('legacy TV display keeps the footer at viewport bottom and settings on the right', async ({ page }) => {
  await mockGame(page);
  const config = { ...event, phase: 'upcoming', starts_at: new Date(Date.now() + 3600000).toISOString() };
  await page.route('**/api/hottest/config', r => r.fulfill({ json: { event: config, local: false } }));
  // When running against a production build, emulate the older CSS parser by
  // dropping declarations the TV doesn't understand, leaving fallback values.
  await page.route('**/assets/*.css', async route => {
    const filename = new URL(route.request().url()).pathname.split('/').pop()!;
    const css = postcss.parse(await readFile(new URL('../dist/assets/' + filename, import.meta.url), 'utf8'));
    css.walkDecls(decl => {
      if (/^(inset|gap|row-gap|column-gap|grid-gap)$/.test(decl.prop) ||
          /dvh|clamp\(|(?:^|\s)(?:min|max)\(|env\(/.test(decl.value) ||
          (decl.prop === 'display' && decl.value === 'grid')) decl.remove();
    });
    await route.fulfill({ contentType: 'text/css', body: css.toString() });
  });
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined, configurable: true });
    Object.defineProperty(Element.prototype, 'webkitRequestFullscreen', { value: undefined, configurable: true });
    Object.defineProperty(Element.prototype, 'webkitRequestFullScreen', { value: undefined, configurable: true });
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined, configurable: true });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { value: undefined, configurable: true });
  });
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/game/winter');
  await expect(page.locator('.countdown strong').first()).toBeVisible();
  // Simulate missing layout features on the modern test engine. This exercises
  // fallback styles, not an actual Tizen/old-Chromium implementation.
  await page.evaluate(() => document.documentElement.classList.add('no-flex-gap', 'no-grid'));
  await page.addStyleTag({ content: '.display-header, .game-invite, .display-buttons, .countdown, .players-strip { gap: 0 !important; }' });
  const footer = await page.locator('.song-footer').boundingBox();
  const invite = await page.locator('.invite-text').boundingBox();
  const qr = await page.locator('.display-qr').boundingBox();
  const digits = await page.locator('.countdown span').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().toJSON()));
  expect(footer!.y + footer!.height).toBeCloseTo(600, 0);
  expect(invite!.x - (qr!.x + qr!.width)).toBeGreaterThanOrEqual(12);
  expect(digits[1].x - digits[0].right).toBeGreaterThanOrEqual(12);
  await expect(page.getByRole('button', {name: 'Full screen', exact: true})).toHaveCount(0);
  await page.getByRole('button', { name: 'Display settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Display settings' });
  await expect(panel).toBeVisible();
  const bounds = await panel.boundingBox();
  expect(bounds!.x + bounds!.width).toBeCloseTo(1280, 0);
  expect(bounds!.height).toBeCloseTo(600, 0);
  await expect(page.locator('.display-settings-backdrop')).toBeVisible();
  await panel.getByRole('button', { name: 'Close display settings' }).click();
  await expect(panel).toBeHidden();
});

test('WebKit fullscreen methods and events work when standard API is absent', async ({ page }) => {
  await mockGame(page);
  await page.addInitScript(() => {
    let active: Element | null = null;
    Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined, configurable: true });
    Object.defineProperty(document, 'webkitFullscreenEnabled', { value: true });
    Object.defineProperty(document, 'webkitFullscreenElement', { get: () => active });
    Object.defineProperty(Element.prototype, 'webkitRequestFullscreen', { configurable: true, value: function () {
      active = document.documentElement; document.dispatchEvent(new Event('webkitfullscreenchange'));
    } });
    Object.defineProperty(document, 'webkitExitFullscreen', { value: () => {
      active = null; document.dispatchEvent(new Event('webkitfullscreenchange'));
    } });
    Object.defineProperty(document, 'exitFullscreen', { value: undefined });
  });
  await page.goto('/play');
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  await page.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(page.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
});
