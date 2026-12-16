import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { MARKER, projectionsComment } from './comment.mjs'
import { publishComment, reportComment } from './post.mjs'

const range = 'main...HEAD'
const artifact = 'https://github.com/jmhill/yoink/actions/runs/1/artifacts/2'

function entity(id, kind, label, data = {}) {
  return { id, kind, label, data }
}

function document(entities, changes, relationships = []) {
  return {
    before: { extraction: { entities: [], relationships: [] } },
    after: { extraction: { entities, relationships } },
    comparison: { changes },
  }
}

function removed(entityItem, change, extraBefore = []) {
  return {
    before: { extraction: { entities: [entityItem, ...extraBefore], relationships: [] } },
    after: { extraction: { entities: extraBefore, relationships: [] } },
    comparison: { changes: [change] },
  }
}

test('no changes says so, and the marker is present', () => {
  const empty = document([], [])
  const text = projectionsComment({
    overview: empty,
    projections: {
      'data-model': empty,
      'http-routes': empty,
      'module-boundaries': empty,
      'acceptance-vocabulary': empty,
    },
    range,
    artifactUrl: artifact,
  })
  assert.equal(text.startsWith(MARKER), true)
  assert.match(text, /This pull request does not need Justin\./)
  assert.match(text, /<summary>Data model: no changes<\/summary>[\s\S]*no changes/)
  assert.match(text, /<summary>HTTP routes: no changes<\/summary>/)
  assert.match(text, /<summary>Module boundaries: no changes<\/summary>/)
  assert.match(text, /<summary>Acceptance vocabulary: no changes<\/summary>/)
  assert.match(text, /\[Projections artifact\]\(https:\/\/github.com\/jmhill\/yoink\/actions\/runs\/1\/artifacts\/2\)/)
  assert.match(text, /`projections compare main\.\.\.HEAD --trust`/)
  const order = ['## Needs Justin', 'Data model', 'HTTP routes', 'Module boundaries', 'Acceptance vocabulary', 'Projections artifact']
  let at = -1
  for (const part of order) {
    const next = text.indexOf(part)
    assert.ok(next > at, part)
    at = next
  }
})

