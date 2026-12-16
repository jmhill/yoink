# Testing Strategy

This document describes the testing architecture for Yoink, covering acceptance tests, API tests, and unit tests.

## Testing Philosophy

- **Test-Driven Development**: All code is written in response to failing tests
- **Test Behavior, Not Implementation**: Tests verify what the system does, not how it does it
- **Black-Box Testing**: Acceptance tests treat the system as a black box
- **Test What You Ship**: Acceptance tests run against the production Docker container

## Test Pyramid

```
                    ┌─────────────────────┐
                    │  Acceptance Tests   │  199 tests
                    │  (packages/         │  Full system behavior
                    │   acceptance-tests) │  against Docker container
                    └──────────┬──────────┘
                               │
              ┌────────────────┴────────────────┐
              │       Functional API Tests      │  ~100 tests
              │       (apps/api/**/*.test.ts)   │  Route handlers via
              │                                 │  Fastify inject
              └────────────────┬────────────────┘
                               │
       ┌───────────────────────┴───────────────────────┐
       │           Domain & Store Unit Tests           │  400+ tests
       │    (apps/api/**/domain/*.test.ts)             │  Services, stores,
       │    (packages/**/src/*.test.ts)                │  infrastructure
       └───────────────────────────────────────────────┘
```

## Running Tests

```bash
# Unit tests + type checking + builds
pnpm quality

# Run all tests across packages
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:coverage

# Acceptance tests against Docker container (full HTTP + Playwright)
pnpm e2e:test

# PR-shaped acceptance (HTTP all + Playwright smoke)
pnpm e2e:test:pr

# Affected unit quality gate (set TURBO_SCM_BASE to a git SHA, e.g. merge-base with main)
pnpm quality:affected

# Run specific unit test file
pnpm --filter @yoink/api test src/modules/captures/domain/decisions/decide-create.test.ts

# Run tests matching a name pattern (the -- is required so the flag
# reaches vitest instead of being consumed by pnpm; note that
# `pnpm test -t "pattern"` at the root silently runs ALL tests because
# turbo drops the flag)
pnpm --filter @yoink/api test -- -t "pattern"

# Property-based decide tests (fast-check via vitest)
pnpm --filter @yoink/api exec vitest run \
  src/modules/task-management/domain/decisions/decide-reorder.property.test.ts \
  src/access/domain/decide-passkey.property.test.ts \
  src/access/domain/membership-roles.property.test.ts \
  src/modules/task-management/domain/decisions/decide-change-status.property.test.ts \
  src/modules/captures/domain/decisions/decide-snooze.property.test.ts

# Model-based project proposal lifecycle (pure level 1; no Docker)
pnpm --filter @yoink/api exec vitest run \
  src/modules/task-management/domain/decisions/project-proposal-lifecycle.model.test.ts

# Run acceptance tests with verbose output
pnpm --filter @yoink/acceptance-tests test
```

---

## Property-based tests on pure decide functions

`apps/api` pins `fast-check` as a dev dependency. Colocated `*.property.test.ts` files check invariants on pure decide helpers (no I/O, no Docker). They run with the normal vitest unit suite.

**What they check**

| File | Properties |
| --- | --- |
| `decide-reorder.property.test.ts` | `decideReorderOpenTasks` succeeds only for a permutation of open task ids; success orders are `0..n-1`; dropped, duplicated, or unknown ids are rejected |
| `decide-passkey.property.test.ts` | `decideDeletePasskeyLast` refuses when there are 0 or 1 credentials; delete sequences never take a user who had passkeys down to zero |
| `membership-roles.property.test.ts` | `roleAtLeast` is a total order; removing or demoting an unblocked non-owner admin leaves ≥1 admin |
| `decide-change-status.property.test.ts` | `proposed` / `declined` always reject status changes; a bot never moves a project to `done` or reopens one |
| `decide-snooze.property.test.ts` | `decideSnoozeCapture` succeeds exactly when the capture is not trashed and `until` is after `now` |

