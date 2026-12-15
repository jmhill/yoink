# API Server

Fastify API server implementing hexagonal architecture with multi-tenant token-based authentication.

## Architecture

**Target:** [ADR-001: Modules, workflows, and edges](../../docs/architecture/adr/001-modules-workflows-edges.md). The migration is in progress; see the [migration plan](../../docs/architecture/adr/001-migration-plan.md) (execution index is the only status list) and `docs/PLAN.md`. Read the ADR before structural changes. In short:

- `src/modules/<name>/`: bounded contexts that own state (captures, task-management, notes, review, history). The only entry point is `index.ts` (plus `testing.ts` for tests). **Modules never import each other.** A module that needs another module's data declares a consumer-owned port, and the composition root adapts it.
- `src/access/`: identity and auth (users, organizations, memberships, invitations, tokens, sessions, passkeys, admin). Same decide → plan → unit-of-work pattern; still outside `src/modules/` until its final move.
- `src/workflows/<name>/`: orchestration across modules. Owns no tables. Today: `workflows/processing/` (process-to-task / process-to-project).
- `src/edges/<client>/`: all HTTP, one edge per client (`web`, `admin`, `extension`, `public-api/v1`, `ops`, `test-fixtures`). No SQL, no business rules. One command or workflow per handler. Shared plumbing lives in `src/edges/_shared/`.
- `src/kernel/`: pure shared code any layer may import (auth context, names, ISO dates, listing primitives, UoW and integration-event types). Kernel imports only kernel, `neverthrow`, and `zod`.
- `src/platform/`: config, database and migrations, logging, health (`SELECT 1`), SQL helpers, and unit-of-work implementations.
- **No storage dependencies between modules.** Every table has one owner (`src/platform/table-ownership.ts`). Atomic changes across modules go through the unit of work. Integration events go to history, which owns `change_log`.

**Reference slice:** copy `src/modules/task-management/` for new or migrating module work. It is the fully migrated template: `domain/` (model, messages, decisions, projections, rules), `application/` (handlers and ports; `index.ts` publishes `{ commands, queries, prepare }`), `infrastructure/` (persistence, rows, fakes), plus `testing.ts`. Commands commit through the shared unit of work; domain and application do not import `@yoink/api-contracts`. `src/modules/captures/` is a smaller same-pattern twin when you need a thinner example. Do not invent a parallel layout or fall back to the pre-migration `{feature}/domain|infrastructure|application/routes.ts` shape.

Don't add new cross-module table access or imports. ADR §10 lint rules are `error`. The boundaries warning count is 0. Web stays 31 warnings (`react-hooks/set-state-in-effect` 24, `react-hooks/exhaustive-deps` 7). The table-ownership allowlist is gone.

### Module layout

```
modules/task-management/   # reference template — copy this
  domain/                  model, messages, decisions, projections, rules
  application/             handlers and ports; index.ts publishes factories
  infrastructure/          persistence, rows, fakes
  index.ts                 commands, queries, prepare
  testing.ts               test helpers

modules/captures/          smaller same-pattern twin
modules/notes/             project notes + notes_settings
modules/review/            attention / done queries (no owned tables)
modules/history/           change_log + timeline
access/                    identity / auth (not yet under modules/)
workflows/processing/      Capture → Task | Project
```

See `docs/architecture/FUNCTIONAL_CORE.md` for the decide → plan → persist sandwich.

## Key Patterns

**oRPC OpenAPI**: Type-safe HTTP contracts shared between client and server. Legacy contracts live in `packages/api-contracts/src/orpc/` (`@orpc/openapi/fastify` on the API, `OpenAPILink` on clients). The frozen public v1 copy lives in `packages/api-contracts/src/public-api/v1/` and is mounted at `/api/v1` and the `/api` alias. Web client-only routes live in `src/edges/legacy/` at the same paths and the same auth. They are not aliased into v1. Admin is `src/edges/admin/` at `/admin-api`. `/api/admin` is not mounted. `GET /api/health` is served from `src/edges/ops/`. Test fixtures are served from `src/edges/test-fixtures/` at `/test-api/`. Auth middleware lives in `src/edges/_shared/auth/`. Access production imports neither Fastify nor oRPC. Access owns the member document in `access/domain/member-document.ts`. Domain, application, infrastructure, and access tests do not import `@yoink/api-contracts`. Edges map module documents onto contract types. `boundaries/external` is `error`. Zod schemas live in `packages/api-contracts/src/schemas/`. Domain code returns `Result`; only the HTTP adapter throws `ORPCError`.

**Token Format**: `tokenId:secret` for O(1) database lookups. The token service parses the token, looks up by tokenId, and compares the secret. `decideValidateToken` classifies the loaded facts. The auth middleware maps that closed error: a bad token is `401` `{ message: "Invalid token" }`, and a storage or hash failure is `503` with `Retry-After: 1`.

**Fake Implementations**: Infrastructure utilities provide both real and fake implementations for testing:
- `createClock()` / `createFakeClock()`
- `createIdGenerator()` / `createFakeIdGenerator()`
- `createBcryptPasswordHasher()` / `createFakePasswordHasher()`

**Fastify Auth Context**: The auth middleware in `src/edges/_shared/auth/` attaches `request.authContext` with `organizationId` and `userId` for all authenticated requests. Combined auth still prefers the session cookie and falls back to a bearer token.

## Domain Model

Org-scoped data. Access owns identity; product modules own work:

```
Organization
  ├── User / Agent (membership)
  │     ├── ApiToken, Session, Passkey
  │     └── (admin session / admin token — access)
  ├── Capture                          # captures (inbox / snoozed / trash)
  ├── Task, NamedList, Project         # task-management (+ project_imports)
  ├── ProjectNote, notes_settings      # notes
  └── change_log                       # history (timeline)
```

- Capture → Task | Project via `workflows/processing/` (same unit-of-work commit).
- Project has open Tasks; Notes attach to a Project. Named lists order open Tasks.
- Review owns no tables; it reads Task Management, history, and the org time zone through ports.
- All queries are scoped to the authenticated principal's organization.

Table owners: `src/platform/table-ownership.ts`.

## Running

```bash
pnpm dev    # Development mode with watch (from this directory)
pnpm start  # Production mode (from this directory)
```
