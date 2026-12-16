// The sticky pull request comment for a Projections run.
//
// The workflow posts this markdown once and updates that comment on later
// pushes. The hidden marker is how the next run finds it. This file only
// formats the comment.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

export const MARKER = '<!-- projections-report -->'

const LIST_LIMIT = 20
const COMMENT_LIMIT = 60000

const SECTIONS = [
  ['data-model', 'Data model', 'schema'],
  ['http-routes', 'HTTP routes', 'routes'],
  ['module-boundaries', 'Module boundaries', 'imports'],
  ['acceptance-vocabulary', 'Acceptance vocabulary', 'vocabulary'],
]

export function projectionsComment({
  overview = null,
  projections = {},
  range = 'main...HEAD',
  artifactUrl = '',
  listLimit = LIST_LIMIT,
} = {}) {
  const parts = [
    MARKER,
    '',
    needsJustinBlock(overview),
    '',
    ...SECTIONS.map(([id, title, kind]) => section(title, kind, projections[id], listLimit)),
    '',
    footer(range, artifactUrl),
    '',
  ]
  return cap(parts.join('\n'))
}

function needsJustinBlock(overview) {
  if (!overview) {
    return [
      '## Needs Justin',
      '',
      'This pull request could not be read for whether it needs Justin.',
    ].join('\n')
  }
  const reasons = changesOf(overview).flatMap((change) => {
    const summary = change?.summary
    return typeof summary === 'string' && summary.startsWith('Needs Justin:') ? [summary] : []
  })
  if (reasons.length === 0) {
    return ['## Needs Justin', '', 'This pull request does not need Justin.'].join('\n')
  }
  const lines = reasons.map((reason) => `- ${reason}`)
  return ['## Needs Justin', '', 'This pull request needs Justin.', '', ...lines].join('\n')
}

function section(title, kind, document, listLimit) {
  if (!document) {
    return details(`${title}: could not be read`, 'This comparison could not be read.')
  }
  const lines = linesFor(kind, document)
  const summary = heading(title, kind, lines)
  if (lines.length === 0) return details(summary, 'no changes')
  const shown = lines.slice(0, listLimit).map((line) => `- ${line.text}`)
  if (lines.length > listLimit) shown.push(`- ...and ${lines.length - listLimit} more`)
  return details(summary, shown.join('\n'))
}

function heading(title, kind, lines) {
  if (lines.length === 0) return `${title}: no changes`
  if (kind === 'imports' && lines.every((line) => line.status === 'added')) {
    const noun = lines.length === 1 ? 'new cross-layer import' : 'new cross-layer imports'
    return `${title}: ${lines.length} ${noun}`
  }
  const counts = { added: 0, removed: 0, changed: 0 }
  for (const line of lines) counts[line.status] += 1
  const parts = ['added', 'removed', 'changed'].flatMap((status) =>
    counts[status] ? [`${counts[status]} ${status}`] : [],
  )
  return `${title}: ${parts.join(', ')}`
}

function details(summary, body) {
  return `<details>\n<summary>${summary}</summary>\n\n${body}\n\n</details>`
}

function linesFor(kind, document) {
  const index = indexOf(document)
  const changes = changesOf(document)
  if (kind === 'schema') return schemaLines(changes, index)
  if (kind === 'routes') return routeLines(changes, index)
  if (kind === 'imports') return importLines(changes, index)
  return vocabularyLines(changes, index)
}

function schemaLines(changes, index) {
  const lines = []
  for (const change of changes) {
    if (change.collection === 'relationships') continue
    const { item, before, after } = sides(change, index)
    const word = schemaWord(item)
    if (!word) continue
    const status = statusOf(change.status)
    const table = tableName(item)
    const label = item.label || item.id
    const where = word === 'table' || !table ? '' : ` on \`${table}\``
    lines.push({ status, text: `${status} ${word} \`${label}\`${where}${briefDiff(before, after)}` })
  }
  return lines
}

function routeLines(changes, index) {
  const lines = []
  for (const change of changes) {
    if (change.collection === 'relationships') continue
    const { item, before, after } = sides(change, index)
    if (item?.kind !== 'route') continue
    const status = statusOf(change.status)
    const label = item.label || item.id
    const note = sunsetNote(change.summary)
    lines.push({ status, text: `${status} \`${label}\`${briefDiff(before, after)}${note}` })
  }
  return lines
}

function importLines(changes, index) {
  const lines = []
  for (const change of changes) {
    if (change.collection !== 'relationships') continue
    const { item } = sides(change, index, true)
    if (item?.kind !== 'imports') continue
    const status = statusOf(change.status)
    const from = layerName(item.from)
    const to = layerName(item.to)
    const verb = status === 'added' ? 'imports' : status === 'removed' ? 'no longer imports' : 'changed import of'
    lines.push({ status, text: `\`${from}\` ${verb} \`${to}\`` })
  }
  return lines
}

