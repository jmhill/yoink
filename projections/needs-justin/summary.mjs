// The needs-Justin text for a pull request.
//
// The Projections workflow appends this to the job summary. The same text is
// the body a comment would post. This file only formats a comparison; it does
// not post anything.

import { readFileSync } from 'node:fs'

const VIEWS = [
  ['Open the Data model view.', 'data-model'],
  ['Open the HTTP routes view.', 'http-routes'],
  ['Open the Module boundaries view.', 'module-boundaries'],
]

export function needsJustinSummary(document, range = 'main...HEAD') {
  const reasons = changesOf(document)
    .map((change) => change?.summary)
    .filter((summary) => typeof summary === 'string' && summary.startsWith('Needs Justin:'))
  if (reasons.length === 0) {
    return ['## Needs Justin', '', 'This pull request does not need Justin.', ''].join('\n')
  }
  const lines = reasons.map((summary) => `- ${withViewCommand(summary, range)}`)
  return ['## Needs Justin', '', 'This pull request needs Justin.', '', ...lines, ''].join('\n')
}

export function needsJustinUnread() {
  return [
    '## Needs Justin',
    '',
    'This pull request could not be read for whether it needs Justin.',
    '',
  ].join('\n')
}

function changesOf(document) {
  if (Array.isArray(document?.changes)) return document.changes
  if (Array.isArray(document?.comparison?.changes)) return document.comparison.changes
  return []
}

function withViewCommand(summary, range) {
  for (const [phrase, id] of VIEWS) {
    if (summary.endsWith(phrase)) {
      const sentence = summary.slice(0, -1)
      return `${sentence}: \`projections compare ${range} -p ${id} --trust\`.`
    }
  }
  return `${summary} \`projections compare ${range} -p overview --trust\`.`
}

function main() {
  const [file, range] = process.argv.slice(2)
  if (file === '--unread') {
    process.stdout.write(needsJustinUnread())
    return
  }
  if (!file) {
    process.stderr.write('usage: summary.mjs <comparison.json> [base...head]\n')
    process.exitCode = 2
    return
  }
  const document = JSON.parse(readFileSync(file, 'utf8'))
  process.stdout.write(needsJustinSummary(document, range))
}

if (process.argv[1]?.endsWith('summary.mjs')) main()
