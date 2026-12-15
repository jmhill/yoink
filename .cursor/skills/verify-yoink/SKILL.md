---
name: verify-yoink
description: "Drive Yoink's web UI the way a user does via the Playwright acceptance driver and Docker e2e stack. Use for screenshots, accessibility snapshots, feature-map journeys, or proving a UI change before handover."
disable-model-invocation: true
---

# Verify Yoink

Drive the production-shaped Yoink web app (API + static web in one container) through the existing Playwright acceptance driver. Prefer DSL methods from `@yoink/acceptance-testing` over raw selectors. Feature recipes live under [`features/`](features/).

Helpers: [`.cursor/skills/verify-yoink/helpers/`](helpers/).

## Launch

Starts the Docker SUT the same way CI does (`scripts/e2e-test.sh` / `docker-compose.test.yml`), then leaves the stack up for driving.

```bash
# From repo root — builds image, migrates, waits for /api/health, exports TEST_*
./.cursor/skills/verify-yoink/helpers/launch.sh
```

Ready when `curl -sf http://localhost:3333/api/health` succeeds and the helper prints `LAUNCH_OK`. The web SPA is served from the same origin as the API.

Teardown is Cleanup below (do not leave compose up after a proof unless you are still driving).

Full suite (also tears down via trap):

```bash
pnpm e2e:test          # HTTP + all Playwright
pnpm e2e:test:pr       # HTTP all + Playwright smoke
```

## Doctor

Read-only: is this instance worth driving?

```bash
./.cursor/skills/verify-yoink/helpers/doctor.sh
```

Checks: compose `api` container running, port 3333 answers `/api/health`, `TEST_BASE_URL` / `TEST_ADMIN_PASSWORD` match the stack. Exit non-zero on `STALE` / missing health.

## Drive

1. Run `doctor` when anything looks off.
2. Open the matching file under [`features/`](features/) for the change under test.
3. Drive **real UI** recipes from that file (not HTTP-only shortcuts) via the Playwright driver:

```bash
export TEST_BASE_URL=http://localhost:3333
export TEST_ADMIN_PASSWORD=test-admin-password
export YOINK_ACCEPTANCE_DRIVERS=playwright

# One use-case file
pnpm --filter @yoink/acceptance-tests exec vitest run src/use-cases/desktop-quick-capture-shortcut.test.ts

# Or the starter proof (capture)
./.cursor/skills/verify-yoink/helpers/prove-capture.sh
```

Stable handles: ARIA roles/names, `data-testid`, `data-slot`, rail labels. Prefer DSL (`openRailCapture`, `pressQuickCaptureShortcut`, `submitFocusedQuickCapture`, …) over coordinates.

HTTP driver (`usingDrivers(['http'])`) is for API laws and volume — it does **not** count as UI proof. When the Playwright actor uses `page.request` for a method, the feature file flags it as an API shortcut; recipes that claim UI verification must use the UI path listed in the same file.

## Evidence

Proof standards:

- Exercise the production user path (keyboard / clicks / menus), not internal setters or test-only endpoints as the primary action.
- Capture **action + resulting state** (not only the final screen).
- UI proof for this skill: **accessibility snapshot** (`.aria.yml`) **plus** screenshot (`.png`) under `docs/pr-artifacts/<story>/`.
- Side effects: list/inbox contents via DSL checks after the action.
- Mocks only behind the same production boundary an unavailable dependency would use.

Save via DSL:

```ts
await alice.saveWalkthroughScreenshot({ story: 'verify-capture', step: 'inbox_with_note' });
await alice.saveAccessibilitySnapshot({ story: 'verify-capture', step: 'inbox_with_note' });
```

Paths: `docs/pr-artifacts/<story>/{desktop|phone}_<step>.png` and `…_<step>.aria.yml`.

## Cleanup

```bash
./.cursor/skills/verify-yoink/helpers/cleanup.sh
```

Runs `docker compose -f docker-compose.test.yml down --volumes --remove-orphans`. Does **not** delete `docs/pr-artifacts/` evidence.

## Helpers

| Script | Purpose |
| --- | --- |
| `helpers/launch.sh` | Build/start compose, wait for health, export `TEST_*` |
| `helpers/doctor.sh` | Read-only health / port / env check |
| `helpers/cleanup.sh` | Tear down compose volumes |
| `helpers/prove-capture.sh` | Launch (if needed), run capture UI proof, keep evidence |
| `../../../tools/feature-map/generate-index.mjs` | Regenerate `features/_generated-index.json` + README index |

```bash
node tools/feature-map/generate-index.mjs
```

## Feature map

Behavior inventory: [`features/README.md`](features/README.md). Each feature file uses the four H2s: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-yoink`, `Gotchas`.

Starter features: capture, process, lists-and-tasks, projects, review. Extension and passkey management are out of scope (Gotchas). Keep the map current when UI entry points or DSL methods change — regenerate the index, then edit the affected feature file in the same PR.
