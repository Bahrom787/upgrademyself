import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against the production build (`vite preview`).
 * Set PW_CHROME_PATH to use an already-installed Chrome instead of Playwright's Chromium.
 */
const executablePath = process.env.PW_CHROME_PATH;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    // The app takes its time zone from the device on first run. Pin it, so that tests
    // which check local times behave the same on every machine and in CI.
    timezoneId: 'Asia/Tashkent',
    // The service worker is exercised by its own spec; everywhere else it would only add
    // a cache between the test and the build under test.
    serviceWorkers: 'block',
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
