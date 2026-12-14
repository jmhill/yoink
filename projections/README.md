# Projections

[GitHub Next Projections](https://github.com/githubnext/projections) views of this repo. The extractors read files only. They do not open a database, and they do not talk to Turso or Fly.

Install the `projections` 0.5.0 CLI from that repo's releases, then from the repo root:

```bash
projections view show -p overview --trust --open
projections show -p data-model --trust
projections show -p http-routes --trust
projections show -p module-boundaries --trust
projections show -p acceptance-vocabulary --trust
```

`--trust` is required because these extractors are repository code. `overview` is the view to open on a pull request. It counts what was added, changed, or removed in the database, the API routes, and each module layer. The other projections are the full pictures those counts point at.

Compare a branch with its base:

```bash
projections compare main...HEAD -p http-routes --trust
```

On a pull request, the Projections workflow uploads the extractions. It does not fail the build. Compare them locally with the commands that workflow prints (`projections compare --ci`).

## What each view shows

| Projection | Source | Picture |
| --- | --- | --- |
| `overview` | The three sources below | The default view. A short count of added, changed, and removed items, grouped by table, route edge, or module layer. |
| `data-model` | `apps/api/src/platform/database/migrations`, in the order `index.ts` applies them | Tables, columns, indexes, and foreign keys. SQL is replayed in memory with `node:sqlite`. |
| `http-routes` | Fastify registrars under `apps/api/src/edges`, composed the way `app.ts` mounts them | Method, path, auth, and handler. Alias routes under `/api` carry the sunset date from `PUBLIC_API_ALIAS_SUNSET`. |
| `module-boundaries` | Workspace `package.json` files, and TypeScript imports under `apps/api/src` | Packages and the domain, application, infrastructure, HTTP, and persistence layers. An advisory rule flags a domain layer importing an adapter, an HTTP edge, or persistence. |
| `acceptance-vocabulary` | `packages/acceptance-testing/src/dsl` and `packages/acceptance-tests/src/use-cases` | Each DSL method, whether it is an action or a `should*` check, which use cases call it, and which drivers those cases run. A Playwright method whose body calls `page.request` is marked `apiShortcut`. |

The route comparator flags a removal of a route whose `retirementStillOpen` fact is still true. That fact is volatile, so the day the sunset passes is not reported as a modification. The date itself is the `retiresOn` value copied from `alias-headers.ts` (issue #295).
