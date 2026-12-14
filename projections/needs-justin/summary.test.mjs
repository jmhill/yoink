import assert from 'node:assert/strict'
import test from 'node:test'
import { needsJustinSummary, needsJustinUnread } from './summary.mjs'

const range = 'main...HEAD'

test('a column reason names the data model command', () => {
  const text = needsJustinSummary({
    comparison: {
      changes: [
        {
          summary:
            'Needs Justin: column `time_zone` was added on table `organizations`. Open the Data model view.',
        },
      ],
    },
  }, range)
  assert.match(text, /This pull request needs Justin\./)
  assert.match(
    text,
    /Open the Data model view: `projections compare main\.\.\.HEAD -p data-model --trust`\./,
  )
})

test('a route reason names the HTTP routes command', () => {
  const text = needsJustinSummary({
    changes: [
      {
        summary: 'Needs Justin: route `GET /api/v1/captures` was removed. Open the HTTP routes view.',
      },
    ],
  }, range)
  assert.match(
    text,
    /Open the HTTP routes view: `projections compare main\.\.\.HEAD -p http-routes --trust`\./,
  )
})

test('a boundary import names the module boundaries command', () => {
  const text = needsJustinSummary({
    comparison: {
      changes: [
        {
          summary:
            'Needs Justin: `apps/api/src/access/domain/email.ts` imports `../infrastructure/sqlite-user-store.js`. Open the Module boundaries view.',
        },
        { summary: null },
      ],
    },
  }, range)
  assert.match(
    text,
    /Open the Module boundaries view: `projections compare main\.\.\.HEAD -p module-boundaries --trust`\./,
  )
  assert.equal(text.match(/^- /gm)?.length, 1)
})

test('no needs-Justin summary is a no-flag line', () => {
  const text = needsJustinSummary({ comparison: { changes: [{ summary: null }] } }, range)
  assert.equal(text, '## Needs Justin\n\nThis pull request does not need Justin.\n')
})

test('an unreadable comparison has its own line', () => {
  assert.match(needsJustinUnread(), /could not be read/)
})
