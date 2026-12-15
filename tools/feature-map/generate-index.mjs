#!/usr/bin/env node
/**
 * Generate the verify-yoink feature-map index from the repo (do not hand-write).
 *
 * Sources:
 * - DSL method names on packages/acceptance-testing/src/dsl/actor.ts
 *   (actions vs should- / expect- prefixed checks)
 * - Use-case files under packages/acceptance-tests/src/use-cases/
 *   (file name, describe titles, usingDrivers)
 * - Playwright driver page.request usage (API shortcuts) and
 *   UnsupportedOperationError throws
 * - **Goal**: lines under ## headings in docs/PLAN.md
 * - Story folders under docs/pr-artifacts/
 *
 * Writes:
 * - .cursor/skills/verify-yoink/features/_generated-index.json
 * - regenerates the auto section of features/README.md between markers
 *
 * Usage (from repo root):
 *   node tools/feature-map/generate-index.mjs
 */
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const featuresDir = join(root, '.cursor/skills/verify-yoink/features');
const BEGIN = '<!-- BEGIN GENERATED FEATURE INDEX -->';
const END = '<!-- END GENERATED FEATURE INDEX -->';

const FEATURE_ORDER = ['capture', 'process', 'lists-and-tasks', 'projects', 'review'];

const FEATURE_META = {
  capture: {
    file: 'capture.md',
    title: 'Capture',
    blurb: 'Inbox capture: create, list, snooze, trash, share, quick-add.',
  },
  process: {
    file: 'process.md',
    title: 'Process',
    blurb: 'Turn inbox captures into tasks or projects (Promote / Process).',
  },
  'lists-and-tasks': {
    file: 'lists-and-tasks.md',
    title: 'Lists and tasks',
    blurb: 'Named lists, smart views, Work, reorder, complete.',
  },
  projects: {
    file: 'projects.md',
    title: 'Projects',
    blurb: 'Projects, proposals, next actions, notes, import.',
  },
  review: {
    file: 'review.md',
    title: 'Review',
    blurb: 'Review attention groups and the Done week list.',
  },
};

const KEYWORDS = {
  capture: [
    'captur',
    'inbox',
    'snooz',
    'trash',
    'deleting-captures',
    'sharing',
    'desktop-quick-capture',
    'offline',
    'web-inbox',
    'linkify',
    'snippet',
  ],
  process: ['process', 'promote', 'process-one'],
  'lists-and-tasks': [
    'list',
    'task',
    'named-list',
    'reorder',
    'mine',
    'all-has',
    'today',
    'work-screen',
    'work-due',
    'swipe',
    'drag',
    'rail',
    'sidebar',
    'pile',
    'complete',
    'ordering',
    'adding-task',
    'adding-new-task',
    'taking-task',
    'retire-all',
    'four-tabs',
    'desktop-sidebar',
    'mobile-rail',
    'web-tasks',
    'web-work',
    'live-out',
    'inbox-mode-rail',
    'single-rail',
  ],
  projects: [
    'project',
    'proposal',
    'obsidian',
    'putting-tasks-in-projects',
    'organizing-work',
    'web-project',
  ],
  review: ['review', 'done-list', 'proposed-projects-on-review'],
};

