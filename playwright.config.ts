import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  globalSetup: './src/clear-evidence.ts',
  fullyParallel: true,
  workers: 3,
  retries: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1000, height: 640 },
    baseURL: 'https://www.saucedemo.com',
    testIdAttribute: 'data-test',
  },
});
