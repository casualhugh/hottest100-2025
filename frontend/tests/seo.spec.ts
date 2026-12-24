import { test, expect } from '@playwright/test';

const preview = process.env.TEST_APP_BASE_PATH === '/_';
const site = 'https://www.hottest100game.com';

test('public responses contain useful content and unique metadata before JavaScript', async ({ request }) => {
  const pages = [
    ['/', 'Hottest 100 Drinking Game', 'personal challenges'],
    ['/how-to-play', 'How to Play the Hottest 100 Drinking Game', 'Set up your Hottest 100 drinking game'],
    ['/privacy-policy', 'Privacy policy', 'Screenshot imports stay on your device'],
    ['/terms-of-service', 'Terms of service', 'Availability and accuracy'],
  ];
  for (const [path, title, content] of pages) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    expect(html).toContain(`<title>${title}`);
    expect(html).toContain(`<link rel="canonical" href="${site}${path}"`);
    expect(html).toContain('name="description"');
    const body = html.slice(html.indexOf('<body>')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
    expect(body).toContain(content);
    if (path === '/') {
      expect(body).toContain('Hottest 100 drinking game');
      expect(body).toContain('href="/how-to-play"');
    }
    if (path === '/how-to-play') expect(body).toContain('triple j drinking game');
    expect(html).toContain(preview ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
  }
});

test('how-to-play works with JavaScript disabled and without a game server', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${baseURL}/how-to-play`);
  await expect(page.getByRole('heading', { name: 'Set up your Hottest 100 drinking game' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Can I play without hosting a party?' })).toBeVisible();
  await expect(page.getByText('Saturday 23 January 2027 at 11:00 am AEST / 12:00 pm AEDT', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Privacy policy', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Privacy policy', exact: true })).toBeVisible();
  await context.close();
});

test('interactive routes start with noindex and no homepage canonical', async ({ request }) => {
  for (const path of [preview ? '/_/login' : '/login', preview ? '/_/game/winter' : '/game/winter']) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('name="robots" content="noindex, nofollow"');
    expect(html).not.toContain('rel="canonical"');
  }
});

test('published event time stays Australian in an overseas browser', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ timezoneId: 'America/Los_Angeles' });
  const page = await context.newPage();
  const event = { title: 'Hottest 100', year: 2026, enabled: true, phase: 'auto', starts_at: '2027-01-23T01:00:00Z', ends_at: '2027-01-23T10:00:00Z', default_delay: 30 };
  await page.clock.install({ time: new Date('2026-12-24T00:00:00Z') });
  await page.route('**/api/**', route => route.request().url().includes('/config') ? route.fulfill({ json: { event, local: false } }) : route.fulfill({ status: 503, json: {} }));
  await page.route('**/event-config.json', route => route.fulfill({ json: event }));
  await page.goto(`${baseURL}/`);
  await expect(page.locator('time')).toHaveText('Saturday 23 January 2027 at 11:00 am AEST / 12:00 pm AEDT');
  await expect(page.locator('.countdown')).toHaveAttribute('data-nosnippet');
  if (!preview) {
    await page.getByRole('link', { name: 'How to play', exact: true }).click();
    await expect(page).toHaveTitle('How to Play the Hottest 100 Drinking Game | Hottest 100 The Game');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${site}/how-to-play`);
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await expect(page).toHaveTitle('Hottest 100 Drinking Game | Hottest 100 The Game');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${site}/`);
  }
  await context.close();
});
