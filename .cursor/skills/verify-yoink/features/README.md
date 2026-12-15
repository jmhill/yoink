# Yoink feature map

Behavior-level inventory for agents verifying Yoink. Open one feature file for the change under test. Humans use this as the regression checklist.

Layout follows Lauren Tan’s verification-skill / feature-map pattern (see `poteto/verification-skill-example`).

## Baseline preconditions

- Docker SUT from `scripts/e2e-test.sh` / `helpers/launch.sh` (`TEST_BASE_URL=http://localhost:3333`, admin password `test-admin-password`).
- Run `doctor` before driving when anything looks off.
- Prefer Playwright DSL methods over raw selectors; prefer ARIA / `data-*` over classes.
- Every recipe that claims UI verification must use the **real UI path**. An entry point skipped is **unverified**, never “verified via HTTP”.
- UI proof: accessibility snapshot (`.aria.yml`) + screenshot (`.png`) under `docs/pr-artifacts/<story>/`.

## Proof and skip reporting

- Exercise every reachable entry point the feature file lists for the change under test (success / cancel / error / empty / persistence as applicable).
- When a path is unreachable (OS share sheet, extension, passkeys), name it in Gotchas and cover the closest real path that remains.
- API shortcuts inside the Playwright actor (`page.request`) seed data or cover HTTP-only surfaces — they do not replace a UI recipe.

## Full sweep

Walk top to bottom: capture → process → lists-and-tasks → projects → review. Regenerate the index after DSL or use-case churn:

```bash
node tools/feature-map/generate-index.mjs
```

## Starter features

- [capture](capture.md): Inbox capture — create, list, snooze, trash, share, quick-add.
- [process](process.md): Promote / Process — capture → task or project.
- [lists-and-tasks](lists-and-tasks.md): Named lists, smart views, Work, reorder, complete.
- [projects](projects.md): Projects, proposals, next actions, notes, import.
- [review](review.md): Review attention + Done week.

## Entry contract

Every feature file uses the same four H2s:

1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with verify-yoink`
4. `Gotchas`

<!-- BEGIN GENERATED FEATURE INDEX -->

_Generated 2026-12-15T08:16:27.686Z by `node tools/feature-map/generate-index.mjs`. Do not edit between markers — regenerate._

Counts: 315 DSL actions, 292 checks, 103 use-case files, 45 Playwright `page.request` shortcuts, 5 mixed UI+API methods, 39 PLAN Goal lines, 28 pr-artifact folders.

### Capture

- Map file: [capture.md](capture.md) — Inbox capture: create, list, snooze, trash, share, quick-add.
- Use-cases (12):
  - `capture-content-linkify` [playwright+http] — Capture content linkify []
  - `capture-snippet-density` [playwright+http] — Dense capture snippets []
  - `capturing-notes` [http+playwright] — Capturing notes []
  - `deleting-captures` [http+playwright] — Deleting captures []
  - `desktop-quick-capture-shortcut` [playwright+http] — Desktop quick-capture shortcut []
  - `inbox-pane-tabs` [playwright+http] — Inbox pane tabs []
  - `inbox-triage-surface` [playwright+http] — Inbox triage surface []
  - `offline-handling` [playwright] — Offline handling []
  - `sharing` [playwright] — Sharing content []
  - `snoozing-captures` [http+playwright] — Snoozing captures []
  - `verify-capture-proof` [playwright] — verify-yoink capture proof []
  - `web-inbox-edge` [playwright] — Web Inbox edge []
- DSL actions (flagged):
  - `awaitLiveInboxCaptures` — **ui-or-shared**
  - `createCapture` — **mixed-ui-and-api-shortcut**
  - `deleteCapture` — **ui-or-shared**
  - `emptyTrash` — **ui-or-shared**
  - `getCapture` — **ui-or-shared**
  - `listCaptures` — **ui-or-shared**
  - `listSnoozedCaptures` — **ui-or-shared**
  - `listTrashedCaptures` — **ui-or-shared**
  - `openCaptureContentLink` — **ui-or-shared**
  - `openInboxPaneTab` — **ui-or-shared**
  - `openRailCapture` — **ui-or-shared**
  - `pressQuickCaptureShortcut` — **ui-or-shared**
  - `restoreCapture` — **ui-or-shared**
  - `shareContent` — **ui-or-shared**
  - `snoozeCapture` — **ui-or-shared**
  - `snoozeCaptureOnCurrentPane` — **ui-or-shared**
  - `submitFocusedQuickCapture` — **ui-or-shared**
  - `trashCapture` — **ui-or-shared**
  - `trashCaptureBySwipe` — **ui-or-shared**
  - `trashCaptureOnCurrentPane` — **ui-or-shared**
  - `unsnoozeCapture` — **ui-or-shared**
  - `updateCapture` — **ui-or-shared**
- PLAN Goal lines (5):
  - Yoink UI story 1: single rail + direct list screens - Complete ✓: A member can move among Inbox, smart views, named lists, and Unlisted from one rail. Named list and Unlisted are direct screens. All remains the working fallback for create/delete.
  - Yoink UI story 4: Inbox pane with Snoozed and Trash tabs - Complete ✓: The Inbox rail destination is a capture pane. Inbox is the home tab; Snoozed and Trash sit beside it. Not a list of tasks.
  - Yoink UI story 5: Promote sheet with optional list - Complete ✓: From Inbox, Promote opens a thin sheet: title plus optional list, default Unlisted. The capture leaves Inbox after confirm; the new task is created as today.
  - Yoink UI story 8: mobile rail inside Tasks - Complete ✓: On a phone, the approved flat rail lives inside the Tasks tab. Bottom tabs stay Inbox | Tasks. Desktop rail does not change.
  - Yoink UI story 14: linkify http(s) URLs in capture content - Complete ✓: A capture that contains an `http://` or `https://` URL — as the whole body, or inside a note — is clickable on Inbox, Snoozed, and Trash.
