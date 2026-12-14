# Needs Justin job summary

Text written by `projections/needs-justin/summary.mjs`. The Projections workflow appends that markdown to the job summary and does not post a comment.

## This pull request

Overview comparison of `b21b080c...HEAD` with the head definition. No database, route, or boundary-import change, so the summary is the no-flag line.

```markdown
## Needs Justin

This pull request does not need Justin.
```

## A column was added

Fixture comparison.

```markdown
## Needs Justin

This pull request needs Justin.

- Needs Justin: column `time_zone` was added on table `organizations`. Open the Data model view: `projections compare main...HEAD -p data-model --trust`.
```

## A route was removed

Fixture comparison of removing `GET /api/captures`.

```markdown
## Needs Justin

This pull request needs Justin.

- Needs Justin: route `GET /api/captures` was removed. Open the HTTP routes view: `projections compare main...HEAD -p http-routes --trust`.
```

## A domain file imports an adapter

The comparator sentence for that case, formatted by the same script.

```markdown
## Needs Justin

This pull request needs Justin.

- Needs Justin: `apps/api/src/access/domain/email.ts` imports `../infrastructure/sqlite-user-store.js`. Open the Module boundaries view: `projections compare main...HEAD -p module-boundaries --trust`.
```

## No flag

The same extraction on both sides.

```markdown
## Needs Justin

This pull request does not need Justin.
```
