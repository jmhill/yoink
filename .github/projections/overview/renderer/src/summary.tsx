import { useMemo } from 'react'
import { diffModel, fieldLine, formatValue, isChanged } from '@githubnext/projections-sdk/kit'
import type { DiffEntity, DiffRelationship } from '@githubnext/projections-sdk/kit'
import {
  CardGrid,
  ContentView,
  EntityCard,
  Fact,
  Facts,
  Field,
  Fields,
  Group,
  Identifier,
  RelationshipItem,
  RelationshipList,
  Text,
  ValueChange,
} from '@githubnext/projections-sdk/kit/react'
import type { RendererProps } from '@githubnext/projections-sdk/kit/react'
import type { SubjectIconName } from '@githubnext/projections-sdk/renderer'
import { AREAS, areaOf, changeWords, groupOf, layerTitle, record, sortGroups } from './layers.js'

const KIND_RANK = ['table', 'column', 'constraint', 'route', 'crossing', 'module', 'package']
const KIND_WORD: Record<string, string> = {
  table: 'Table',
  column: 'Column',
  constraint: 'Constraint',
  route: 'Route',
  crossing: 'Boundary import',
  module: 'Module',
  package: 'Package',
}
const CODE_FIELDS = new Set(['signature', 'handler', 'path', 'target', 'columns', 'type', 'method', 'name', 'file', 'specifier'])
const READABLE = ['type', 'columns', 'target', 'signature', 'auth', 'handler', 'layer', 'specifier']
const AREA_ICON: Record<string, SubjectIconName> = {
  database: 'table',
  api: 'route',
  module: 'module',
  other: 'other',
}

type Bucket = { entities: DiffEntity[]; relationships: DiffRelationship[] }

/**
 * The view a comparison opens on: one group per layer, with how many items
 * were added, changed, or removed, and those items under the count.
 */
export function Summary(props: RendererProps) {
  const { model, selectedId, onSelect } = props
  const diff = useMemo(() => diffModel(model), [model])
  const areas = useMemo(() => bucket(diff), [diff])
  const words = props.highlighting > 0

  if (!props.comparing && diff.entities.length === 0) {
    return <ContentView><Text tone="quiet">Nothing to show.</Text></ContentView>
  }

  const flags = flagLines(props)
  const shown = [...AREAS.map((area) => area.id), ...[...areas.keys()].filter((id) => id === 'other')]
  return (
    <ContentView>
      {flags.length > 0 && (
        <Group title="Needs Justin" icon="other">
          <CardGrid label="Needs Justin">
            {flags.map((flag) => (
              <ItemCard
                key={flag.item.id}
                item={flag.item}
                selected={selectedId === flag.item.id}
                onSelect={onSelect}
                emphasis={isChanged(flag.item.row) ? props.emphasis(flag.item.row) : 0}
                reason={flag.line}
                titleFont="text"
              />
            ))}
          </CardGrid>
        </Group>
      )}
      {shown.map((areaId) => {
        const area = AREAS.find((item) => item.id === areaId)
        const layers = areas.get(areaId)
        const title = area?.title ?? 'Other'
        return (
          <Group key={areaId} title={title} icon={AREA_ICON[areaId]}>
            {!layers || layers.size === 0 ? (
              <Text tone="quiet">{props.comparing ? 'No changes' : 'None'}</Text>
            ) : (
              sortGroups(areaId, [...layers.keys()]).map((group) => {
                const bucket = layers.get(group)
                if (!bucket) return null
                const named = layerTitle(areaId, group)
                const summary = words ? changeWords([...bucket.entities, ...bucket.relationships]) : undefined
                return (
                  <Group
                    key={group}
                    title={named.title}
                    titleFont={named.code ? 'code' : 'text'}
                    icon={AREA_ICON[areaId]}
                    level={3}
                    meta={summary}
                  >
                    {bucket.entities.length > 0 && (
                      <CardGrid label={named.title}>
                        {bucket.entities.map((item) => (
                          <ItemCard
                            key={item.id}
                            item={item}
                            selected={selectedId === item.id}
                            onSelect={onSelect}
                            emphasis={isChanged(item.row) ? props.emphasis(item.row) : 0}
                          />
                        ))}
                      </CardGrid>
                    )}
                    {bucket.relationships.length > 0 && (
                      <RelationshipList>
                        {bucket.relationships.map((part) => (
                          <RelationshipItem
                            key={part.key}
                            id={part.id}
                            selected={selectedId === part.id}
                            onSelect={onSelect}
                            mark={part.change}
                            emphasis={isChanged(part.row) ? props.emphasis(part.row) : 0}
                            {...(part.change !== 'unchanged' ? { changeText: part.change } : {})}
                          >
                            <Identifier>{part.relationship.kind}</Identifier>
                            {' → '}
                            {diff.entity(part.to)?.entity.label ?? part.to}
                          </RelationshipItem>
                        ))}
                      </RelationshipList>
                    )}
                  </Group>
                )
              })
            )}
          </Group>
        )
      })}
    </ContentView>
  )
}

