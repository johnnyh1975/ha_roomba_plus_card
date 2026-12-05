/**
 * The documentation's screenshots (scripts/docs/screenshots.spec.ts), kept
 * apart from the browser tests: `npm run docs:screenshots`.
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'scripts/docs',
  reporter: 'list',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], locale: 'en-US', timezoneId: 'Europe/Berlin' } }],
});
