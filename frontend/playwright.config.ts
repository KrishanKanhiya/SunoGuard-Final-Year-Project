import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const chromeExe = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const edgeExe = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const detectedChannel =
  process.env.PW_CHANNEL ||
  (process.platform === 'win32' && fs.existsSync(chromeExe)
    ? 'chrome'
    : process.platform === 'win32' && fs.existsSync(edgeExe)
      ? 'msedge'
      : undefined);

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173',
    ...(detectedChannel ? { channel: detectedChannel } : {}),
    trace: 'on-first-retry',
  },
  reporter: [['list']],
});
