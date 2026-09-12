import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', workers: 1, timeout: 120000,
  use: { baseURL: 'http://localhost:5174', actionTimeout: 15000, browserName: 'chromium', channel: 'chrome', headless: true, screenshot: 'only-on-failure' },
  reporter: 'list',
  webServer: [
    { command: 'node --import tsx scripts/demo-server.ts', cwd: '../server', url: 'http://127.0.0.1:5001/api/health', reuseExistingServer: false, timeout: 180000 },
    { command: 'npm run dev -- --port 5174', url: 'http://localhost:5174', env: { VITE_API_BASE_URL: 'http://127.0.0.1:5001/api' }, reuseExistingServer: false, timeout: 90000 },
  ],
});