- pr-artifacts: [verify-capture](../../../../docs/pr-artifacts/verify-capture/)

### Process

- Map file: [process.md](process.md) — Turn inbox captures into tasks or projects (Promote / Process).
- Use-cases (3):
  - `process-one-at-a-time` [playwright+http] — Process, one capture at a time []
  - `processing-captures` [http] — Processing captures to tasks []
  - `promote-sheet` [playwright+http] — Promote sheet []
- DSL actions (flagged):
  - `cancelPromoteSheet` — **ui-or-shared**
  - `confirmPromoteOnList` — **ui-or-shared**
  - `confirmPromoteOnListAndProject` — **ui-or-shared**
  - `confirmPromoteOnProject` — **ui-or-shared**
  - `confirmPromoteUnlisted` — **ui-or-shared**
  - `openPromoteProjectPicker` — **ui-or-shared**
  - `openPromoteSheet` — **ui-or-shared**
  - `processCaptureToProject` — **unsupported-in-playwright**
  - `processCaptureToTask` — **unsupported-in-playwright**
- pr-artifacts: [143-process-one-at-a-time](../../../../docs/pr-artifacts/143-process-one-at-a-time/)

### Lists and tasks

- Map file: [lists-and-tasks.md](lists-and-tasks.md) — Named lists, smart views, Work, reorder, complete.
- Use-cases (48):
  - `adding-new-task-to-list` [http+playwright] — Adding a new task to a list directly []
  - `adding-task-to-list` [http+playwright] — Adding an existing task to a list []
  - `all-has-two-modes` [playwright] — All has two modes []
  - `creating-named-list-from-all` [playwright] — Creating a named list from All []
  - `creating-named-lists` [http+playwright] — Creating named lists []
  - `deleting-named-list-from-all` [playwright] — Deleting a named list from All []
  - `deleting-named-list-from-rail` [playwright+http] — Deleting a named list from the rail []
  - `deleting-named-lists` [http+playwright] — Deleting named lists []
  - `desktop-sidebar-alignment` [playwright+http] — Desktop sidebar alignment []
  - `desktop-sidebar-sections` [playwright+http] — Desktop sidebar sections []
  - `drag-to-reorder-one-pile` [playwright+http] — One-pile drag to reorder []
  - `four-tabs-on-phone` [playwright+http] — Four tabs on phone []
  - `inbox-mode-rail-separation` [playwright+http] — Inbox mode rail separation []
  - `list-add-keeps-focus` [playwright] — List add field keeps focus on  []
  - `list-is-the-pile-on-add-task` [playwright+http] — List is the pile on add-task []
  - `listing-complete-piles` [http+playwright] — Listing complete piles []
  - `lists-nav-dies` [playwright] — Lists nav dies []
  - `live-out-of-band-updates` [playwright] — Live out-of-band updates []
  - `managing-tasks` [http] — Managing tasks []
  - `mine-leftovers` [playwright] — Mine leftovers []
  - `mine-uses-all-two-mode-picker` [playwright] — Mine is the assigned-to-me smart view []
  - `mobile-rail-inside-tasks` [playwright+http] — Mobile Tasks rail drawer []
  - `multi-slot-drag-one-pile` [playwright+http] — One-pile multi-slot drag []
  - `named-list-overflow-above-drawer` [playwright+http] — Named-list overflow above the mobile drawer []
  - `named-list-overflow-desktop-sidebar` [playwright+http] — Named-list overflow on the desktop sidebar []
  - `named-list-rail-label-wrap` [playwright+http] — Named-list rail labels wrap []
  - `ordering-tasks-in-a-list` [http+playwright] — Ordering tasks in a list []
  - `ordering-unlisted-tasks` [http+playwright] — Ordering unlisted tasks []
  - `renaming-named-lists` [http+playwright] — Renaming named lists []
  - `reorder-mode-drop-feedback` [playwright+http] — Reorder mode and drop-slot feedback []
  - `retire-all-destination` [playwright+http] — Retire All []
  - `sidebar-count-while-saving` [playwright] — Sidebar count matches the list while saves run on  []
  - `single-rail-and-direct-list-screens` [playwright] — Single rail and direct list screens []
  - `swipe-to-complete-task` [playwright+http] — Mobile swipe to complete []
  - `taking-task-off-list` [http+playwright] — Taking a task off a list []
  - `task-change-history` [http+playwright] — Task change history API []
  - `task-place-headings` [playwright+http] — You-are-here headings []
  - `task-row-complete-control` [playwright+http] — Task row complete control []
  - `task-row-explicit-edit` [playwright+http] — Task row tap-to-edit []
  - `task-row-hybrid-chrome` [playwright+http] — Task row tap-to-edit chrome []
  - `task-row-no-pin` [playwright+http] — Task row without pin chrome []
  - `task-row-title-alignment` [playwright+http] — Task row title-line alignment []
  - `today-and-upcoming-group-by-list` [playwright] — Today and Upcoming group by list []
  - `viewing-named-lists` [http+playwright] — Viewing named lists []
  - `web-tasks-lists-edge` [playwright] — Web tasks and lists edge []
  - `web-work-edge` [playwright] — Web work edge []
  - `work-due-first` [playwright] — Work due group is first []
  - `work-screen-now` [http+playwright] — Work Now API []
