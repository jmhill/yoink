import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-plan-self-done.mjs', import.meta.url));

const run = (repo, base, env = {}) =>
  spawnSync(process.execPath, [script, '--base', base], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });

const writePlan = (repo, body) => {
  mkdirSync(join(repo, 'docs'), { recursive: true });
  writeFileSync(
    join(repo, 'docs/PLAN.md'),
    `# Plan\n\n## Current Status\n\n${body}\n\n## Later\n\n- note\n`
  );
};

const git = (repo, args) => {
  const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  assert.equal(result.status, 0, `${args.join(' ')}\n${result.stderr || result.stdout}`);
  return result.stdout.trim();
};

const repo = mkdtempSync(join(tmpdir(), 'yoink-plan-check-'));
try {
  git(repo, ['init']);
  git(repo, ['config', 'user.email', 'test@example.com']);
  git(repo, ['config', 'user.name', 'Test']);
  writePlan(
    repo,
    '**Older work** - In review (details)\n**Other shipped** - In review (details)\n'
  );
  git(repo, ['add', 'docs/PLAN.md']);
  git(repo, ['commit', '-m', 'base']);
  git(repo, ['branch', '-M', 'main']);
  const initial = git(repo, ['rev-parse', 'HEAD']);

  // Own work stays In review; mark a different item Done with another PR — ok
  writePlan(
    repo,
    '**New work** - In review (this PR)\n**Other shipped** - Done (#100). details\n**Older work** - In review (details)\n'
  );
  git(repo, ['add', 'docs/PLAN.md']);
  git(repo, ['commit', '-m', 'ok pattern']);
  let result = run(repo, initial, { PLAN_CHECK_PR: '200' });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const afterOk = git(repo, ['rev-parse', 'HEAD']);

  // Self-Done citing this PR — fail (item already existed as In review)
  writePlan(
    repo,
    '**New work** - Done (#200). this PR\n**Other shipped** - Done (#100). details\n**Older work** - In review (details)\n'
  );
  git(repo, ['add', 'docs/PLAN.md']);
  git(repo, ['commit', '-m', 'self done']);
  result = run(repo, afterOk, { PLAN_CHECK_PR: '200' });
  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.match(result.stderr, /this PR #200/);

  // Brand-new Done bullet — fail
  git(repo, ['reset', '--hard', afterOk]);
  writePlan(
    repo,
    '**Brand new** - Done (#999). skip review\n**New work** - In review (this PR)\n**Other shipped** - Done (#100). details\n**Older work** - In review (details)\n'
  );
  git(repo, ['add', 'docs/PLAN.md']);
  git(repo, ['commit', '-m', 'new done']);
  result = run(repo, afterOk, { PLAN_CHECK_PR: '300' });
  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.match(result.stderr, /new Current Status item/);

  console.log('check-plan-self-done.test.mjs: ok');
} finally {
  rmSync(repo, { recursive: true, force: true });
}