**Checked, not written:** `projectNameIsTaken` compares names with `normalizeEntityName` (`trim().toLowerCase()` via `apps/api/src/kernel/name.ts`). A name-uniqueness property should generate collisions under that normalization (e.g. `" Garden "` vs `"garden"`), not raw string equality. No name property in this slice.

**Show a failure (throwaway only — do not merge)**

On a branch you will discard, remove the duplicate-id check in `decide-reorder.ts` (the `new Set(requested).size !== requested.length` clause). Then run:

```bash
pnpm --filter @yoink/api exec vitest run \
  src/modules/task-management/domain/decisions/decide-reorder.property.test.ts
```

The “rejects a dropped, duplicated, or unknown id” property fails. fast-check shrinks to a tiny counterexample such as open ids `["a","aa"]` with requested `["aa","aa"]` (same length, one open id dropped and another duplicated). Length alone cannot catch that case — only the set-size check does. Restore the check before opening a PR; product behavior must not change.

---

## Model-based test: project proposal lifecycle

Level 1 uses fast-check `fc.commands` + `modelRun` against a plain TypeScript table model (no XState, no Docker). Commands drive `decideCreateProject`, `decideConfirmProposal`, `decideDeclineProposal`, `decideRestoreProposal`, and `decideChangeProjectStatus`. The model tracks statuses `proposed | active | waiting | someday | done | declined` and actors person / bot. Assertions compare accepted vs rejected plus error `type`, not messages.

**What it checks:** bot creates only `proposed`; person creates `active` / `someday` (never `proposed`); confirm / decline / restore are person-only with the status gates in the factory brief; restore fails when the name is held; change-status among working statuses enforces person for done/reopen and `openTasks` when open tasks remain; everything else is rejected.

**Run**

```bash
pnpm --filter @yoink/api exec vitest run \
  src/modules/task-management/domain/decisions/project-proposal-lifecycle.model.test.ts
```

**Show a failure (throwaway only — do not merge)**

On a branch you will discard, let a bot confirm a proposal in `decide-confirm-proposal.ts` by skipping the person check when `project.status === 'proposed'`:

```ts
const person = requirePerson(command.actor);
if (person.isErr()) {
  // DELIBERATE BUG — do not merge
  if (project.status !== 'proposed') {
    return err(projectConfirmRequiresPersonError());
  }
}
```

Then run the model test above. It fails and shrinks to a short history such as:

`[Create(bot,Harbor,proposed,open=0),Confirm(bot,#0,active,-)]`

The model rejects the confirm (`PROJECT_CONFIRM_REQUIRES_PERSON`); the buggy decide accepts it. Restore the person check before opening a PR; product behavior must not change. Level 2 (`asyncModelRun` through `usingDrivers(['http'])`) is a stretch and is not in this slice.

---

## Feature map / verify-yoink

Project-local verification skill for agents: `.cursor/skills/verify-yoink/SKILL.md` (Launch, Doctor, Drive, Evidence, Cleanup, Helpers). Behavior map: `.cursor/skills/verify-yoink/features/` (capture, process, lists-and-tasks, projects, review).

**What it checks:** agents can launch the Docker SUT, drive real UI recipes through the Playwright acceptance driver, and record accessibility snapshot + screenshot evidence. The generated index groups DSL methods, use-case files/drivers, PLAN Goal lines, and `docs/pr-artifacts/` folders; it flags Playwright `page.request` shortcuts vs UI paths and lists known gaps.

**Commands**

```bash
./.cursor/skills/verify-yoink/helpers/launch.sh
./.cursor/skills/verify-yoink/helpers/doctor.sh
./.cursor/skills/verify-yoink/helpers/prove-capture.sh   # capture UI proof
./.cursor/skills/verify-yoink/helpers/cleanup.sh         # evidence under docs/pr-artifacts/ survives
node tools/feature-map/generate-index.mjs               # regenerate features/_generated-index.json + README index
```

