import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  use: {
    baseURL: 'http://localhost:5173',
    channel: 'chrome',
    headless: true
  },
  webServer: [
    {
      command: 'npm run dev:backend',
      port: 4000,
      reuseExistingServer: true,
      timeout: 30000
    },
    {
      command: 'npm run dev:frontend',
      port: 5173,
      reuseExistingServer: true,
      timeout: 30000
    }
  ]
});