function extractDslMethods(actorPath) {
  const src = readFileSync(actorPath, 'utf8');
  const methods = new Set();
  const re = /^\s{2}(?:readonly\s+)?([a-zA-Z][a-zA-Z0-9]*)\s*(?:\(|:)/gm;
  let m;
  while ((m = re.exec(src))) {
    const name = m[1];
    if (['email', 'userId', 'organizationId'].includes(name)) continue;
    methods.add(name);
  }
  const actions = [];
  const checks = [];
  for (const name of [...methods].sort()) {
    if (name.startsWith('should') || name.startsWith('expect')) checks.push(name);
    else actions.push(name);
  }
  return { actions, checks };
}

function featureForMethod(name) {
  const n = name.toLowerCase();
  if (/processcapture|promote|openpromote|confirmpromote|cancelpromote/.test(n)) {
    return 'process';
  }
  if (
    /capture|inbox|snooze|trash|emptytrash|share|quickcapture|railcapture/.test(n) &&
    !/process/.test(n)
  ) {
    return 'capture';
  }
  if (/review|listdone|backdatereview|openreview|donelist/.test(n)) return 'review';
  if (
    /project|proposal|note|nextaction|importproject|openproject|stageproject|applyproject|discardproject/.test(
      n
    )
  ) {
    return 'projects';
  }
  if (
    /task|namedlist|listnow|listwork|reorder|unlisted|finish|complete|work|opentoday|openupcoming|openmine|openrail|createnamed|renamenamed|deletenamed/.test(
      n
    )
  ) {
    return 'lists-and-tasks';
  }
  return 'other';
}

function extractUseCases(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.test.ts'))
    .sort()
    .map((file) => {
      const src = readFileSync(join(dir, file), 'utf8');
      const drivers = [
        ...src.matchAll(/usingDrivers\(\[([^\]]+)\]/g),
      ].map((m) =>
        m[1]
          .split(',')
          .map((s) => s.replace(/['"`\s]/g, ''))
          .filter(Boolean)
      );
      const flatDrivers = [...new Set(drivers.flat())];
      const describes = [...src.matchAll(/\bdescribe\(\s*['"`]([^'"`]+)['"`]/g)].map(
        (m) => m[1]
      );
      return {
        file,
        slug: file.replace(/\.test\.ts$/, ''),
        drivers: flatDrivers,
        describes,
      };
    });
}

function assignFeature(uc) {
  const hay = `${uc.slug} ${uc.describes.join(' ')}`.toLowerCase();
  // Starter map excludes auth/admin/tokens/passkeys from the five features.
  if (
    /passkey|authenticat|token|tenant|owner|invite|member|session|org-switch|switching-org|leaving-org|workspace-owner|agent-identity|reissue-agent|web-auth|web-settings|system-health|pwa-update|changing-roles|no-owner|managing-tenants/.test(
      hay
    )
  ) {
    return 'out-of-scope';
  }
  const scores = {};
  for (const [feature, kws] of Object.entries(KEYWORDS)) {
    scores[feature] = 0;
    for (const kw of kws) {
      if (hay.includes(kw)) scores[feature] += kw.length > 6 ? 2 : 1;
    }
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] === 0) return 'out-of-scope';
  return ranked[0][0];
}

function extractPlaywrightFlags(playwrightActorPath) {
  const src = readFileSync(playwrightActorPath, 'utf8');
  const methodRe = /(?:async\s+)?([a-zA-Z][a-zA-Z0-9]*)\s*\([^)]*\)\s*(?::\s*[^{]+)?\{/g;
  const indices = [];
  let match;
  while ((match = methodRe.exec(src))) {
    indices.push({ name: match[1], start: match.index });
  }
  const apiShortcuts = [];
  const mixed = [];
  for (let i = 0; i < indices.length; i++) {
    const name = indices[i].name;
    if (['async', 'if', 'for', 'while', 'switch'].includes(name)) continue;
    const body = src.slice(indices[i].start, i + 1 < indices.length ? indices[i + 1].start : src.length);
    const hasReq = /page\.request\.(get|post|put|patch|fetch|delete)/.test(body);
    const hasUi =
      /page\.(getByRole|locator|keyboard)|quickAdd|\.click\(|inboxPage\.|tasksPage\.|goto\(/.test(
        body
      );
    if (hasReq && hasUi) mixed.push(name);
    else if (hasReq) apiShortcuts.push(name);
  }
  const unsupported = [
    ...src.matchAll(/throw new UnsupportedOperationError\(\s*['"`]([^'"`]+)['"`]/g),
  ].map((m) => m[1]);
  return {
    apiShortcuts: [...new Set(apiShortcuts)].sort(),
    mixedUiAndApi: [...new Set(mixed)].sort(),
    unsupported: [...new Set(unsupported)].sort(),
  };
}

function extractPlanGoals(planPath) {
  const src = readFileSync(planPath, 'utf8');
  const goals = [];
  const sections = src.split(/\n(?=## )/);
  for (const section of sections) {
    const titleMatch = section.match(/^## (.+)/);
    if (!titleMatch) continue;
    const goalMatch = section.match(/\*\*Goal\*\*:\s*(.+)/);
    if (goalMatch) {
      goals.push({ title: titleMatch[1].trim(), goal: goalMatch[1].trim() });
    }
  }
  return goals;
}

function listPrArtifacts(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

function goalFeature(goal) {
  const hay = `${goal.title} ${goal.goal}`.toLowerCase();
  if (/passkey|auth|token|invite|owner|admin|session/.test(hay)) return 'out-of-scope';
  if (/capture|inbox|snooze|trash|share|quick.?capture|linkify/.test(hay)) return 'capture';
  if (/promote|process capture|one at a time/.test(hay)) return 'process';
  if (/review|done list|attention/.test(hay)) return 'review';
  if (/project|proposal|obsidian|next action|note/.test(hay)) return 'projects';
  if (/list|task|rail|work|mine|reorder|swipe|complete|today|upcoming|unlisted/.test(hay)) {
    return 'lists-and-tasks';
  }
  return 'other';
}

function artifactFeature(name) {
  const n = name.toLowerCase();
  if (n.includes('verify-capture') || n.includes('inbox')) return 'capture';
  if (n.includes('process') || n.includes('promote')) return 'process';
  if (n.includes('review') || n.includes('done')) return 'review';
  if (n.includes('project') || n.includes('proposal') || n.includes('obsidian') || n.includes('notes')) {
    return 'projects';
  }
  if (
    n.includes('list') ||
    n.includes('task') ||
    n.includes('work') ||
    n.includes('sidebar') ||
    n.includes('rail') ||
    n.includes('four-tabs')
  ) {
    return 'lists-and-tasks';
  }
  return 'other';
}

function build() {
  const dsl = extractDslMethods(join(root, 'packages/acceptance-testing/src/dsl/actor.ts'));
  const useCases = extractUseCases(join(root, 'packages/acceptance-tests/src/use-cases'));
  const flags = extractPlaywrightFlags(
    join(root, 'packages/acceptance-testing/src/drivers/playwright/actor.ts')
  );
  const goals = extractPlanGoals(join(root, 'docs/PLAN.md'));
  const artifacts = listPrArtifacts(join(root, 'docs/pr-artifacts'));

  const apiSet = new Set(flags.apiShortcuts);
  const mixedSet = new Set(flags.mixedUiAndApi);
  const unsupportedSet = new Set(flags.unsupported);

  const actionFlags = {};
  for (const name of dsl.actions) {
    if (unsupportedSet.has(name)) actionFlags[name] = 'unsupported-in-playwright';
    else if (mixedSet.has(name)) actionFlags[name] = 'mixed-ui-and-api-shortcut';
    else if (apiSet.has(name)) actionFlags[name] = 'api-shortcut-in-playwright';
    else actionFlags[name] = 'ui-or-shared';
  }

  const useCasesByFeature = {};
  for (const uc of useCases) {
    const feature = assignFeature(uc);
    (useCasesByFeature[feature] ??= []).push(uc);
  }

  const dslByFeature = {};
  for (const name of dsl.actions) {
    const f = featureForMethod(name);
    (dslByFeature[f] ??= { actions: [], checks: [] }).actions.push(name);
  }
  for (const name of dsl.checks) {
    const f = featureForMethod(name);
    (dslByFeature[f] ??= { actions: [], checks: [] }).checks.push(name);
  }

  const goalsByFeature = {};
  for (const g of goals) {
    const f = goalFeature(g);
    (goalsByFeature[f] ??= []).push(g);
  }

  const artifactsByFeature = {};
  for (const a of artifacts) {
    const f = artifactFeature(a);
    (artifactsByFeature[f] ??= []).push(a);
  }

  const gaps = {
    starterOutOfScope: [
      'Browser extension capture (extension edge / sourceApp metadata) — not driven as a verified UI entry point in the starter map.',
      'Passkey management and passkey login — Playwright throws UnsupportedOperationError for listPasskeys / registerPasskey / deletePasskey.',
      'Most admin surfaces (owner invites, handover, member roles) — listed under out-of-scope use-cases; not in the five starter features.',
    ],
    playwrightUnsupported: flags.unsupported,
    apiShortcutsPreferUiRecipe: flags.apiShortcuts.filter((n) =>
      ['createProject', 'changeProjectStatus', 'listReview', 'listDone', 'completeTask'].includes(n)
    ),
    processCaptureDsl: [
      'processCaptureToTask / processCaptureToProject are UnsupportedOperationError on Playwright — use Promote sheet / Process screen UI DSL instead.',
    ],
    createCaptureMixed: [
      'createCapture uses UI quick-add for plain content; page.request POST when sourceUrl, sourceApp, or multiline content is set. Recipes that need the real web path must use pressQuickCaptureShortcut + submitFocusedQuickCapture (or pane quick-add), not the metadata API branch.',
    ],
    entryPointsUnverified: [
      'Phone share target (shareContent) — covered by sharing.test.ts but not by the starter capture proof.',
      'Android / iOS share sheet and Chrome extension — no Playwright driver; report as unverified.',
      'API / bot createCapture — HTTP driver only; do not claim UI verification from HTTP.',
    ],
  };

  return {
    generatedAt: new Date().toISOString(),
    counts: {
      dslActions: dsl.actions.length,
      dslChecks: dsl.checks.length,
      useCases: useCases.length,
      apiShortcuts: flags.apiShortcuts.length,
      mixedUiAndApi: flags.mixedUiAndApi.length,
      planGoals: goals.length,
      prArtifactDirs: artifacts.length,
    },
    actionFlags,
    apiShortcuts: flags.apiShortcuts,
    mixedUiAndApi: flags.mixedUiAndApi,
    unsupportedInPlaywright: flags.unsupported,
    useCasesByFeature,
    dslByFeature,
    goalsByFeature,
    artifactsByFeature,
    gaps,
  };
}

function renderGeneratedMarkdown(data) {
  const lines = [];
  lines.push('');
  lines.push(
    `_Generated ${data.generatedAt} by \`node tools/feature-map/generate-index.mjs\`. Do not edit between markers — regenerate._`
  );
  lines.push('');
  lines.push(
    `Counts: ${data.counts.dslActions} DSL actions, ${data.counts.dslChecks} checks, ${data.counts.useCases} use-case files, ${data.counts.apiShortcuts} Playwright \`page.request\` shortcuts, ${data.counts.mixedUiAndApi} mixed UI+API methods, ${data.counts.planGoals} PLAN Goal lines, ${data.counts.prArtifactDirs} pr-artifact folders.`
  );
  lines.push('');

  for (const key of FEATURE_ORDER) {
    const meta = FEATURE_META[key];
    const ucs = data.useCasesByFeature[key] ?? [];
    const dsl = data.dslByFeature[key] ?? { actions: [], checks: [] };
    const goals = data.goalsByFeature[key] ?? [];
    const arts = data.artifactsByFeature[key] ?? [];
    lines.push(`### ${meta.title}`);
    lines.push('');
    lines.push(`- Map file: [${meta.file}](${meta.file}) — ${meta.blurb}`);
    lines.push(`- Use-cases (${ucs.length}):`);
    for (const uc of ucs) {
      const drivers = uc.drivers.length ? uc.drivers.join('+') : '?';
      const title = (uc.describes[0] ?? uc.slug).replace(/\$\{[^}]+\}/g, '').trim();
      lines.push(`  - \`${uc.slug}\` [${drivers}] — ${title}`);
    }
    lines.push(`- DSL actions (flagged):`);
    for (const name of dsl.actions.slice(0, 40)) {
      const flag = data.actionFlags[name] ?? 'ui-or-shared';
      lines.push(`  - \`${name}\` — **${flag}**`);
    }
    if (dsl.actions.length > 40) {
      lines.push(`  - … +${dsl.actions.length - 40} more (see JSON)`);
    }
    if (goals.length) {
      lines.push(`- PLAN Goal lines (${goals.length}):`);
      for (const g of goals.slice(0, 12)) {
        lines.push(`  - ${g.title}: ${g.goal}`);
      }
      if (goals.length > 12) lines.push(`  - … +${goals.length - 12} more`);
    }
    if (arts.length) {
      lines.push(
        `- pr-artifacts: ${arts.map((a) => `[${a}](../../../../docs/pr-artifacts/${a}/)`).join(', ')}`
      );
    }
    lines.push('');
  }

  const oos = data.useCasesByFeature['out-of-scope'] ?? [];
  lines.push('### Out of scope for the starter map');
  lines.push('');
  lines.push(
    `Grouped here from use-case file names / describe titles (${oos.length} files). Extension and passkey management stay Gotchas on each feature file.`
  );
  lines.push('');
  for (const uc of oos) {
    lines.push(`- \`${uc.slug}\` [${uc.drivers.join('+') || '?'}]`);
  }
  lines.push('');
  lines.push('### Known gaps (generated)');
  lines.push('');
  for (const [k, items] of Object.entries(data.gaps)) {
    lines.push(`- **${k}**`);
    for (const item of items) lines.push(`  - ${item}`);
  }
  lines.push('');
  return lines.join('\n');
}

function patchReadme(generatedBody) {
  const readmePath = join(featuresDir, 'README.md');
  if (!existsSync(readmePath)) {
    throw new Error(`Missing ${readmePath}; create the hand-written preamble first`);
  }
  const readme = readFileSync(readmePath, 'utf8');
  const begin = readme.indexOf(BEGIN);
  const end = readme.indexOf(END);
  if (begin === -1 || end === -1 || end < begin) {
    throw new Error(`README.md must contain ${BEGIN} … ${END} markers`);
  }
  const next =
    readme.slice(0, begin + BEGIN.length) + '\n' + generatedBody + readme.slice(end);
  writeFileSync(readmePath, next);
}

const data = build();
mkdirSync(featuresDir, { recursive: true });
writeFileSync(join(featuresDir, '_generated-index.json'), `${JSON.stringify(data, null, 2)}\n`);
patchReadme(renderGeneratedMarkdown(data));
console.log(
  `Wrote features/_generated-index.json and patched features/README.md (${data.counts.useCases} use-cases).`
);
