/**
 * Default Vitest config for tools that discover `vitest.config.ts`.
 * Ordinary unit/property/model tests: `pnpm test` → Vitest 3 + `vitest.unit.config.ts`.
 * Oracles: `pnpm test:oracles` → Vitest 4 + `vitest.oracle.config.ts`.
 */
export { default } from './vitest.unit.config.js';
