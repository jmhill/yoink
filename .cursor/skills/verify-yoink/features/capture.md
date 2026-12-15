# Capture

Inbox is the home for quick notes: type or share text into Capture, then triage (snooze, trash, promote). Captures sit on the warm Inbox pane (Inbox / Snoozed / Trash tabs), not on the task board.

## Sub-features

- quick-add: on-pane capture field (mobile always; desktop on Inbox).
- desktop-shortcut: ⌘K / Ctrl+K focuses or opens quick capture from elsewhere on desktop.
- inbox-pane-tabs: Inbox / Snoozed / Trash on the capture surface.
- snooze-unsnooze: park a capture until a time; return it to Inbox.
- trash-restore-empty: trash, restore, empty trash.
- linkify: http(s) URLs in capture content are clickable on Inbox / Snoozed / Trash.
- share-target: web share / share URL landing creates a capture (phone share).
- offline: offline handling on the web client (Playwright-only stories).

## How to get to it (user POV)

| Entry point | How |
| --- | --- |
| Web — Capture rail | Desktop: rail **Capture**. Phone: bottom tab **Capture** / Inbox. |
| Web — quick field | Type in the Inbox quick-add field and submit. |
| Web — desktop shortcut | From any signed-in screen on md+, press ⌘K / Ctrl+K, type, submit. |
| Phone share | System share sheet → Yoink PWA / share route (`shareContent` in tests). |
| Extension | Browser extension posts captures with `sourceApp` / `sourceUrl` metadata. |
| API / bots | `POST` capture via public/extension API (token). |
| Admin | Not an inbox entry point. |

## Driving it with verify-yoink

**Preconditions:** launched SUT (`helpers/launch.sh`), `YOINK_ACCEPTANCE_DRIVERS=playwright`, actor from `ctx.createActor(...)`.

### Proven UI recipe (starter proof)

Real desktop path — do **not** use `createCapture` for this proof (that method is mixed: UI for plain text, `page.request` when `sourceUrl` / `sourceApp` / multiline).

```ts
await alice.useDesktopViewport();
await alice.openRailCapture();
await alice.shouldSeeQuickAddCapture();
await alice.pressQuickCaptureShortcut();
await alice.shouldHaveQuickCaptureFocused();
await alice.submitFocusedQuickCapture('Verify capture proof note');
await alice.shouldSeeCaptureOnCurrentPane('Verify capture proof note');
await alice.saveWalkthroughScreenshot({ story: 'verify-capture', step: 'inbox_with_note' });
await alice.saveAccessibilitySnapshot({ story: 'verify-capture', step: 'inbox_with_note' });
```

Expect: capture visible on Inbox; evidence under `docs/pr-artifacts/verify-capture/`.

Run: `./.cursor/skills/verify-yoink/helpers/prove-capture.sh`

### Related DSL (flags from generated index)

| Action | Flag | Notes |
| --- | --- | --- |
| `pressQuickCaptureShortcut` / `submitFocusedQuickCapture` | ui-or-shared | Preferred UI create path |
| `createCapture` | mixed-ui-and-api-shortcut | UI quick-add **or** `page.request` for metadata/multiline |
| `listCaptures` / `getCapture` / `openRailCapture` | ui-or-shared | Inbox navigation + list |
| `snoozeCapture` / `trashCapture` / `restoreCapture` | ui-or-shared (check driver) | Prefer pane actions when proving UI |
| `shareContent` | ui-or-shared | Share-target journey |

Use-cases: `capturing-notes`, `desktop-quick-capture-shortcut`, `inbox-pane-tabs`, `inbox-triage-surface`, `snoozing-captures`, `deleting-captures`, `sharing`, `capture-content-linkify`, `offline-handling`, `web-inbox-edge`, …

## Gotchas

- **Extension and passkey management are out of scope** for this starter map; do not mark them verified.
- Phone system share sheet and Chrome extension are **unverified** in Playwright as OS/native entry points; `sharing.test.ts` covers the web share route only.
- `createCapture` with `sourceUrl` / `sourceApp` / newlines is an **API shortcut** in Playwright — never cite it as web UI proof.
- Empty content is rejected in UI (ValidationError); do not weaken that check.
- Offline and PWA update stories are separate from the basic create path.
