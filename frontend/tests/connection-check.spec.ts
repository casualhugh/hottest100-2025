import { test, expect } from '@playwright/test';

test('connection checks work without the app and do not send account credentials', async ({ page }) => {
  const requests: string[] = [];
  await page.route('https://api.example.test/**', route => {
    expect(route.request().headers().authorization).toBeUndefined();
    requests.push(route.request().url());
    return route.fulfill({ json: { status: 'ok' } });
  });
  await page.goto('/connection-check.html?api=https%3A%2F%2Fapi.example.test');
  await expect(page.getByRole('button')).toBeEnabled();
  await expect(page.getByRole('status')).toContainText('Basic HTTPS request: HTTP 200');
  await expect(page.getByRole('status')).toContainText('App-style fetch: HTTP 200, JSON readable');
  expect(requests).toHaveLength(3);
  await expect(page.getByRole('link', { name: 'Open the API directly' })).toHaveAttribute('href', 'https://api.example.test/api/health');
});

test('connection checks report missing browser features without needing those features', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'AbortController', { value: undefined }); });
  await page.route('https://api.example.test/**', route => route.fulfill({ json: {} }));
  await page.goto('/connection-check.html?api=https%3A%2F%2Fapi.example.test');
  await expect(page.getByRole('status')).toContainText('required browser feature is missing');
  await expect(page.getByRole('button')).toBeEnabled();
});

test('connection checks display network failures on screen', async ({ page }) => {
  await page.route('https://api.example.test/**', route => route.abort());
  await page.goto('/connection-check.html?api=https%3A%2F%2Fapi.example.test');
  await expect(page.getByRole('button')).toBeEnabled();
  await expect(page.getByRole('status')).toContainText('Basic HTTPS request: Network failure');
  await expect(page.getByRole('status')).toContainText('App-style fetch: TypeError');
});
