import type { ComparisonModel, SummaryFactItem, SummaryFacts } from '@githubnext/projections-sdk/kit'

export const AREAS = [
  {
    id: 'database',
    title: 'Database',
    icon: 'table',
    noun: { singular: 'database item', plural: 'database items' },
    description: 'Tables, columns, and constraints, by table. The Data model projection draws the full schema.',
  },
  {
    id: 'api',
    title: 'API routes',
    icon: 'route',
    noun: { singular: 'route', plural: 'routes' },
    description: 'HTTP routes, by the edge that mounts them. The HTTP routes projection draws the full list.',
  },
  {
    id: 'module',
    title: 'Modules',
    icon: 'module',
    noun: { singular: 'module item', plural: 'module items' },
    description: 'Modules, packages, and imports, by layer. The Module boundaries projection draws the full graph.',
  },
] as const

export type AreaId = (typeof AREAS)[number]['id'] | 'other'

const API_ORDER = ['public-v1', 'public-alias', 'web', 'extension', 'legacy', 'admin', 'ops', 'fixture']
const MODULE_ORDER = ['domain', 'application', 'infrastructure', 'http', 'persistence', 'platform', 'kernel', 'package']

const API_TITLES: Record<string, string> = {
  'public-v1': 'Public API',
  'public-alias': 'Legacy alias',
  web: 'Web API',
  extension: 'Extension API',
  legacy: 'Legacy routes',
  admin: 'Admin API',
  ops: 'Health',
  fixture: 'Test fixtures',
}

const MODULE_TITLES: Record<string, string> = {
  domain: 'Domain',
  application: 'Application',
  infrastructure: 'Infrastructure',
  http: 'HTTP',
  persistence: 'Persistence',
  platform: 'Platform',
  kernel: 'Kernel',
  package: 'Packages',
}

export function areaOf(data: Record<string, unknown>): AreaId {
  const area = data.area
  if (area === 'database' || area === 'api' || area === 'module') return area
  return 'other'
}

export function groupOf(data: Record<string, unknown>, fallback: string): string {
  return typeof data.group === 'string' && data.group.length > 0 ? data.group : fallback
}

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

export function layerTitle(area: string, group: string): { title: string; code: boolean } {
  if (area === 'database') return { title: group, code: true }
  if (area === 'api' && group in API_TITLES) return { title: API_TITLES[group] ?? group, code: false }
  if (area === 'module' && group in MODULE_TITLES) return { title: MODULE_TITLES[group] ?? group, code: false }
  return { title: group, code: true }
}

export function sortGroups(area: string, groups: readonly string[]): string[] {
  const order = area === 'api' ? API_ORDER : area === 'module' ? MODULE_ORDER : []
  return [...groups].sort((left, right) => {
    const leftRank = order.indexOf(left)
    const rightRank = order.indexOf(right)
    const leftOrder = leftRank === -1 ? order.length : leftRank
    const rightOrder = rightRank === -1 ? order.length : rightRank
    if (leftOrder !== rightOrder) return leftOrder - rightOrder
    return left < right ? -1 : left > right ? 1 : 0
  })
}

type Status = 'added' | 'removed' | 'modified' | 'unchanged' | 'renamed'

export function changeWords(items: readonly { change: Status }[]): string | undefined {
  let added = 0
  let changed = 0
  let removed = 0
  for (const item of items) {
    if (item.change === 'added') added += 1
    else if (item.change === 'removed') removed += 1
    else if (item.change === 'modified' || item.change === 'renamed') changed += 1
  }
  const parts = []
  if (added > 0) parts.push(`${added} added`)
  if (changed > 0) parts.push(`${changed} changed`)
  if (removed > 0) parts.push(`${removed} removed`)
  return parts.length > 0 ? parts.join(', ') : undefined
}

/**
 * One fact per layer that moved, plus one when the pull request needs Justin.
 * Activating a fact filters the view to those items.
 */
export const overviewFacts: SummaryFacts = (context) => [...areaFacts(context), ...needsJustinFacts(context)]

function areaFacts({ model }: { model: ComparisonModel }): readonly SummaryFactItem[] {
  if (model.mode !== 'comparison') return []
  return AREAS.flatMap((area) => {
    const rows = [...model.entities, ...model.relationships].filter((row) => {
      const item = row.after ?? row.before
      return item ? areaOf(record(item.data)) === area.id : false
    })
    const changed = rows.filter((row) => row.status === 'added' || row.status === 'removed' || row.status === 'modified')
    if (changed.length === 0) return []
    const added = changed.filter((row) => row.status === 'added').length
    const removed = changed.filter((row) => row.status === 'removed').length
    const modified = changed.filter((row) => row.status === 'modified').length
    return [
      {
        type: 'fact' as const,
        id: area.id,
        count: rows.filter((row) => row.after).length,
        noun: area.noun,
        ...(added > 0 ? { added } : {}),
        ...(removed > 0 ? { removed } : {}),
        ...(modified > 0 ? { modified } : {}),
        ids: changed.map((row) => row.id).slice(0, 1000),
        description: area.description,
      },
    ]
  })
}

function needsJustinFacts({ init, model }: Parameters<SummaryFacts>[0]): readonly SummaryFactItem[] {
  if (init.mode !== 'comparison') return []
  const ids: string[] = []
  for (const change of init.comparison.changes) {
    if (!change.summary || change.collection !== 'entities') continue
    const entityId = change.after[0] ?? change.before[0]
    if (!entityId) continue
    const rowId = model.entityRow.after.get(entityId) ?? model.entityRow.before.get(entityId)
    if (rowId) ids.push(rowId)
  }
  if (ids.length === 0) return []
  return [
    {
      type: 'fact',
      id: 'needs-justin',
      count: ids.length,
      noun: { singular: 'reason Justin is needed', plural: 'reasons Justin is needed' },
      ids: ids.slice(0, 1000),
      description: 'Each line names the change and the view that shows it.',
    },
  ]
}