**Show a failure:** skip the UI path and call only an API shortcut (for example `createCapture` with `sourceUrl` set) while claiming web UI proof — the feature map marks that path unverified; the prove-capture helper requires `pressQuickCaptureShortcut` + `submitFocusedQuickCapture` and both `desktop_inbox_with_note.png` and `desktop_inbox_with_note.aria.yml`.

---

## Acceptance test email uniqueness (feedback-loop lever 5)

Emails are globally unique in the database. Prefer a per-run stamp (`Date.now()` or the HTTP driver's `local+suffix@domain` pattern) whenever a test creates users or owner invites by email. Fixed addresses such as `justin@example.com` make the second run fail on a reused database even when product behavior is fine.

**What `owner-invites.test.ts` checks:** owner assign vs invite, replace/expire/wrong-email/already-used refusals, and matching-email accept — with stamped emails so the suite can rerun without wiping the DB.

**Run (Docker SUT up):**

```bash
pnpm --filter @yoink/acceptance-tests exec vitest run src/use-cases/owner-invites.test.ts
```

**Show a failure:** restore `justinEmail = 'justin@example.com'` in the Playwright walkthrough, run the file twice against the same database; the second `createUser` hits the uniqueness constraint. Keep stamped emails on the PR branch.

---

## Acceptance driver selection (feedback-loop lever 1)

Property-style and API acceptance cases default to the HTTP driver. Playwright is for behavior that only shows in the browser, plus a small set of core journeys (PR smoke: health, session, create a capture, invitations).

**First HTTP batch (#440):** 62 dual-driver cases in 13 use-case files now run on `usingDrivers(['http'])` only. Domain behavior (captures trash/restore/delete/snooze, named lists, list membership/order, project membership) no longer re-runs under Playwright. Separate Playwright blocks in those files stay for UI-only checks. `capturing-notes.test.ts` and `system-health.test.ts` stay dual so PR smoke still exercises create-an-item and health in the browser.

**Second HTTP batch (this slice):** Access/org domain that does not need UI as the SUT. The HTTP actor now implements invitation create/list/revoke/accept against `/api/invitations` (bearer). Moved onto HTTP: 12 invitation domain cases, the workspace bot-admin refusal, and leave/switch unsupported stubs. Personal-org session facts stay on Playwright — HTTP `createActor` provisions an admin tenant without signup’s personal org. Playwright also keeps one invite smoke journey (create + accept via session) so PR smoke still covers “invite someone,” plus leave/switch refusals and owner-panel walkthroughs. Session-gated membership role/remove/leave/switch writes stay Playwright (no http-session driver). HTTP `createActor` / `provisionAgent` must not logout the shared admin cookie (same rule as Playwright); they may re-login if a prior test logged out. Product mint refuses bearer tokens, so HTTP `mintAgent` still provisions via admin.

**Dec 14 baseline (factory brief §4):** CI median ~932s; Playwright acceptance ~770s (~457 cases); HTTP ~69s (306). One Dec 14 trunk sample ([run 49400564936](https://github.com/jmhill/yoink/actions/runs/49400564936)): “Run E2E tests” ≈800s. After #440, static counts were ~306 HTTP / ~392 Playwright. After this batch, static counts are ~316 HTTP / ~372 Playwright (~12 fewer Playwright runs vs post-#440; ~85 fewer vs Dec 14). This environment has no Docker daemon, so full acceptance was not remeasured here — compare the next trunk / full E2E “Run E2E tests” step to those numbers.

**Commands**

```bash
# Full acceptance (HTTP + remaining Playwright)
pnpm e2e:test

# Count how many use-case blocks still request both drivers
rg -n "usingDrivers\(\['http', 'playwright'\]" packages/acceptance-tests/src/use-cases
```

**Show a failure:** change one of the moved files back to `usingDrivers(['http', 'playwright'])` and run that file with `YOINK_ACCEPTANCE_DRIVERS=playwright`; the case runs in the browser again (and slows the suite) without changing product behavior.

---

## Acceptance Tests

Located in `packages/acceptance-tests/`, these tests verify end-to-end behavior against the actual Docker container. They use Dave Farley's 4-layer architecture.

### 4-Layer Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Use Cases (plain English test descriptions)                    │
│  "Capturing notes", "Organizing work", "Managing tenants"       │
│                                                                 │
│  describe('Capturing notes', () => {                            │
│    it('can create a new capture', async () => {                 │
│      const capture = await alice.createCapture({ content });    │
│    });                                                          │
│  });                                                            │
├─────────────────────────────────────────────────────────────────┤
│  DSL (domain interfaces)                                        │
│  Actor, Admin, Health - pure TypeScript interfaces              │
│                                                                 │
│  type Actor = {                                                 │
│    createCapture(input): Promise<Capture>;                      │
│    listCaptures(): Promise<Capture[]>;                          │
│    archiveCapture(id): Promise<Capture>;                        │
│  };                                                             │
├─────────────────────────────────────────────────────────────────┤
│  Drivers (implement DSL interfaces)                             │
│  HTTP driver, Playwright driver                                 │
│                                                                 │
│  createHttpActor(client, credentials): Actor                    │
│  createPlaywrightActor(page, credentials): Actor                │
└─────────────────────────────────────────────────────────────────┘
```

**Key Principle**: Use cases never reference drivers directly. They only use DSL interfaces. This allows the same tests to run against different transports (HTTP API, browser UI).

### Directory Structure

```
packages/acceptance-tests/src/
├── dsl/                          # Domain interfaces
│   ├── actor.ts                  # Actor, AnonymousActor
│   ├── admin.ts                  # Admin interface
│   ├── health.ts                 # Health interface
│   ├── types.ts                  # Capture, Organization, User, etc.
│   ├── errors.ts                 # UnauthorizedError, NotFoundError
│   └── index.ts
│
├── drivers/                      # Transport implementations
│   ├── types.ts                  # Driver, DriverConfig, DriverCapability
│   ├── http/                     # HTTP driver (API testing)
│   │   ├── http-client.ts        # Low-level fetch wrapper
│   │   ├── actor.ts              # Actor via REST API
│   │   ├── admin.ts              # Admin via REST API
│   │   ├── health.ts             # Health via REST API
│   │   └── index.ts
│   ├── playwright/               # Playwright driver (UI testing)
│   │   ├── actor.ts              # Actor via browser automation
│   │   ├── page-objects.ts       # Page Object classes
│   │   └── index.ts
│   └── index.ts
│
├── use-cases/                    # Test files
│   ├── harness.ts                # describeFeature(), test context
│   ├── capturing-notes.test.ts   # Create, list, get captures
│   ├── organizing-work.test.ts   # Archive, update, status changes
│   ├── managing-tenants.test.ts  # Org, user, token CRUD
│   ├── managing-sessions.test.ts # Login, logout, session management
│   ├── authenticating.test.ts    # Authentication enforcement
│   └── system-health.test.ts     # Health checks
│
├── config.ts                     # Environment configuration
└── reporter.ts                   # Custom markdown reporter
```

### DSL Interfaces

#### Actor (Authenticated User)

```typescript
type Actor = {
  readonly email: string;
  readonly userId: string;
  readonly organizationId: string;

  // Capture operations
  createCapture(input: CreateCaptureInput): Promise<Capture>;
  listCaptures(): Promise<Capture[]>;
  getCapture(id: string): Promise<Capture>;
  updateCapture(id: string, input: UpdateCaptureInput): Promise<Capture>;
  archiveCapture(id: string): Promise<Capture>;
  unarchiveCapture(id: string): Promise<Capture>;

  // Session operations (browser-only)
  goToSettings(): Promise<void>;
  logout(): Promise<void>;
};
```

#### AnonymousActor (Unauthenticated)

```typescript
type AnonymousActor = {
  createCapture(input: CreateCaptureInput): Promise<Capture>;
  listCaptures(): Promise<Capture[]>;
  getCapture(id: string): Promise<Capture>;
};
```

All operations throw `UnauthorizedError` - used to verify auth is enforced.

#### Admin

```typescript
type Admin = {
  login(): Promise<void>;
  logout(): Promise<void>;
  isLoggedIn(): Promise<boolean>;

  createOrganization(name: string): Promise<Organization>;
  listOrganizations(): Promise<Organization[]>;
  getOrganization(id: string): Promise<Organization>;
  renameOrganization(id: string, newName: string): Promise<Organization>;

  createUser(organizationId: string, email: string): Promise<User>;
  listUsers(organizationId: string): Promise<User[]>;
  getUser(id: string): Promise<User>;

  createToken(userId: string, name: string): Promise<CreateTokenResult>;
  listTokens(userId: string): Promise<Token[]>;
  revokeToken(tokenId: string): Promise<void>;
};
```

#### Health

```typescript
type Health = {
  check(): Promise<HealthStatus>;
};
```

### Driver Capabilities

Tests declare which drivers they support via `usingDrivers`. Default to HTTP; add Playwright only for browser-only behavior or a few core journeys.

```typescript
// Default: domain / API behavior on HTTP
usingDrivers(['http'] as const, (ctx) => {
  it('can create a new capture', async () => {
    const alice = await ctx.createActor('alice@example.com');
    const capture = await alice.createCapture({ content: 'Buy milk' });
    expect(capture.content).toBe('Buy milk');
  });
});

// Core journey kept on both (e.g. PR smoke create-an-item / health)
usingDrivers(['http', 'playwright'] as const, (ctx) => {
  it('reports healthy', async () => { ... });
});

// Browser-only behavior
usingDrivers(['playwright'] as const, (ctx) => {
  it('can logout via settings page', async () => { ... });
});
```

### Multi-Driver Execution

A single vitest run executes each test against all applicable drivers (filtered by `YOINK_ACCEPTANCE_DRIVERS` when set):

- Test names include driver suffix: `can create capture [http]`, `can create capture [playwright]`
- Custom reporter outputs unified markdown table showing pass/fail/N/A per driver
- CI displays report in GitHub Actions step summary
- PR CI: all HTTP acceptance, then Playwright smoke (`vitest.smoke.config.ts`)
- Trunk CI: full HTTP + Playwright suite

### Writing Acceptance Tests

```typescript
import { describeFeature, expect, beforeEach } from './harness.js';
import { UnauthorizedError } from '../dsl/index.js';

describeFeature('Capturing notes', ['http', 'playwright'], ({
  it,
  beforeEach,
  createActor,
  createAnonymousActor,
}) => {
  let alice: Actor;
  let anonymous: AnonymousActor;

  beforeEach(async () => {
    // Each test gets a fresh isolated tenant
    alice = await createActor('alice@example.com');
    anonymous = createAnonymousActor();
  });

  it('can create a new capture', async () => {
    const capture = await alice.createCapture({ content: 'Buy milk' });

    expect(capture.content).toBe('Buy milk');
    expect(capture.status).toBe('inbox');
  });

  it('requires authentication', async () => {
    await expect(anonymous.createCapture({ content: 'test' }))
      .rejects.toThrow(UnauthorizedError);
  });

  it('shows captures in the list', async () => {
    await alice.createCapture({ content: 'First' });
    await alice.createCapture({ content: 'Second' });

    const captures = await alice.listCaptures();

    expect(captures).toHaveLength(2);
  });
});
```

**Key points:**
- `it` comes from the context, not an import (enables driver suffix in test names)
- Each test gets an isolated tenant (organization + user + token)
- No HTTP verbs or protocol details in test descriptions
- Tests read like plain English: "alice creates a capture"

### Test Isolation

Each `createActor()` call creates:
- New organization (unique name based on test name + driver)
- New user with the provided email
- New API token for authentication

This ensures complete isolation between tests, even when running in parallel.

---

## Functional API Tests

Located in `apps/api/src/**/*.test.ts`, these test HTTP routes without network overhead using Fastify's `inject` method.

### Example: Route Handler Test

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createApp } from '../app.js';
import { createFakeClock } from '@yoink/infrastructure/clock';

describe('POST /api/captures', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    const db = createDatabase({ path: ':memory:' });
    const clock = createFakeClock();
    app = createApp({ db, clock });
    await app.ready();
    
    // Seed test data and get token
    token = await seedTestUser(db);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a capture with valid token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/captures',
      headers: { authorization: `Bearer ${token}` },
      payload: { content: 'Test capture' },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      content: 'Test capture',
      status: 'inbox',
    });
  });

  it('returns 401 without token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/captures',
      payload: { content: 'Test' },
    });

    expect(response.statusCode).toBe(401);
  });
});
```

### When to Use Functional API Tests

- Testing middleware behavior (auth, validation, error handling)
- Testing edge cases that are awkward to set up via acceptance tests
- Faster feedback than acceptance tests (no Docker container)

---

## Domain & Store Tests

### Domain Tests

Captures: test pure `decide_*` functions with values only (no fakes). See [FUNCTIONAL_CORE.md](../architecture/FUNCTIONAL_CORE.md).

```typescript
import { describe, it, expect } from 'vitest';
import { decideCreateCapture } from './decide-create.js';

describe('decideCreateCapture', () => {
  it('decides a CaptureCreated fact', () => {
    const event = decideCreateCapture({
      command: {
        content: 'Test',
        organizationId: 'org-1',
        createdById: 'user-1',
      },
      id: 'capture-1',
      now: '2024-01-01T00:00:00.000Z',
    });

    expect(event.type).toBe('CaptureCreated');
    expect(event.content).toBe('Test');
  });
});
```

Other modules still test service objects with fake stores and clocks.

### Store Contract Tests

Test that store implementations satisfy the interface contract:

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { createSqliteCaptureStore } from './sqlite-capture-store.js';
import { createDatabase } from '../../database/index.js';

describe('SqliteCaptureStore', () => {
  let store: CaptureStore;
  let db: Database;

  beforeEach(async () => {
    db = createDatabase({ path: ':memory:' });
    await runMigrations(db);
    store = createSqliteCaptureStore(db);
  });

  it('persists and retrieves captures', async () => {
    const capture: Capture = {
      id: 'cap-1',
      content: 'Test',
      status: 'inbox',
      organizationId: 'org-1',
      userId: 'user-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await store.save(capture);
    const retrieved = await store.findById('cap-1');

    expect(retrieved).toEqual(capture);
  });

  it('scopes queries by organization', async () => {
    await store.save({ ...baseCapture, id: 'cap-1', organizationId: 'org-1' });
    await store.save({ ...baseCapture, id: 'cap-2', organizationId: 'org-2' });

    const org1Captures = await store.findByOrganization('org-1');

    expect(org1Captures).toHaveLength(1);
    expect(org1Captures[0].id).toBe('cap-1');
  });
});
```

### Fake Dependencies

Located in `packages/infrastructure/`:

```typescript
// Fake clock for deterministic time
const clock = createFakeClock({ now: new Date('2024-01-01') });
clock.advance({ hours: 1 });
expect(clock.now()).toEqual(new Date('2024-01-01T01:00:00Z'));

// Fake ID generator for predictable IDs
const idGenerator = createFakeIdGenerator({ prefix: 'test' });
expect(idGenerator.generate()).toBe('test-1');
expect(idGenerator.generate()).toBe('test-2');

// Fake password hasher for fast tests
const hasher = createFakePasswordHasher();
const hash = await hasher.hash('password');
expect(hash).toBe('fake-hash:password');
expect(await hasher.verify('password', hash)).toBe(true);
```

---

## Adding New Tests

### New Acceptance Test

1. Identify the correct use-case file or create a new one
2. Add to existing `describeFeature` or create a new one
3. Specify which drivers support the test: `['http', 'playwright']` or `['http']`
4. Use DSL interfaces (Actor, Admin, Health) - never reference drivers directly
5. If new DSL methods are needed, add to the interface first

### New DSL Method

1. Add method to DSL interface (`actor.ts`, `admin.ts`, or `health.ts`)
2. Implement in HTTP driver (`drivers/http/`)
3. Implement in Playwright driver (`drivers/playwright/`) if applicable
4. If Playwright doesn't support the operation, throw `UnsupportedOperationError`

### New Unit Test

1. Create test file next to implementation: `foo.ts` → `foo.test.ts`
2. Use fake dependencies for isolation
3. Test behavior, not implementation details

---

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `TEST_BASE_URL` | Base URL for acceptance tests | `http://localhost:3333` |
| `TEST_ADMIN_PASSWORD` | Admin password for acceptance tests | Required |

### Vitest Configuration

- Unit tests: `vitest.config.ts` in each package/app
- Acceptance tests: `packages/acceptance-tests/vitest.config.ts`
- Shared config: `vitest.shared.ts` in repository root

---

## Failure diagnostics

A failing test writes files and does not retry, lengthen a timeout, or change the result. Passing tests do no diagnostic file I/O. PR CI and Trunk upload the files on failure and keep them for 7 days.

| Failure | Where it is written | CI artifact |
| --- | --- | --- |
| Playwright e2e | `packages/acceptance-tests/e2e-failure-diagnostics/<test>/` | `e2e-failure-diagnostics` |
| API log for that run | `e2e-api-logs/api.log`, plus `api-log-window.log` inside the test folder | `e2e-api-logs` and the window in `e2e-failure-diagnostics` |
| Vitest unit or e2e | `<package>/failure-diagnostics/<test>.json` | `unit-failure-diagnostics` (Quality) or `e2e-vitest-failure-diagnostics` (E2E) |

Playwright folder:

- `report.json` — test name, actor emails (the `Date.now` suffix is the actor seed), browser console, page errors, and network calls that failed or took at least 1s. `TEST_ADMIN_PASSWORD`, `ADMIN_PASSWORD`, `SESSION_SECRET`, and `WEBAUTHN_CHALLENGE_SECRET` are replaced with `[redacted:…]` before the file is written. Password fields are cleared before the screenshot. When the signup redirect wait fails, or the URL commit takes more than 3s, the file also has `signupRedirect`: milliseconds since that wait started for the success-screen timer, the navigation request to `/`, its response, whether a service worker answered it, and when `waitForURL` returned. The same record is printed as one `[signup-redirect-timing]` line. The 5s budget is unchanged. The timer time comes from a Playwright init script on the signup document only (it wraps that page's 2000ms `setTimeout`, writes `sessionStorage`, sets `performance.mark('yoink-signup-redirect-timer')`, and notifies the test without waiting). No application source changes. `SIGNUP_REDIRECT_TIMING=1` prints the line on every signup.
- `screenshot-*.png` — the viewport at failure. There is no trace zip and no video. Recording those for every context, then stopping them in `afterAll`, blew the 30s hook budget on passing suites and stretched the E2E step from 14m40s to 23m32s. Console, failed and slow network, the viewport, and the API window are enough to see a timeout, and they stay off the passing path.
- `api-log-window.log` — API JSON lines from just before the test until just after, with the same secret redaction. A `"tokenHash"` or `"token_hash"` field is replaced with `[redacted:tokenHash]`. Each line has `time` (epoch ms), `reqId`, `method`, `route`, `statusCode`, and `responseTime`. `slow_request` is a request of at least 1s. `event_loop_lag` is `p99Ms` or `maxMs` of at least 500; a multi-second `maxMs` is a frozen loop. `write_gate_wait` is how long a write waited on the gate (`waitedMs`).

Vitest JSON: test name, `durationMs` (through the failure, including `beforeEach`), `sequenceSeed` (`null` means shuffle is off), and `fakeStores` when the test built a fake organization, user, membership, session, or token store. Token hashes are omitted. The same summary is printed to the Quality log as `vitest_failure`.

`YOINK_E2E_DIAGNOSTICS=0` turns the Playwright recording off. Leave it unset in CI.

## References

- [Dave Farley - Acceptance Testing](https://www.youtube.com/watch?v=SXbhOqz5hYo) - 4-layer architecture source
- [TESTING_STRATEGY.md](./TESTING_STRATEGY.md) - Narrative on lessons learned building this infrastructure
