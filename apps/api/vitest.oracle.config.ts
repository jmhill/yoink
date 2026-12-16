import { defineConfig } from 'vitest/config';

/**
 * Isolated Vitest 4.x config for @tanstack/oracles.
 * Ordinary API tests stay on Vitest 3 via the `vitest3` alias (`pnpm test`).
 */
export default defineConfig({
  test: {
    name: 'api-oracles',
    root: import.meta.dirname,
    include: ['src/**/*.oracle.ts'],
    globals: false,
  },
});
