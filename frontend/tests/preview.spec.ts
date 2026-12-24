import { test, expect, type Page } from '@playwright/test';

const preview = process.env.TEST_APP_BASE_PATH === '/_';
const event = { id: 'event', year: 2026, title: 'Hottest 100', enabled: true, phase: 'live', starts_at: '2026-01-01T00:00:00Z', ends_at: '2099-01-01T00:00:00Z', default_delay: 30 };
const record = { id: 'host', name: 'Preview host', guest: false, collectionId: 'users', collectionName: 'users' };
const token = `test.${Buffer.from(JSON.stringify({ exp: 4070908800 })).toString('base64url')}.test`;

async function mockApp(page: Page, ruleAdmin = false) {
  await page.addInitScript(auth => {
    localStorage.setItem('pocketbase_auth', JSON.stringify(auth));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Test clipboard refusal'); } } });
  }, { token, record });
  await page.route('**/*.m3u8', r => r.abort());
  await page.route('**/api/realtime*', r => r.abort());
  await page.route('**/event-config.json', r => r.fulfill({ json: event }));
  await page.route('**/catalogue-2026.json', r => r.fulfill({ json: [] }));
  await page.route('**/api/hottest/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/hottest', '');
    if (path === '/config') return route.fulfill({ json: { event, local: false } });
    if (path === '/me') return route.fulfill({ json: { ...record, rule_admin: ruleAdmin } });
    if (path === '/admin/rules' && ruleAdmin) return route.fulfill({ json: { event: event.id, year: event.year, songs: [], suggestions: [] } });
    if (path === '/my-games' || path === '/history') return route.fulfill({ json: [] });
    if (path === '/games/winter') return route.fulfill({ json: { id: 'game', game_code: 'winter', owner: record.id, event: 'event', delay: 30, players: [{ id: record.id, name: record.name, songs: [] }] } });
    return route.fulfill({ status: 404, json: { message: 'Unexpected test request' } });
  });
}

test('rules editor follows the app route prefix', async ({ page }) => {
  await mockApp(page, true);
  const base = preview ? '/_' : '';
  await page.goto(`${base}/`);
  const editor = page.getByRole('link', { name: 'Edit game rules' });
  await expect(editor).toHaveAttribute('href', `${base}/admin/rules`);
  await editor.click();
  await expect(page.getByText('0 / 0 complete · 0 left')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /Edit game rules/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', base || '/');
});

test('preview root is a holding page without game API calls or radio', async ({ page }) => {
  test.skip(!preview, 'Run against a preview-mode server with TEST_APP_BASE_PATH=/_');
  await page.clock.install({ time: new Date('2027-01-22T01:59:55Z') });
  await page.clock.pauseAt(new Date('2027-01-22T02:00:00Z'));
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  for (const path of ['/', '/game/winter', '/_other']) {
    await page.goto(path);
    await expect(page.getByText('23 January 2027 · Midday AEST')).toBeVisible();
    await expect(page.locator('.countdown strong').first()).toHaveText('1');
    await expect(page.locator('time')).toHaveAttribute('datetime', '2027-01-23T12:00:00+10:00');
    await expect(page.locator('a[href^="/_"]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'How to play' })).toHaveAttribute('href', '/how-to-play');
    await expect(page.locator('audio')).toHaveCount(0);
    expect(requests).toEqual([]);
  }
  await page.clock.fastForward(60000);
  await expect(page.locator('.countdown strong').first()).toHaveText('0');
  await expect(page.locator('.countdown strong').nth(1)).toHaveText('23');
  await expect(page.locator('.countdown strong').nth(2)).toHaveText('59');
  await page.getByRole('link', { name: 'How to play' }).click();
  await expect(page).toHaveURL(/\/how-to-play$/);
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
  await expect(page.getByText(/Alex can only whisper/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  await expect(page.locator('audio')).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.goto('/how-to-play/');
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  expect(requests).toEqual([]);
});

test('preview deep links, invitations and party navigation keep their prefix', async ({ page, baseURL }) => {
  test.skip(!preview, 'Run against a preview-mode server with TEST_APP_BASE_PATH=/_');
  await mockApp(page);
  await page.goto('/_/settings/winter');
  await expect(page.getByRole('heading', { name: 'Manage party', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Copy invite link', exact: true }).click();
  await expect(page.getByLabel('Invite link', { exact: true })).toHaveValue(`${baseURL}/_/join/winter`);
  await expect(page.locator('a.back')).toHaveAttribute('href', '/_/game/winter');
  await page.locator('a.back').click();
  await page.getByRole('button', { name: 'Display settings', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Manage party', exact: true })).toHaveAttribute('href', '/_/settings/winter');
  await page.goto('/_/votes/winter');
  await expect(page.getByRole('heading', { name: 'Import a vote image', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Import a vote image', exact: true })).toBeVisible();
  await expect(page.locator('a.back')).toHaveAttribute('href', '/_/settings/winter');
});

test('root launch redirects legacy preview links with query/hash intact', async ({ page }) => {
  test.skip(preview, 'Run against a root-mode server with TEST_APP_BASE_PATH=/');
  await mockApp(page);
  await page.goto('/_/play?source=preview#radio');
  await expect(page).toHaveURL(/\/play\?source=preview#radio$/);
  await expect(page.getByRole('button', { name: 'Play radio', exact: true })).toBeVisible();
});
