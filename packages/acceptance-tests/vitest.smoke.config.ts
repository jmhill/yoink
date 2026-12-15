import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import MultiDriverReporter from '@yoink/acceptance-testing/reporter';

/**
 * Small required Playwright journeys for PR CI.
 * Keep this list short: sign-in/session, create an item, invite someone,
 * plus health. Trunk still runs the full suite via vitest.config.ts.
 */
export default defineConfig({
  test: {
    include: [
      'src/use-cases/system-health.test.ts',
      'src/use-cases/managing-sessions.test.ts',
      'src/use-cases/capturing-notes.test.ts',
      'src/use-cases/managing-invitations.test.ts',
    ],
    setupFiles: [
      fileURLToPath(new URL('../../scripts/vitest-failure-diagnostics.ts', import.meta.url)),
    ],
    testTimeout: 30000,
    hookTimeout: 30000,
    reporters: process.env.CI
      ? ['verbose', 'json', 'github-actions', new MultiDriverReporter()]
      : ['default', 'json'],
    outputFile: {
      json: './test-results.smoke.json',
    },
    pool: 'forks',
  },
});
