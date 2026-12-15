# Lists and tasks

Named lists and smart views (Today, Upcoming, My tasks, Unlisted, Work) are how open work is organized. The rail / Tasks drawer is the navigation spine; completing and reordering happen on pile screens.

## Sub-features

- named-lists: create, rename, delete (rail overflow / All leftovers retired).
- pile-screens: open a named list or Unlisted; add-task lands on that pile.
- smart-views: Today, Upcoming, Mine — grouped by list; no reorder on smart views.
- work-screen: Now / Due sections for next actions and due tasks.
- reorder: one-pile drag (and multi-slot) on named list / Unlisted.
- complete: large complete control; mobile swipe-to-complete.
- task-edit: explicit Edit control on rows (not title tap).

## How to get to it (user POV)

| Entry point | How |
| --- | --- |
| Web — rail / Tasks | Desktop sidebar sections; phone Tasks tab + drawer. |
| Web — Work | Rail **Work**. |
| Web — New list | Rail **New list** / create-from-pile flows. |
| API | Task/list CRUD and work queries on HTTP / public API. |
| Bots | Agents can create tasks / lists within membership rules; cannot capture. |

## Driving it with verify-yoink

**Preconditions:** Playwright for UI; HTTP for API-only task filters.

### Named list + add task (UI sketch)

```ts
const list = await alice.createNamedListFromRail('Groceries');
await alice.openRailNamedList('Groceries');
await alice.shouldBeOnAllNamedPile(list.id);
// add via on-pile field / DSL createTask when UI path is available
await alice.shouldSeeOpenTasksInOrder(/* … */);
```

### Work / Today

```ts
await alice.openWork(); // or openToday / openUpcoming / openMine
await alice.shouldSeeTaskSurface();
```

### Flag notes (see generated index)

| Action | Flag |
| --- | --- |
| `createNamedList` | mixed-ui-and-api-shortcut |
| `createNamedListFromRail` | ui-or-shared (prefer for UI) |
| `createTask` | mixed-ui-and-api-shortcut |
| `listTasks` | **unsupported-in-playwright** — use pile / filter screens |
| `completeTask` | api-shortcut-in-playwright — prefer row complete / swipe UI |
| `listNowNextActions` / `listWorkLists` | api-shortcut-in-playwright |

Use-cases: `creating-named-lists`, `viewing-named-lists`, `ordering-tasks-in-a-list`, `work-screen-now`, `swipe-to-complete-task`, `drag-to-reorder-one-pile`, `web-tasks-lists-edge`, `web-work-edge`, …

## Gotchas

- **Extension and passkey management are out of scope.**
- `listTasks` throws on Playwright — drive visible piles instead.
- All-as-destination is retired; old All URLs redirect — see `retire-all-destination` / `lists-nav-dies`.
- Reorder only on single-pile named list / Unlisted, not on smart-view grouped modes.