- DSL actions (flagged):
  - `addTaskOnCurrentView` — **ui-or-shared**
  - `awaitLiveNamedLists` — **ui-or-shared**
  - `awaitLiveOpenListTasks` — **ui-or-shared**
  - `beginNamedListRenameFromRail` — **ui-or-shared**
  - `cancelNamedListRenameFromRail` — **ui-or-shared**
  - `closeMobileTasksRail` — **ui-or-shared**
  - `closeTaskEdit` — **ui-or-shared**
  - `completeOpenTaskBySwipe` — **ui-or-shared**
  - `completeOpenTaskFromRow` — **ui-or-shared**
  - `completeOpenTaskFromRowAgainstStalePilePoll` — **ui-or-shared**
  - `completeTask` — **api-shortcut-in-playwright**
  - `confirmDoneComplete` — **ui-or-shared**
  - `createNamedList` — **mixed-ui-and-api-shortcut**
  - `createNamedListFromAll` — **ui-or-shared**
  - `createNamedListFromRail` — **ui-or-shared**
  - `createTask` — **ui-or-shared**
  - `deleteNamedList` — **ui-or-shared**
  - `deleteNamedListFromAll` — **ui-or-shared**
  - `deleteNamedListFromRail` — **ui-or-shared**
  - `deleteOpenTaskFromRow` — **ui-or-shared**
  - `deleteTask` — **api-shortcut-in-playwright**
  - `deleteTaskFromEdit` — **ui-or-shared**
  - `dragOpenTaskOnto` — **ui-or-shared**
  - `dragOpenTaskOntoByTouch` — **ui-or-shared**
  - `enterReorderMode` — **ui-or-shared**
  - `exitReorderMode` — **ui-or-shared**
  - `finishTaskAt` — **api-shortcut-in-playwright**
  - `focusAddTaskField` — **ui-or-shared**
  - `focusCreateTaskTitle` — **ui-or-shared**
  - `focusTaskEditTitle` — **ui-or-shared**
  - `getTask` — **api-shortcut-in-playwright**
  - `holdWorkListReads` — **ui-or-shared**
  - `listNamedLists` — **ui-or-shared**
  - `listNowDue` — **ui-or-shared**
  - `listOpenTasksOnList` — **ui-or-shared**
  - `listTaskHistory` — **api-shortcut-in-playwright**
  - `listTasks` — **unsupported-in-playwright**
  - `listUnlistedOpenTasks` — **ui-or-shared**
  - `listWorkLists` — **api-shortcut-in-playwright**
  - `moveOpenTask` — **ui-or-shared**
  - … +35 more (see JSON)
