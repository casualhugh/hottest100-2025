import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './tests', timeout: 120000,
  use: {
    baseURL: process.env.TEST_APP_URL || 'http://127.0.0.1:5173',
    headless: true,
    launchOptions: { channel: 'msedge', args: ['--host-resolver-rules=MAP mediaserviceslive.akamaized.net ~NOTFOUND'] },
  }, reporter: 'list' });