function vocabularyLines(changes, index) {
  const lines = []
  for (const change of changes) {
    if (change.collection === 'relationships') continue
    const { item } = sides(change, index)
    if (!item) continue
    const status = statusOf(change.status)
    const kind = item.kind === 'use-case' ? 'use case' : item.kind || 'item'
    lines.push({ status, text: `${status} ${kind} \`${item.label || item.id}\`` })
  }
  if (lines.length > 0) return lines
  for (const change of changes) {
    if (change.collection !== 'relationships') continue
    const { item } = sides(change, index, true)
    if (!item) continue
    const status = statusOf(change.status)
    lines.push({ status, text: `${status} ${item.kind} \`${layerName(item.from)}\` → \`${layerName(item.to)}\`` })
  }
  return lines
}

function sunsetNote(summary) {
  if (typeof summary !== 'string' || !/sunset|retirement/i.test(summary)) return ''
  return `. ${summary}`
}

function schemaWord(entity) {
  if (!entity) return null
  if (entity.kind === 'table') return 'table'
  if (entity.kind === 'column') return 'column'
  if (entity.kind !== 'constraint') return null
  const type = entity.data?.type
  if (type === 'index' || type === 'unique') return 'index'
  if (type === 'foreign-key') return 'foreign key'
  if (type === 'primary-key') return 'primary key'
  return null
}

function tableName(entity) {
  const table = entity?.data?.table
  if (typeof table !== 'string' || table.length === 0) return null
  return table.startsWith('table:') ? table.slice('table:'.length) : table
}

function briefDiff(before, after) {
  if (!before?.data || !after?.data) return ''
  const keys = ['type', 'nullable', 'onDelete', 'onUpdate', 'signature']
  const bits = []
  for (const key of keys) {
    if (JSON.stringify(before.data[key]) === JSON.stringify(after.data[key])) continue
    if (before.data[key] === undefined && after.data[key] === undefined) continue
    bits.push(`${key} ${show(before.data[key])} → ${show(after.data[key])}`)
    if (bits.length === 2) break
  }
  return bits.length === 0 ? '' : ` (${bits.join('; ')})`
}

function show(value) {
  if (value === undefined || value === null) return 'none'
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

function layerName(id) {
  return String(id || '').replace(/^module:/, '')
}

function statusOf(status) {
  if (status === 'added' || status === 'removed') return status
  return 'changed'
}

function sides(change, index, relationship = false) {
  const beforeMap = relationship ? index.beforeRels : index.before
  const afterMap = relationship ? index.afterRels : index.after
  const before = beforeMap.get(change.id)
  const after = afterMap.get(change.id)
  return { before, after, item: after || before }
}

function indexOf(document) {
  return {
    before: mapById(document?.before?.extraction?.entities),
    after: mapById(document?.after?.extraction?.entities),
    beforeRels: mapById(document?.before?.extraction?.relationships),
    afterRels: mapById(document?.after?.extraction?.relationships),
  }
}

function mapById(items) {
  return new Map((items ?? []).map((item) => [item.id, item]))
}

function changesOf(document) {
  if (Array.isArray(document?.changes)) return document.changes
  if (Array.isArray(document?.comparison?.changes)) return document.comparison.changes
  return []
}

function footer(range, artifactUrl) {
  const artifact = artifactUrl
    ? `[Projections artifact](${artifactUrl}) for this run.`
    : 'The projections artifact for this run was not uploaded.'
  return ['---', '', artifact, '', `\`projections compare ${range} --trust\``].join('\n')
}

function cap(text) {
  if (text.length <= COMMENT_LIMIT) return text
  const note = '\n\n...truncated\n'
  return text.slice(0, COMMENT_LIMIT - note.length) + note
}

function load(file) {
  if (!file || !existsSync(file)) return null
  return JSON.parse(readFileSync(file, 'utf8'))
}

function main() {
  const dir = argument('--dir')
  const range = argument('--range') || 'main...HEAD'
  const artifactUrl = argument('--artifact') || ''
  if (!dir) {
    process.stderr.write('usage: comment.mjs --dir DIR [--range BASE...HEAD] [--artifact URL]\n')
    process.exitCode = 2
    return
  }
  const projections = {}
  for (const [id] of SECTIONS) projections[id] = load(path.join(dir, `${id}.json`))
  process.stdout.write(projectionsComment({
    overview: load(path.join(dir, 'overview.json')),
    projections,
    range,
    artifactUrl,
  }))
}

function argument(name) {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

if (process.argv[1]?.endsWith('comment.mjs')) main()
