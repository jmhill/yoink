# Projections

[GitHub Next Projections](https://github.com/githubnext/projections) views of this repo. The extractors read files only. They do not open a database, and they do not talk to Turso or Fly.

Install the `projections` 0.5.0 CLI from that repo's releases. The Projections workflow installs that same release: the action is pinned to `cad59273e0d78e465035c1435d7c6c5ab4921b46` (`v0.5.0`), and its `version` input is `v0.5.0`. That matches the overview renderer's `@githubnext/projections-sdk` tarball. The floating `githubnext/projections@v0` tag moved to 0.6.0 and is not used.

From the repo root:

```bash
projections view show -p overview --trust --open
projections show -p data-model --trust
projections show -p http-routes --trust
projections show -p client-edges --trust
projections show -p table-ownership --trust
projections show -p module-boundaries --trust
projections show -p acceptance-vocabulary --trust
projections show -p workspace-dependencies
projections show -p typescript-public-api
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
| `client-edges` | The same route extraction, grouped by the edge `app.ts` mounts | One HTTP surface per client: web, admin, extension, public API v1, the `/api` alias, leftover legacy `/api` routes, ops, and test fixtures. |
| `table-ownership` | `TABLE_OWNERS` in `apps/api/src/platform/table-ownership.ts` | Which module owns each table. Review owns no table, so it does not appear. |
| `module-boundaries` | Workspace `package.json` files, and TypeScript imports under `apps/api/src` | Packages and the domain, application, infrastructure, HTTP, and persistence layers. `.github/projections/module-boundaries/rules.yaml` is loaded because it sits beside the definition. It is not named in `projection.json` the way a comparator is. The advisory rule flags a domain layer importing an adapter, an HTTP edge, or persistence. |
| `acceptance-vocabulary` | `packages/acceptance-testing/src/dsl` and `packages/acceptance-tests/src/use-cases` | Each DSL method, whether it is an action or a `should*` check, which use cases call it, and which drivers those cases run. A Playwright method whose body calls `page.request` is marked `apiShortcut`. |
| `workspace-dependencies` | Workspace `package.json` files and `pnpm-lock.yaml` | Declared ranges and lockfile resolutions across the pnpm workspace. |
| `typescript-public-api` | `@yoink/api-contracts` and `@yoink/infrastructure` entrypoints | The TypeScript public export model of the two shared packages. |

The route comparator flags a removal of a route whose `retirementStillOpen` fact is still true. That fact is volatile, so the day the sunset passes is not reported as a modification. The date itself is the `retiresOn` value copied from `alias-headers.ts` (issue #295). That warning stays on the HTTP routes view. It does not, by itself, say the pull request needs Justin, and it says nothing when the removed route has no retirement date.

The overview view is also the signal for whether a pull request needs Justin (issue #429). A comparison there gives one line per reason, and each line names the view that shows the change. Activating the summary figure filters this view to those items. A pull request needs Justin when the overview shows any of these, and otherwise it shows no such line:

- a table, column, index, or relation added, changed, or removed
- a route added or removed, including a current route that has no retirement date
- a domain file that starts importing an adapter, an HTTP edge, or persistence

The line names the file and the import. It does not draw another module map, and it does not read `rules.yaml`. The module-boundaries rule still reports the same direction at layer granularity, and it stays advisory. Changing a route's signature, or a pull request that only changes UI copy or tests, is not a reason. The signal does not fail the build.

The Projections workflow appends those lines to the job summary (`GITHUB_STEP_SUMMARY`). Each line ends with the command that opens that view. When nothing needs Justin, the summary is one line: "This pull request does not need Justin."

On a pull request, the same job also posts one comment. The comment starts with `<!-- projections-report -->`, and the next push updates that comment. It has the needs-Justin lines, then a collapsed diff for the data model, HTTP routes, module boundaries, and acceptance vocabulary. Each section's summary is a one-line count, or "no changes". The footer links the run's artifact and gives `projections compare <base>...<head> --trust`. `projections/needs-justin/comment.mjs` writes that markdown. `projections/needs-justin/post.mjs` creates or updates the comment. A fork or Dependabot pull request cannot write it; the step logs that and continues. The comment does not fail the build.

The workflow's default permission stays `contents: read`. The projections job adds `pull-requests: write` for the comment. The trigger is `pull_request`.