test('each projection changed, including a sunset note and each needs-Justin line', () => {
  const column = entity('column:organizations/time_zone', 'column', 'time_zone', {
    table: 'table:organizations',
    type: 'TEXT',
  })
  const route = entity('route:GET /api/captures', 'route', 'GET /api/captures', { retiresOn: '2027-03-01' })
  const sunset =
    'Removed `GET /api/captures` before its retirement date of 2027-03-01. The legacy /api alias stays until that sunset (issue #295).'
  const method = entity('method:Actor.login', 'method', 'Actor.login', { role: 'action' })
  const link = {
    id: 'imports:module:access/domain/module:access/infrastructure',
    kind: 'imports',
    from: 'module:access/domain',
    to: 'module:access/infrastructure',
    data: {},
  }
  const text = projectionsComment({
    overview: document([], [
      { summary: 'Needs Justin: column `time_zone` was added on table `organizations`. Open the Data model view.' },
      { summary: 'Needs Justin: route `GET /api/captures` was removed. Open the HTTP routes view.' },
      {
        summary:
          'Needs Justin: `apps/api/src/access/domain/email.ts` imports `../infrastructure/sqlite-user-store.js`. Open the Module boundaries view.',
      },
    ]),
    projections: {
      'data-model': document([column], [
        { id: column.id, status: 'added', collection: 'entities' },
      ]),
      'http-routes': removed(route, {
        id: route.id,
        status: 'removed',
        collection: 'entities',
        summary: sunset,
      }),
      'module-boundaries': document([], [
        { id: link.id, status: 'added', collection: 'relationships' },
      ], [link]),
      'acceptance-vocabulary': document([method], [
        { id: method.id, status: 'added', collection: 'entities' },
      ]),
    },
    range,
    artifactUrl: artifact,
  })
  assert.match(text, /This pull request needs Justin\./)
  assert.match(text, /column `time_zone` was added on table `organizations`/)
  assert.match(text, /route `GET \/api\/captures` was removed/)
  assert.match(text, /email\.ts` imports `/)
  assert.match(text, /<summary>Data model: 1 added<\/summary>/)
  assert.match(text, /- added column `time_zone` on `organizations`/)
  assert.match(text, /<summary>HTTP routes: 1 removed<\/summary>/)
  assert.match(text, /- removed `GET \/api\/captures`\. Removed `GET \/api\/captures` before its retirement date of 2027-03-01/)
  assert.match(text, /issue #295/)
  assert.match(text, /<summary>Module boundaries: 1 new cross-layer import<\/summary>/)
  assert.match(text, /- `access\/domain` imports `access\/infrastructure`/)
  assert.match(text, /<summary>Acceptance vocabulary: 1 added<\/summary>/)
  assert.match(text, /- added method `Actor\.login`/)
  assert.equal(text.startsWith(MARKER), true)
  const artifactPath = fileURLToPath(new URL('../../docs/pr-artifacts/projections-needs-justin/comment-each-flag.md', import.meta.url))
  writeFileSync(artifactPath, text)
})

test('a long list keeps a one-line count and ends with how many were left out', () => {
  const entities = []
  const changes = []
  for (let i = 0; i < 25; i += 1) {
    const id = `column:organizations/col-${String(i).padStart(2, '0')}`
    const label = `col-${String(i).padStart(2, '0')}`
    entities.push(entity(id, 'column', label, { table: 'organizations' }))
    changes.push({ id, status: 'added', collection: 'entities' })
  }
  const empty = document([], [])
  const text = projectionsComment({
    overview: empty,
    projections: {
      'data-model': document(entities, changes),
      'http-routes': empty,
      'module-boundaries': empty,
      'acceptance-vocabulary': empty,
    },
    range,
    listLimit: 20,
  })
  assert.match(text, /<summary>Data model: 25 added<\/summary>/)
  assert.match(text, /- added column `col-00` on `organizations`/)
  assert.match(text, /- added column `col-19` on `organizations`/)
  assert.doesNotMatch(text, /`col-20`/)
  assert.match(text, /- \.\.\.and 5 more/)
  assert.ok(text.length < 65000)
  assert.equal(text.includes(MARKER), true)
})

test('the sticky comment is the bot comment that starts with the marker', () => {
  const comments = [
    { id: 1, user: { type: 'User' }, body: `${MARKER}\npasted by a person` },
    { id: 2, user: { type: 'Bot' }, body: 'hello' },
    { id: 3, user: { type: 'Bot' }, body: `${MARKER}\nprevious` },
  ]
  assert.equal(reportComment(comments)?.id, 3)
})

test('a token that cannot write is skipped', async () => {
  const result = await publishComment({
    body: `${MARKER}\n`,
    repo: 'jmhill/yoink',
    number: 433,
    token: 'token',
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }),
  })
  assert.equal(result.action, 'skipped')
  assert.match(result.message, /cannot write/)
})

test('an existing bot comment is updated in place', async () => {
  const calls = []
  const result = await publishComment({
    body: `${MARKER}\nnext`,
    repo: 'jmhill/yoink',
    number: 433,
    token: 'token',
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method ?? 'GET' })
      if (String(url).includes('/comments?')) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 44, user: { type: 'Bot' }, body: `${MARKER}\nold` }],
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ html_url: 'https://github.com/jmhill/yoink/pull/433#issuecomment-44' }),
      }
    },
  })
  assert.equal(result.action, 'updated')
  assert.equal(result.url, 'https://github.com/jmhill/yoink/pull/433#issuecomment-44')
  assert.equal(calls.at(-1).method, 'PATCH')
  assert.match(calls.at(-1).url, /\/issues\/comments\/44$/)
})
