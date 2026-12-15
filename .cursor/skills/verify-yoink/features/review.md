# Review

Review is the weekly attention surface: projects that need a next action, waiting groups, and proposed projects. **Done** is the finished-week list beside it.

## Sub-features

- attention-sections: Review groups (e.g. no next action, waiting, proposed).
- set-next-action-from-review: sheet to set next action without leaving Review.
- change-status-from-review: waiting / other status sheets.
- proposed-on-review: bot proposals visible on Review.
- done-list: finished tasks for the week view.

## How to get to it (user POV)

| Entry point | How |
| --- | --- |
| Web — Review rail | Desktop rail **Review**; phone navigation to Review. |
| Web — Done | Done destination / week list from Review chrome. |
| API | `GET` review / done queries (HTTP driver stories). |
| Extension / admin | Not Review entry points. |

## Driving it with verify-yoink

**Preconditions:** seed projects/tasks (API shortcuts OK for setup), then open Review via UI.

```ts
await alice.openReview();
await alice.shouldSeeReviewSection('waiting'); // section keys per use-case
await alice.saveWalkthroughScreenshot({ story: '145-review-attention', step: 'review_sections' });
```

Done list:

```ts
await alice.openDone(); // or navigation from Review per DSL
await alice.shouldSeeDoneList(/* … */);
```

### Flag notes

| Action | Flag |
| --- | --- |
| `listReview` / `listDone` / `backdateReviewProject` / `finishTaskAt` | **api-shortcut-in-playwright** |
| `openReview` + section / sheet DSL | ui-or-shared |

Use-cases: `review-attention`, `review-done-list`, `proposed-projects-on-review`.

pr-artifacts: `145-review-attention`, `146-review-done-list`, `proposed-projects`.

## Gotchas

- **Extension and passkey management are out of scope.**
- `listReview` / `listDone` via `page.request` are not UI proof — use `openReview` and visible section assertions.
- Waiting groups need `waitingOn` (and usually `waitingSince`) when changing status to waiting.
- Backdating review / finishTaskAt exist for deterministic fixtures — not user-facing chrome.
