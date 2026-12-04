/**
 * v3.1 (B6): browser tests of the built card (dist/roomba-plus-card.js) in
 * Chromium and WebKit (Safari, the HA iOS app). They check what jsdom-like
 * tests cannot: real layout — labels, polygons and the robot marker on a
 * turned or mirrored map — and real keyboard focus.
 *
 *   npm run build && npx playwright test
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: { viewport: { width: 432, height: 900 } },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 432, height: 900 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 432, height: 900 } } },
  ],
});