function bucket(diff: ReturnType<typeof diffModel>): Map<string, Map<string, Bucket>> {
  const areas = new Map<string, Map<string, Bucket>>()
  const place = (area: string, group: string) => {
    let layers = areas.get(area)
    if (!layers) {
      layers = new Map()
      areas.set(area, layers)
    }
    let held = layers.get(group)
    if (!held) {
      held = { entities: [], relationships: [] }
      layers.set(group, held)
    }
    return held
  }
  const entities = [...diff.entities].sort(byEntity)
  for (const item of entities) {
    const data = record(item.entity.data)
    place(areaOf(data), groupOf(data, item.entity.kind)).entities.push(item)
  }
  const relationships = [...diff.relationships].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
  for (const part of relationships) {
    const data = record(part.relationship.data)
    place(areaOf(data), groupOf(data, part.relationship.kind)).relationships.push(part)
  }
  return areas
}

function byEntity(left: DiffEntity, right: DiffEntity): number {
  const leftRank = KIND_RANK.indexOf(left.entity.kind)
  const rightRank = KIND_RANK.indexOf(right.entity.kind)
  const leftOrder = leftRank === -1 ? KIND_RANK.length : leftRank
  const rightOrder = rightRank === -1 ? KIND_RANK.length : rightRank
  if (leftOrder !== rightOrder) return leftOrder - rightOrder
  return left.entity.label < right.entity.label ? -1 : left.entity.label > right.entity.label ? 1 : 0
}

function flagLines(props: RendererProps): { item: DiffEntity; line: string }[] {
  if (props.init.mode !== 'comparison') return []
  const diff = diffModel(props.model)
  const lines: { item: DiffEntity; line: string }[] = []
  for (const change of props.init.comparison.changes) {
    if (!change.summary || change.collection !== 'entities') continue
    const entityId = change.after[0] ?? change.before[0]
    if (!entityId) continue
    const rowId = props.model.entityRow.after.get(entityId) ?? props.model.entityRow.before.get(entityId)
    const item = rowId ? diff.entity(rowId) : undefined
    if (!item) continue
    lines.push({ item, line: change.summary })
  }
  return lines
}

function ItemCard({
  item,
  selected,
  onSelect,
  emphasis,
  reason,
  titleFont = 'code',
}: {
  item: DiffEntity
  selected: boolean
  onSelect: (id: string | null) => void
  emphasis: number
  reason?: string
  titleFont?: 'code' | 'text'
}) {
  const labelField = item.fields.find((field) => field.source === 'entity' && field.key === 'label')
  const changed = reason ? [] : item.fields.filter((field) => field.source === 'data')
  const label = reason ? (
    reason
  ) : labelField ? (
    <ValueChange layout="inline" font="code" before={formatValue(labelField.before)} after={formatValue(labelField.after)} />
  ) : (
    item.entity.label
  )
  return (
    <EntityCard
      id={item.id}
      label={label}
      titleFont={titleFont}
      kind={KIND_WORD[item.entity.kind] ?? item.entity.kind}
      selected={selected}
      onSelect={onSelect}
      change={item.row}
      emphasis={emphasis}
      mark={item.change}
    >
      {!reason && changed.length > 0 ? (
        <Fields>
          {changed.map((field) => {
            const line = fieldLine(field.key, field.before, field.after)
            return (
              <Field key={field.key} name={field.key} font={CODE_FIELDS.has(field.key) ? 'code' : 'text'}>
                <ValueChange
                  variant="text"
                  font={CODE_FIELDS.has(field.key) ? 'code' : 'text'}
                  before={line.before}
                  after={line.after}
                  members={line.members}
                />
              </Field>
            )
          })}
        </Fields>
      ) : !reason ? (
        <ReadableFacts data={record(item.entity.data)} />
      ) : null}
    </EntityCard>
  )
}

function ReadableFacts({ data }: { data: Record<string, unknown> }) {
  const facts = READABLE.flatMap((key) => {
    const value = data[key]
    if (value === undefined || value === null || value === '') return []
    return [{ key, value: formatValue(value) }]
  })
  if (facts.length === 0) return null
  return (
    <Facts>
      {facts.map((fact) => (
        <Fact key={fact.key} label={factLabel(fact.key)} font={CODE_FIELDS.has(fact.key) ? 'code' : 'text'}>
          {fact.value}
        </Fact>
      ))}
    </Facts>
  )
}

function factLabel(key: string): string {
  if (key === 'target') return 'References'
  return key.charAt(0).toUpperCase() + key.slice(1)
}
