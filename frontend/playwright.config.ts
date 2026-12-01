import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5178';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: { baseURL, isMobile: true, hasTouch: true, locale: 'ru-RU' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5178 --strictPort',
    url: baseURL,
    env: { VITE_API_ORIGIN: baseURL },
    reuseExistingServer: false,
  },
});