- PLAN Goal lines (29):
  - ADR-001 Migration: Modules, Workflows, and Edges: Move the API to the architecture in [ADR-001](./architecture/adr/001-modules-workflows-edges.md): lifecycle-shaped modules with no storage dependencies between them, workflows and policies for cross-module rules, a unit of work for atomic changes, history as the event sink, and one HTTP edge per client plus a versioned public API.
  - Named lists: View my named lists - Complete ✓: A member can open the board and see this organization’s named lists — or the empty lists view if there are none.
  - Named lists: Create a new named list - Complete ✓: A member (including an agent) can create a named list. After create, it appears in the existing Lists view.
  - Named lists: Add an existing task to a list - Complete ✓: A member can put an existing open task onto a named list. Afterward it shows as on that list.
  - Named lists: Add a new task to a list directly - Complete ✓: A member can create a new task already on a named list. After create it shows on that list.
  - Named lists: Take a task off a list - Complete ✓: A member can take an open task off a named list. Afterward it is unlisted.
  - Named lists: Delete an empty named list - Complete ✓: A member can delete a named list that has no open tasks. Afterward it is gone from the Lists view, and its name can be reused.
  - Named lists: Order tasks in a list - Complete ✓: A member can see the open tasks on a named list in an order, and change that order.
  - Named lists: Order unlisted tasks - Complete ✓: A member can see the open tasks that are not on a named list, in an order, and change that order.
  - All has two modes - Complete ✓: On the Tasks All view, a member can switch between (1) every pile at once, grouped by list, no reorder, and (2) one pile (a named list, or unlisted), where they can change that pile’s open order.
  - Create a named list from All - Complete ✓: On Tasks All, a member can create a new named list from the pile dropdown. They don’t have to go to the Lists page.
  - Delete a named list from All - Complete ✓: On Tasks All, when a member is looking at one named list, they can delete that list. They cannot delete from the grouped overview or from Unlisted.
  - … +17 more
- pr-artifacts: [141-four-tabs-phone](../../../../docs/pr-artifacts/141-four-tabs-phone/), [144-work-screen](../../../../docs/pr-artifacts/144-work-screen/), [adr-001-work](../../../../docs/pr-artifacts/adr-001-work/), [list-add-focus](../../../../docs/pr-artifacts/list-add-focus/), [sidebar-count-while-saving](../../../../docs/pr-artifacts/sidebar-count-while-saving/), [sidebar-desktop](../../../../docs/pr-artifacts/sidebar-desktop/), [work-due-first](../../../../docs/pr-artifacts/work-due-first/)

### Projects

- Map file: [projects.md](projects.md) — Projects, proposals, next actions, notes, import.
- Use-cases (11):
  - `creating-and-viewing-projects` [http+playwright] — Creating and viewing projects []
  - `obsidian-notes-mirror` [http+playwright] — Obsidian notes mirror []
  - `organizing-work` [http+playwright] — Organizing work []
  - `project-history` [http+playwright] — Project history []
  - `project-import` [http+playwright] — Project import []
  - `project-next-action` [http+playwright] — Project next action []
  - `project-notes` [http+playwright] — Project notes []
  - `project-proposals` [http+playwright] — Bots propose projects API []
  - `project-status` [http+playwright] — Project status []
  - `putting-tasks-in-projects` [http+playwright] — Putting tasks in a project []
  - `web-project-page-edge` [playwright] — Web project page edge []
