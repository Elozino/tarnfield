import { defineConfig, devices } from '@playwright/test';

const PORT = '3210';
/** Only ever used on the test database, which is made afresh for each run. */
export const PASSWORD = 'test-password-1';

export default defineConfig({
  testDir: './e2e',
  outputDir: './node_modules/.playwright',
  // One database for all of them, so one at a time.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/server.mjs',
    url: `http://localhost:${PORT}/api/health`,
    env: { PORT, DEMO_PASSWORD: PASSWORD },
  },
});
