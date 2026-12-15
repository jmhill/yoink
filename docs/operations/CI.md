# CI

## Affected CI (PR vs trunk)

| Surface | PR (`.github/workflows/pr.yml`) | Trunk (`.github/workflows/trunk.yml`) |
|---|---|---|
| Lint / build / typecheck / unit | Turbo `--affected` vs `pull_request.base.sha` (`pnpm quality:affected`) | Full `pnpm quality` |
| HTTP acceptance | All HTTP driver tests, only when a SUT package is affected | Full suite (HTTP + Playwright) |
| Playwright | Small required smoke set only (`test:smoke`) | Full suite |
| Docs / markdown-only | Skipped via `paths-ignore` (`docs/**`, `**/*.md`, `**/AGENTS.md`, `**/CLAUDE.md`) | Same ignores |

SUT packages for the PR E2E gate: `@yoink/api`, `@yoink/web`, `@yoink/admin`, `@yoink/api-contracts`, `@yoink/infrastructure`, `@yoink/ui-base`, `@yoink/acceptance-testing`, `@yoink/acceptance-tests`.

Playwright smoke files (sign-in/session, create an item, invite someone, health): `system-health`, `managing-sessions`, `capturing-notes`, `managing-invitations` under `packages/acceptance-tests/src/use-cases/`.

### Show affected filtering working

```bash
# List packages Turbo would test vs main (same base SHA idea as PR CI)
TURBO_SCM_BASE=$(git merge-base HEAD origin/main) \
  pnpm exec turbo run test --affected --dry-run=json \
  --filter='!@yoink/acceptance-tests' \
  | jq -r '.packages[]'

# Run the affected unit quality gate locally
TURBO_SCM_BASE=$(git merge-base HEAD origin/main) pnpm quality:affected

# PR-shaped acceptance (needs a running Docker SUT; or use e2e:test:pr)
YOINK_ACCEPTANCE_DRIVERS=http pnpm --filter @yoink/acceptance-tests test
YOINK_ACCEPTANCE_DRIVERS=playwright pnpm --filter @yoink/acceptance-tests test:smoke
```

A docs-only change under `apps/api/AGENTS.md` must not start PR Quality/E2E (`**/AGENTS.md` is ignored). Touching `apps/api/src/**` should list `@yoink/api` in the dry-run and run affected quality + PR E2E.

---

# CI images

GitHub Actions and the Fly deploy build pull container images. Anonymous
Docker Hub (`registry-1.docker.io`) pulls are rate-limited and have 429'd
the `Build Docker image` step, so we do not use Docker Hub for base images.

## API image (`apps/api/Dockerfile`)

Both stages use **`node:24-alpine`**, pulled from Google's Docker Hub
mirror and pinned by digest (ECR Public 429'd CI with a data-limit
exceeded):

```
mirror.gcr.io/library/node:24-alpine@sha256:…
```

The `# syntax=docker/dockerfile:1` frontend line is omitted on purpose: it
also pulled from Docker Hub. GitHub Actions Buildx already provides a
BuildKit frontend that supports `--mount=type=cache`.

`docker-compose.test.yml` has no extra service images; it builds this
Dockerfile (or runs a pre-built `IMAGE`).

### Bump the Node digest

1. Resolve the current index digest for `24-alpine` from the GCR mirror:

   ```bash
   curl -fsSI \
     -H 'Accept: application/vnd.oci.image.index.v1+json' \
     https://mirror.gcr.io/v2/library/node/manifests/24-alpine \
     | tr -d '\r' \
     | awk -F': ' 'tolower($1)=="docker-content-digest" { print $2 }'
   ```

   Or, with Docker: `docker buildx imagetools inspect mirror.gcr.io/library/node:24-alpine --format '{{.Manifest.Digest}}'`

2. Replace `ARG NODE_IMAGE=...` in `apps/api/Dockerfile` (both `FROM` stages
   use that ARG). Keep the `node:24-alpine` comment in sync with the same digest.
3. Leave the tag as `24-alpine` unless we intentionally change major/OS.

## Buildx / BuildKit (`pr.yml`, `trunk.yml`)

`docker/setup-buildx-action` defaults to `moby/buildkit` on Docker Hub.
We pin the GCR mirror instead:

```
mirror.gcr.io/moby/buildkit:buildx-stable-1@sha256:…
```

Bump the digest the same way against
`https://mirror.gcr.io/v2/moby/buildkit/manifests/buildx-stable-1`.

## Failure artifacts

On a failed Quality or E2E job, the Actions run uploads `unit-failure-diagnostics`, `e2e-failure-diagnostics`, `e2e-vitest-failure-diagnostics`, and `e2e-api-logs`. They are kept for 7 days. How to read them is in [Testing: Failure diagnostics](../testing/TESTING.md#failure-diagnostics).

## Other Docker Hub pulls

`scripts/download-prod-db.sh` (local ops, not CI) pulls Litestream from
`mirror.gcr.io/litestream/litestream:0.3.13` pinned by digest.
