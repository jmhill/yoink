# AGENTS.md

Yoink is a personal "universal inbox" for quick text capture from browser and mobile — a TypeScript monorepo with multi-tenant token-based authentication.

## Development Commands

The toolchain (Node, pnpm, flyctl) is pinned in `mise.toml`; mise puts it on your
PATH automatically when you `cd` into the repo. The project uses pnpm workspaces.

```bash
pnpm quality    # Build + typecheck + test (also runs as pre-commit hook)
pnpm test       # Run tests across all packages
pnpm build      # Build all packages
pnpm typecheck  # Type check all packages
```

## Conventions

For code style and TypeScript conventions, see `docs/conventions/CODESTYLE.md`.

For testing philosophy, test pyramid, and how to write tests, see `docs/testing/TESTING.md`.

For environment variables and operational config, see `docs/operations/ENVIRONMENT.md`.

CI and the API image pull `node:24-alpine` from Google's Docker Hub
mirror (`mirror.gcr.io/library/...`), not Docker Hub. Digests are pinned.
See `docs/operations/CI.md` to bump a digest.

## Architecture

This is a monorepo with a Fastify API server (`apps/api/`) and shared packages (`packages/api-contracts/`, `packages/infrastructure/`). The API follows hexagonal architecture — see `apps/api/AGENTS.md` for details. The API is migrating to the target architecture in `docs/architecture/adr/001-modules-workflows-edges.md` (modules, workflows, edges); the task list is `docs/architecture/adr/001-migration-plan.md`.

## UI design handoff

Designs for a UI story live in `docs/design/<issue>-<slug>/` (e.g. `docs/design/144-work-screen/`): HTML/CSS sources, rendered PNGs, and a README that marks what's decided versus placeholder and maps each part of the design to existing components and theme tokens. The story issue links to that folder. Treat the HTML structure and the decided items as the spec; placeholders (colors, sample data, spacing) are free to change, but only within the existing theme tokens and components.

## Continuous Delivery

Every commit should be potentially releasable. Use branch by abstraction, expand/migrate/contract, backwards-compatible API design, evolutionary database design, and feature toggles to maintain a releasable state.

## Verification skill

For driving the real web UI and the feature map, see `.cursor/skills/verify-yoink/SKILL.md` and `.cursor/skills/verify-yoink/features/`. Regenerate the map index with `node tools/feature-map/generate-index.mjs`.

## Current Status

See `docs/PLAN.md` for implementation progress. Always update `docs/PLAN.md` when completing tasks.
