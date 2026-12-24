import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const backend = 'http://127.0.0.1:8090';
async function call(path: string, body?: unknown, token = '', method = body === undefined ? 'GET' : 'POST') {
  const r = await fetch(`${backend}/api/hottest${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: token }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text()); return r.json();
}
test('signed-in standalone display skips party requests and follows fullscreen changes', async ({ page }) => {
  const host = await call('/local/host', { name: 'Standalone test host' });
  await page.addInitScript(auth => {
    localStorage.setItem('pocketbase_auth', JSON.stringify(auth));
    let fullscreen: Element | null = null;
    Object.defineProperty(document, 'fullscreenElement', { get: () => fullscreen });
    Element.prototype.requestFullscreen = async () => {
      fullscreen = document.documentElement; document.dispatchEvent(new Event('fullscreenchange'));
    };
    document.exitFullscreen = async () => {
      fullscreen = null; document.dispatchEvent(new Event('fullscreenchange'));
    };
  }, host);
  const partyRequests: string[] = [];
  page.on('request', r => { if (r.url().includes('/api/hottest/games/')) partyRequests.push(r.url()); });
  const historyLoaded = page.waitForResponse(r => r.url().endsWith('/api/hottest/history') && r.ok());
  await page.goto('/play');
  await historyLoaded;
  await expect(page.locator('.connection')).toHaveCount(0);
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Exit full screen', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Exit full screen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  // Follow changes initiated outside the button, such as Escape.
  await page.evaluate(() => document.exitFullscreen());
  await expect(page.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
  await expect(page.locator('.connection')).toHaveCount(0);
  expect(partyRequests).toEqual([]);
});

test('host radio sync saves on keyboard release without closing settings', async ({ page }) => {
  const host = await call('/local/host', { name: 'Radio sync host' });
  const game = await call('/games', {}, host.token);
  try {
    await page.addInitScript(auth => localStorage.setItem('pocketbase_auth', JSON.stringify(auth)), host);
    await page.goto(`/game/${game.game_code}`);
    await page.getByRole('button', { name: 'Display settings', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Display settings', exact: true });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Save radio sync' })).toHaveCount(0);
    const slider = panel.getByRole('slider');
    const saved = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith(`/games/${game.game_code}`));
    await slider.press('End');
    expect((await saved).ok()).toBe(true);
    await expect(panel.getByRole('status')).toHaveText('Saved for everyone.');
    expect((await call(`/games/${game.game_code}`, undefined, host.token)).delay).toBe(120);
    await expect(slider).toBeEnabled();
    const secondSave = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith(`/games/${game.game_code}`));
    await slider.press('Home');
    expect((await secondSave).ok()).toBe(true);
    await expect(panel.getByRole('status')).toHaveText('Saved for everyone.');
    expect((await call(`/games/${game.game_code}`, undefined, host.token)).delay).toBe(0);
    await panel.getByRole('button', { name: 'Close display settings' }).click();
    await expect(panel).not.toBeVisible();
  } finally { await call(`/games/${game.game_code}`, undefined, host.token, 'DELETE'); }
});
test('guest joins without votes, saves partial votes, and TV pairing stays read-only', async ({ browser }) => {
  const config = await call('/config'); expect(config.local).toBe(true);
  const host = await call('/local/host', { name: 'Browser host' }); const game = await call('/games', {}, host.token);
  const catalogue = JSON.parse(await readFile('../data/import-2026.json', 'utf8'));
  await call('/local/simulate', { song: catalogue[0].id, position: 100, phase: 'live', played_at: new Date(Date.now() - 60000).toISOString() }, host.token);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(`/join/${game.game_code}`); await page.getByLabel('Your name').fill('Phone player');
    await page.getByRole('button', { name: 'Join game', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/votes/${game.game_code}\\?joining=1$`));
    await page.getByRole('link', { name: 'Skip for now', exact: true }).click();
    await expect(page.locator('.rule-fit')).toBeVisible();
    await expect(page.locator('.song-title')).toContainText(catalogue[0].name);
    await expect(page.locator('.display-qr')).toBeHidden();
    await page.getByRole('button', { name: 'Display settings' }).click();
    await page.getByRole('link', { name: 'Players & votes', exact: true }).click();
    await page.getByRole('link', { name: 'Edit my votes', exact: true }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByLabel('Song or artist').fill(catalogue[0].name);
    await page.locator('.song-option').first().click();
    await page.getByRole('button', { name: 'Save votes', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('1 votes saved');
    await page.reload(); await expect(page.locator('.vote-list')).toContainText(catalogue[0].name);
    await page.getByRole('link', { name: 'Back to party', exact: true }).click();
    await page.getByRole('link', { name: 'Back to game', exact: true }).click();
    await expect(page.locator('.rule-fit p')).toBeVisible();
    const fit = await page.locator('.rule-fit').evaluate(el => ({ area: el.clientHeight, content: el.querySelector('p')!.scrollHeight, width: document.documentElement.scrollWidth, viewport: innerWidth }));
    expect(fit.content).toBeLessThanOrEqual(fit.area + 2); expect(fit.width).toBeLessThanOrEqual(fit.viewport);
    await page.screenshot({ path: '../test-results/phone-game.png' });
    const tvContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); const tv = await tvContext.newPage();
    await tv.goto('/pair'); await expect(tv.locator('.pair-code')).toBeVisible(); const code = await tv.locator('.pair-code').innerText();
    await call(`/games/${game.game_code}/pair`, { code }, host.token);
    await expect(tv).toHaveURL(new RegExp(`/display/${game.game_code}`));
    await expect(tv.locator('.rule-fit')).toBeVisible();
    await expect(tv.locator('.invite-text')).toContainText(game.game_code);
    await tv.getByRole('button', { name: 'Display settings' }).click();
    await expect(tv.getByRole('link', { name: 'Manage party', exact: true })).toHaveCount(0);
    await tv.getByRole('button', { name: 'Hide game code', exact: true }).click();
    await expect(tv.locator('.invite-text')).toHaveCount(0);
    await expect(tv.locator('.display-qr')).toHaveCount(0);
    await tv.reload();
    await expect(tv.locator('.rule-fit')).toBeVisible();
    await expect(tv.locator('.invite-text')).toHaveCount(0);
    await expect(tv.locator('.display-qr')).toHaveCount(0);
    await tv.getByRole('button', { name: 'Display settings' }).click();
    await tv.getByRole('button', { name: 'Show game code', exact: true }).click();
    await expect(tv.locator('.invite-text')).toContainText(game.game_code);
    await expect(tv.locator('.display-qr img')).toBeVisible();
    await expect(tv.getByRole('link', { name: 'Add/edit votes' })).toHaveCount(0);
    await tv.screenshot({ path: '../test-results/tv-game.png' });
    await tvContext.close(); expect(errors).toEqual([]);
  } finally { await context.close(); await call(`/games/${game.game_code}`, undefined, host.token, 'DELETE'); }
});

