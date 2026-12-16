import type { RendererProps, ViewOptions } from '@githubnext/projections-sdk/kit/react'
import { overviewFacts } from './layers.js'
import { Summary } from './summary.js'

export const options: ViewOptions = {
  // A comparison opens on the Changes scope, so the picture is what moved.
  scope: { layout: 'subset' },
  nouns: {
    table: { singular: 'table', plural: 'tables' },
    column: { singular: 'column', plural: 'columns' },
    constraint: { singular: 'constraint', plural: 'constraints' },
    route: { singular: 'route', plural: 'routes' },
    module: { singular: 'module', plural: 'modules' },
    package: { singular: 'package', plural: 'packages' },
    crossing: { singular: 'boundary import', plural: 'boundary imports' },
    imports: { singular: 'import', plural: 'imports' },
    'depends-on': { singular: 'dependency', plural: 'dependencies' },
  },
  // Each figure filters to the items that moved in that layer, or to the reasons Justin is needed.
  facts: overviewFacts,
}

/** Diff is the view a comparison opens in. The same picture is the extraction. */
export function View(props: RendererProps) {
  return <Summary {...props} />
}
