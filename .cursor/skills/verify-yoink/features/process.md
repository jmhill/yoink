# Process

Process turns one inbox capture into a task (or project) and removes it from Inbox. From Inbox, **Promote** opens a thin sheet (title + optional list). The Process screen walks captures one at a time with richer actions.

## Sub-features

- promote-sheet: Inbox → Promote → title + list (default Unlisted) → confirm / cancel.
- process-one-at-a-time: Process destination shows the current capture card; undo / what’s next.
- process-to-task: create task from capture (title, due, list, project).
- process-to-project: create or attach project from capture (UI on Process; HTTP DSL unsupported in Playwright).
- proposal-on-process: bot project proposals appear on Process for confirm / turn down.

## How to get to it (user POV)

| Entry point | How |
| --- | --- |
| Web — Promote | Inbox capture actions → **Promote**. |
| Web — Process rail | Desktop rail **Process**; phone bottom tab **Process**. |
| API | `processCaptureToTask` / `processCaptureToProject` on HTTP driver. |
| Extension / admin | Not primary process UIs. |

## Driving it with verify-yoink

**Preconditions:** at least one inbox capture (seed with UI quick-add or plain `createCapture` without metadata). Playwright driver.

### Promote (UI)

```ts
await alice.createCapture({ content: 'Buy oat milk' }); // plain → UI quick-add
await alice.openRailCapture();
await alice.openPromoteSheet('Buy oat milk');
await alice.shouldSeePromoteSheet();
await alice.shouldSeePromoteTitlePrefill('Buy oat milk');
const task = await alice.confirmPromoteUnlisted();
await alice.shouldNotSeeCaptureOnCurrentPane('Buy oat milk');
await alice.openRailUnlisted();
await alice.shouldSeeOpenTasksInOrder(['Buy oat milk']);
```

Cancel path: `cancelPromoteSheet()` → capture stays on Inbox.

### Process screen (UI)

Use-case: `process-one-at-a-time.test.ts` — `openRailProcess` / mobile Process tab, `shouldSeeProcessReady`, `shouldSeeProcessCurrent`, promote / project sheet DSL on that surface.

### HTTP-only DSL (not UI proof)

| Action | Flag |
| --- | --- |
| `processCaptureToTask` | **unsupported-in-playwright** |
| `processCaptureToProject` | **unsupported-in-playwright** |

Use `usingDrivers(['http'])` stories in `processing-captures.test.ts` for API laws only.

## Gotchas

- **Extension and passkey management are out of scope.**
- Never claim Playwright verified `processCaptureToTask` — it throws `UnsupportedOperationError`; use Promote / Process UI.
- Suggested list / old centered Create Task dialog are retired; expect a **sheet**.
- Seeding captures via API shortcut is fine for setup; the **promote/process click** must still be UI.