test('browser OCR processes a synthetic image locally and offers reviewed matches', async ({ page }) => {
  const host = await call('/local/host', { name: 'OCR test host' }); const game = await call('/games', {}, host.token);
  const catalogue = JSON.parse(await readFile('../data/import-2026.json', 'utf8'));
  try {
    await page.goto('/');
    const png = await page.evaluate(({ artist, title }) => {
      const c = document.createElement('canvas'); c.width = 1400; c.height = 600; const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#192237'; ctx.fillRect(0, 0, c.width, c.height); ctx.fillStyle = 'white';
      ctx.font = 'bold 48px Arial'; ctx.fillText('MY VOTES', 60, 80); ctx.font = '40px Arial'; ctx.fillText(`${artist} — ${title}`, 60, 220);
      return c.toDataURL('image/png').split(',')[1];
    }, { artist: catalogue[0].artist, title: catalogue[0].name });
    await page.evaluate(a => localStorage.setItem('pocketbase_auth', JSON.stringify(a)), host);
    await page.goto(`/votes/${game.game_code}`); await page.getByRole('button', { name: 'Screenshot', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'synthetic-votes.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    const imageRequests: string[] = [];
    page.on('request', request => { if (request.method() === 'POST' && !request.url().startsWith(backend)) imageRequests.push(request.url()); });
    await page.getByRole('button', { name: 'Read my votes' }).click();
    await expect(page.getByText('Recognition finished.', { exact: false })).toBeVisible({ timeout: 90000 });
    await expect(page.locator('.match-row').first()).toContainText(catalogue[0].name);
    expect(imageRequests).toEqual([]);
  } finally { await call(`/games/${game.game_code}`, undefined, host.token, 'DELETE'); }
});
