import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include:     ['tests/**/*.test.ts'],
    coverage: {
      provider:  'v8',
      reporter:  ['text', 'lcov'],
      include:   ['src/**/*.ts'],
      // v3.0.3 (F1): the card element is tested too (tests/roomba-plus-card.test.ts,
      // happy-dom per file) — no longer excluded.
      // v3.1 (A4): the CI fails below these (a little under the 3.1 state).
      thresholds: { lines: 90, statements: 88, functions: 90, branches: 84 },
    },
  },
  resolve: {
    // allow .js imports to resolve .ts files in TypeScript source
    extensions: ['.ts', '.js'],
  },
});