- DSL actions (flagged):
  - `addNoteOnProject` — **ui-or-shared**
  - `addNotebookPageWithEnter` — **ui-or-shared**
  - `applyProjectImport` — **api-shortcut-in-playwright**
  - `awaitLiveNowNextActions` — **ui-or-shared**
  - `cancelOpenNote` — **ui-or-shared**
  - `cancelProcessProjectSheet` — **ui-or-shared**
  - `changeProjectStatus` — **api-shortcut-in-playwright**
  - `clearTaskProjectFromEdit` — **ui-or-shared**
  - `clickProjectHistoryMore` — **ui-or-shared**
  - `completeNextActionFromPage` — **ui-or-shared**
  - `confirmProcessProject` — **ui-or-shared**
  - `confirmProcessProposal` — **ui-or-shared**
  - `confirmProjectProposal` — **api-shortcut-in-playwright**
  - `createNextActionFromPicker` — **ui-or-shared**
  - `createNote` — **api-shortcut-in-playwright**
  - `createProject` — **api-shortcut-in-playwright**
  - `createProjectFromRail` — **ui-or-shared**
  - `declineProjectProposal` — **api-shortcut-in-playwright**
  - `deleteNote` — **api-shortcut-in-playwright**
  - `deleteOpenNote` — **ui-or-shared**
  - `discardNoteChanges` — **ui-or-shared**
  - `discardProjectImport` — **api-shortcut-in-playwright**
  - `dismissNextActionPicker` — **ui-or-shared**
  - `dismissProjectEditDialog` — **ui-or-shared**
  - `editOpenNote` — **ui-or-shared**
  - `editProjectName` — **ui-or-shared**
  - `editProjectObjective` — **ui-or-shared**
  - `expandAllProjects` — **ui-or-shared**
  - `expandProjectFinished` — **ui-or-shared**
  - `expandProjectHistory` — **ui-or-shared**
  - `fillConfirmProposal` — **ui-or-shared**
  - `fillProcessProject` — **ui-or-shared**
  - `getNote` — **api-shortcut-in-playwright**
  - `getProject` — **api-shortcut-in-playwright**
  - `getProjectImport` — **api-shortcut-in-playwright**
  - `goToAllProjects` — **ui-or-shared**
  - `goToProject` — **ui-or-shared**
  - `importNoteFromObsidian` — **api-shortcut-in-playwright**
  - `keepEditingNote` — **ui-or-shared**
  - `listFinishedTasksOnProject` — **api-shortcut-in-playwright**
  - … +38 more (see JSON)
- PLAN Goal lines (1):
  - Phase 9: Folders + Notes (Post-Launch): Vision Phase B - add organizational structure and reference material
- pr-artifacts: [135-tasks-in-projects](../../../../docs/pr-artifacts/135-tasks-in-projects/), [136-project-status](../../../../docs/pr-artifacts/136-project-status/), [137-project-page](../../../../docs/pr-artifacts/137-project-page/), [138-project-history](../../../../docs/pr-artifacts/138-project-history/), [139-project-import](../../../../docs/pr-artifacts/139-project-import/), [147-project-notes](../../../../docs/pr-artifacts/147-project-notes/), [148-bot-proposals](../../../../docs/pr-artifacts/148-bot-proposals/), [149-obsidian-notes](../../../../docs/pr-artifacts/149-obsidian-notes/), [projections](../../../../docs/pr-artifacts/projections/), [proposed-projects](../../../../docs/pr-artifacts/proposed-projects/)

### Review

- Map file: [review.md](review.md) — Review attention groups and the Done week list.
- Use-cases (3):
  - `proposed-projects-on-review` [playwright+http] — Proposed projects on Review []
  - `review-attention` [http+playwright] — Review API []
  - `review-done-list` [http+playwright] — Done list API []
