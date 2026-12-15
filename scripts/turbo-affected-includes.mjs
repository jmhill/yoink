#!/usr/bin/env node
/**
 * Exit 0 if any of the given package names are in a Turbo --affected dry-run
 * for `test`; exit 1 otherwise. Used by PR CI to decide whether Docker E2E
 * (HTTP acceptance + Playwright smoke) should run.
 *
 * Usage:
 *   TURBO_SCM_BASE=<pr-base-sha> node scripts/turbo-affected-includes.mjs \
 *     @yoink/api @yoink/web @yoink/admin ...
 *
 * Prints the matched package names (or "none") for the job log.
 */
import { spawnSync } from 'node:child_process';

const wanted = new Set(process.argv.slice(2));
if (wanted.size === 0) {
  console.error('usage: turbo-affected-includes.mjs <package>...');
  process.exit(2);
}

if (!process.env.TURBO_SCM_BASE) {
  console.error('TURBO_SCM_BASE must be set to the PR base SHA (not HEAD^1).');
  process.exit(2);
}

const result = spawnSync(
  'pnpm',
  ['exec', 'turbo', 'run', 'test', '--affected', '--dry-run=json'],
  {
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 32 * 1024 * 1024,
  }
);

if (result.status !== 0) {
  console.error(result.stderr || result.stdout);
  process.exit(result.status ?? 1);
}

/** @type {{ packages?: string[], tasks?: { package?: string }[] }} */
let dry;
try {
  dry = JSON.parse(result.stdout);
} catch (error) {
  console.error('Failed to parse turbo --dry-run=json output');
  console.error(error);
  console.error(result.stdout.slice(0, 2000));
  process.exit(1);
}

const present = new Set([
  ...(dry.packages ?? []),
  ...(dry.tasks ?? []).map((task) => task.package).filter(Boolean),
]);

const matched = [...wanted].filter((name) => present.has(name)).sort();

if (matched.length === 0) {
  console.log('none');
  process.exit(1);
}

console.log(matched.join('\n'));
process.exit(0);
