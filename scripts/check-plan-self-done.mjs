#!/usr/bin/env node
/**
 * Prose→check: a PR may not mark its own docs/PLAN.md Current Status item Done.
 *
 * Allowed:
 * - Add or update an item as "In review" / "In Progress" / "Not started"
 * - Mark a *different* already-shipped item Done (#N) where N is not this PR
 *
 * Forbidden:
 * - Introduce a new Current Status bullet already marked Done/Complete
 * - Flip a bullet to Done/Complete without a (#digits) citation
 * - Flip a bullet to Done/Complete citing this PR's number
 *
 * Usage:
 *   node scripts/check-plan-self-done.mjs [--base <sha-or-ref>]
 *
 * Env:
 *   PLAN_CHECK_BASE / TURBO_SCM_BASE / GITHUB_BASE_SHA — diff base (default: origin/main)
 *   PLAN_CHECK_HEAD — when set, compare that git ref instead of the working tree
 *   PLAN_CHECK_PR / GITHUB_PR_NUMBER / pull request number from GITHUB_REF
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const planPath = 'docs/PLAN.md';

const args = process.argv.slice(2);
const baseIdx = args.indexOf('--base');
const baseFromArgs = baseIdx >= 0 ? args[baseIdx + 1] : undefined;

const base =
  baseFromArgs ||
  process.env.PLAN_CHECK_BASE ||
  process.env.TURBO_SCM_BASE ||
  process.env.GITHUB_BASE_SHA ||
  'origin/main';
const headRef = process.env.PLAN_CHECK_HEAD;

const currentPr = resolveCurrentPrNumber();

const oldText = git(['show', `${base}:${planPath}`]);
if (oldText === null) {
  console.error(`check-plan-self-done: could not read ${planPath} at ${base}`);
  process.exit(2);
}

const newText = headRef
  ? git(['show', `${headRef}:${planPath}`])
  : existsSync(join(root, planPath))
    ? readFileSync(join(root, planPath), 'utf8')
    : null;
if (newText === null) {
  console.error(`check-plan-self-done: could not read ${planPath} at head`);
  process.exit(2);
}

if (oldText === newText) {
  console.log('check-plan-self-done: docs/PLAN.md unchanged');
  process.exit(0);
}

const oldStatus = parseCurrentStatus(oldText);
const newStatus = parseCurrentStatus(newText);
const oldByTitle = new Map(oldStatus.map((item) => [item.title, item]));
const violations = [];

for (const item of newStatus) {
  const prev = oldByTitle.get(item.title);
  const becameDone = isDoneStatus(item.status) && (!prev || !isDoneStatus(prev.status));
  if (!becameDone) {
    continue;
  }

  const cited = citedPrNumbers(item.line);
  if (prev === undefined) {
    violations.push(
      `new Current Status item marked Done/Complete (start it as "In review"):\n  ${item.line}`
    );
    continue;
  }
  if (cited.length === 0) {
    violations.push(
      `marked Done/Complete without a (#PR) citation to a different PR:\n  ${item.line}`
    );
    continue;
  }
  if (currentPr !== undefined && cited.includes(currentPr)) {
    violations.push(
      `marked Done/Complete citing this PR #${currentPr} (use "In review" here; mark Done in a later PR):\n  ${item.line}`
    );
  }
}

if (violations.length > 0) {
  console.error('check-plan-self-done: PRs must not mark their own PLAN.md work Done.\n');
  for (const violation of violations) {
    console.error(`- ${violation}`);
  }
  console.error(
    '\nPattern: own work stays "In review"; previously merged work may become Done (#other-pr).'
  );
  process.exit(1);
}

console.log('check-plan-self-done: ok');
process.exit(0);

function resolveCurrentPrNumber() {
  const fromEnv =
    process.env.PLAN_CHECK_PR ||
    process.env.GITHUB_PR_NUMBER ||
    process.env.PULL_REQUEST_NUMBER;
  if (fromEnv && /^\d+$/.test(fromEnv)) {
    return Number(fromEnv);
  }
  const ref = process.env.GITHUB_REF || '';
  const match = /^refs\/pull\/(\d+)\//.exec(ref);
  if (match?.[1]) {
    return Number(match[1]);
  }
  return undefined;
}

function git(commandArgs) {
  const result = spawnSync('git', commandArgs, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.status !== 0) {
    return null;
  }
  return result.stdout;
}

function parseCurrentStatus(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^## Current Status\s*$/.test(line));
  if (start < 0) {
    return [];
  }
  const items = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (/^##\s+/.test(line)) {
      break;
    }
    const match = /^\*\*(.+?)\*\*\s*-\s*(\S.*?)\s*(\(|$)/.exec(line);
    if (!match) {
      continue;
    }
    const title = match[1].trim();
    const statusToken = match[2].trim();
    items.push({ title, status: statusToken, line });
  }
  return items;
}

function isDoneStatus(status) {
  const normalized = status.replace(/✓/g, '').trim().toLowerCase();
  return normalized === 'done' || normalized.startsWith('complete');
}

function citedPrNumbers(line) {
  const found = [];
  for (const match of line.matchAll(/\(#(\d+)\)/g)) {
    found.push(Number(match[1]));
  }
  return found;
}
