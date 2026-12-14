import { existsSync } from 'node:fs';
import path from 'node:path';
import { MIGRATIONS_INDEX, projectSchema } from '../data-model/schema.mjs';
import { extraction } from '../http-routes/routes.mjs';
import { crossingImports, projectBoundaries } from '../module-boundaries/boundaries.mjs';

const PUBLIC_ROUTES = 'apps/api/src/edges/public-api/v1/routes.ts';

export const ANCHORS = {
  database: MIGRATIONS_INDEX,
  api: 'apps/api/src/app.ts',
  module: 'apps/api/package.json',
};

/**
 * One picture of the three layers a pull request can move: the database,
 * the HTTP routes, and the modules. Counts are not stored on the items.
 * The viewer groups these items and counts what a comparison adds, changes,
 * or removes.
 */
export function projectOverview(root, files, present) {
  const entities = [];
  const relationships = [];

  if (present.database) {
    for (const entity of projectSchema(root).entities) {
      entities.push(tag(entity, 'database', databaseGroup(entity)));
    }
  }

  if (present.api && existsSync(path.join(root, PUBLIC_ROUTES))) {
    for (const entity of extraction(root).entities) {
      const edge = entity.data?.edge ?? entity.data?.module ?? 'route';
      entities.push(tag(entity, 'api', String(edge)));
    }
  }

  if (present.module) {
    const picture = projectBoundaries(root, files);
    for (const entity of picture.entities) {
      const group = entity.kind === 'package' ? 'package' : String(entity.data?.layer ?? 'module');
      entities.push(tag(entity, 'module', group));
    }
    for (const entity of crossingImports(root, files)) {
      entities.push(tag(entity, 'module', 'domain'));
    }
    const byId = new Map(entities.map((entity) => [entity.id, entity]));
    for (const relationship of picture.relationships) {
      const from = byId.get(relationship.from);
      relationships.push({
        ...relationship,
        data: {
          ...relationship.data,
          area: 'module',
          group: from?.data?.group ?? 'module',
        },
      });
    }
  }

  const seen = new Set();
  for (const item of [...entities, ...relationships]) {
    if (seen.has(item.id)) throw new Error(`overview extraction has a duplicate id ${item.id}`);
    seen.add(item.id);
  }

  return {
    schema: 'graph/v0',
    entities,
    relationships,
    volatile: [{ collection: 'entities', kinds: ['route'], path: '/data/retirementStillOpen' }],
    metadata: {
      areas: 'database, api, and module',
      database: 'in-memory replay of migration SQL; no database file and no network',
    },
  };
}

function tag(entity, area, group) {
  return {
    ...entity,
    data: { ...entity.data, area, group },
  };
}

function databaseGroup(entity) {
  if (entity.kind === 'table') return entity.label;
  const table = entity.data?.table;
  if (typeof table !== 'string' || table.length === 0) return entity.label;
  return table.startsWith('table:') ? table.slice('table:'.length) : table;
}
