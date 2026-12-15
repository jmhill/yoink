# Projects

Projects hold objectives, status, next actions, open/finished tasks, history, and notes. Bots may **propose** projects; people confirm, decline, or restore proposals. People create active/someday projects from the UI.

## Sub-features

- create-view: new project, project page, catalog.
- status: active / waiting / someday / done (not proposed/declined via status change).
- next-action: set / clear next action task on a project.
- proposals: bot-created `proposed`; person confirm / decline / restore.
- notes: project notes CRUD; Obsidian mirror import (mostly HTTP).
- import: stage / apply / discard project import batches.
- tasks-on-project: put tasks in a project; open/finished lists.

## How to get to it (user POV)

| Entry point | How |
| --- | --- |
| Web — New project | Rail **New project**. |
| Web — project page | Open a project from Work / Review / catalog. |
| Web — Process proposals | Process card for bot proposals. |
| Web — Review | Proposed / waiting / no-next-action groups. |
| API / bots | Create `proposed` (bot) or person create; notes import. |
| Obsidian mirror | Bot import path (HTTP). |

## Driving it with verify-yoink

**Preconditions:** Playwright for page chrome; many project writes are still `page.request` shortcuts in the Playwright actor — flag them and prefer UI when a story has UI DSL.

### Create / open (prefer UI when available)

```ts
// HTTP or API-shortcut seed is OK for data; open via UI for proof
await alice.openProject(projectId); // or rail / catalog navigation from use-case
await alice.shouldSeeProjectName('Garden');
```

### Proposals

Use-cases: `project-proposals.test.ts` (HTTP + Playwright), `proposed-projects-on-review.test.ts`, Process proposal DSL (`shouldSeeProcessProposal`, `openProcessProposalConfirm`, …).

### Flag notes

| Action | Flag |
| --- | --- |
| `createProject` / `changeProjectStatus` / `confirmProjectProposal` / notes CRUD / import | **api-shortcut-in-playwright** |
| Project page edge / walkthrough framing | ui-or-shared in dedicated stories |

UI proof requires the story’s Playwright UI steps (sheets, rail, project page), not only the shortcut methods.

Use-cases: `creating-and-viewing-projects`, `project-status`, `project-next-action`, `project-notes`, `project-import`, `project-history`, `putting-tasks-in-projects`, `web-project-page-edge`, …

pr-artifacts: `135-tasks-in-projects`, `136-project-status`, `137-project-page`, `138-project-history`, `139-project-import`, `147-project-notes`, `148-bot-proposals`, `149-obsidian-notes`, `proposed-projects`.

## Gotchas

- **Extension and passkey management are out of scope.**
- Most project mutations in the Playwright actor are **API shortcuts** — do not treat a green HTTP assert as UI verification.
- `proposed` / `declined` are not valid `changeProjectStatus` targets; use confirm / decline / restore.
- Bots cannot move projects to `done` or reopen (see property + model tests).
