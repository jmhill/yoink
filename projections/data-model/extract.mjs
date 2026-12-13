import { request, result } from '@githubnext/projections-sdk/extractor';
import { MIGRATIONS_INDEX, projectSchema } from './schema.mjs';

const indexExists = request.subjectExists(MIGRATIONS_INDEX);
if (!indexExists) {
  result({
    schema: 'database/v0',
    entities: [],
    relationships: [],
  });
} else {
  const { entities, relationships } = projectSchema(request.root);
  result({
    schema: 'database/v0',
    entities,
    relationships,
    metadata: {
      schemaSource: MIGRATIONS_INDEX,
      engine: 'node:sqlite memory replay of migration SQL; no database file and no network',
    },
  });
}
