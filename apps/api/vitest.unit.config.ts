import { defineConfig, mergeConfig } from 'vitest3/config';
import { sharedConfig } from '../../vitest.shared.js';

/**
 * Vitest 3.x config for ordinary API unit/property/model tests.
 * Oracles use `vitest.oracle.config.ts` (Vitest 4.x) instead.
 */
export default mergeConfig(
  sharedConfig,
  defineConfig({
    test: {
      name: 'api',
      root: import.meta.dirname,
      exclude: ['**/node_modules/**', '**/dist/**', '**/*.oracle.ts'],
    },
  })
);