- DSL actions (flagged):
  - `applyImportOnPreview` — **ui-or-shared**
  - `backdateReviewProject` — **api-shortcut-in-playwright**
  - `changeReviewStatusToWaiting` — **ui-or-shared**
  - `createProjectFromReview` — **ui-or-shared**
  - `discardImportOnPreview` — **ui-or-shared**
  - `expandImportPreviewProject` — **ui-or-shared**
  - `goToImportPreview` — **ui-or-shared**
  - `listDone` — **ui-or-shared**
  - `listReview` — **ui-or-shared**
  - `openRailReview` — **ui-or-shared**
  - `openReview` — **ui-or-shared**
  - `openReviewChangeStatus` — **ui-or-shared**
  - `openReviewProposal` — **ui-or-shared**
  - `openReviewProposalConfirm` — **ui-or-shared**
  - `openReviewSetNextAction` — **ui-or-shared**
  - `reviewPendingImport` — **ui-or-shared**
  - `scrollImportPreviewProject` — **ui-or-shared**
  - `scrollReviewWaitingIntoView` — **ui-or-shared**
  - `setReviewNextAction` — **ui-or-shared**
  - `toggleNotePreview` — **ui-or-shared**
  - `turnDownReviewProposal` — **ui-or-shared**
  - `undoReviewNextActionFromToast` — **ui-or-shared**
- pr-artifacts: [145-review-attention](../../../../docs/pr-artifacts/145-review-attention/), [146-review-done-list](../../../../docs/pr-artifacts/146-review-done-list/)

### Out of scope for the starter map

Grouped here from use-case file names / describe titles (26 files). Extension and passkey management stay Gotchas on each feature file.

- `agent-identity` [http+playwright]
- `authenticating-with-passkeys` [http]
- `authenticating` [http]
- `changing-roles` [playwright+http]
- `invite-lock` [playwright]
- `leaving-organizations` [playwright+http]
- `managing-invitations` [playwright+http]
- `managing-members` [playwright+http]
- `managing-sessions` [playwright]
- `managing-tenants` [http]
- `managing-tokens` [http]
- `no-owner-badge` [http+playwright]
- `org-switcher-header` [playwright+http]
- `owner-handover` [playwright]
- `owner-invites` [http+playwright]
- `passkey-management` [http]
- `pwa-update-cache-headers` [http]
- `reissue-agent-token` [http+playwright]
- `switching-organizations` [playwright+http]
- `system-health` [http+playwright]
- `tenant-isolation` [http]
- `token-list-policy` [http+playwright]
- `token-security` [http]
- `web-auth-edge` [playwright]
- `web-settings-edge` [playwright]
- `workspace-owner` [playwright]

### Known gaps (generated)

- **starterOutOfScope**
  - Browser extension capture (extension edge / sourceApp metadata) — not driven as a verified UI entry point in the starter map.
  - Passkey management and passkey login — Playwright throws UnsupportedOperationError for listPasskeys / registerPasskey / deletePasskey.
  - Most admin surfaces (owner invites, handover, member roles) — listed under out-of-scope use-cases; not in the five starter features.
- **playwrightUnsupported**
  - deletePasskey
  - listPasskeys
  - listTasks
  - pinTask
  - processCaptureToProject
  - processCaptureToTask
  - registerPasskey
  - unpinTask
- **apiShortcutsPreferUiRecipe**
  - changeProjectStatus
  - completeTask
  - createProject
- **processCaptureDsl**
  - processCaptureToTask / processCaptureToProject are UnsupportedOperationError on Playwright — use Promote sheet / Process screen UI DSL instead.
- **createCaptureMixed**
  - createCapture uses UI quick-add for plain content; page.request POST when sourceUrl, sourceApp, or multiline content is set. Recipes that need the real web path must use pressQuickCaptureShortcut + submitFocusedQuickCapture (or pane quick-add), not the metadata API branch.
- **entryPointsUnverified**
  - Phone share target (shareContent) — covered by sharing.test.ts but not by the starter capture proof.
  - Android / iOS share sheet and Chrome extension — no Playwright driver; report as unverified.
  - API / bot createCapture — HTTP driver only; do not claim UI verification from HTTP.
<!-- END GENERATED FEATURE INDEX -->
