import { request, result } from '@githubnext/projections-sdk/extractor';
import { MIGRATION_DIRECTORIES, projectSchema } from './schema.mjs';

const index = MIGRATION_DIRECTORIES.map((dir) => `${dir}/index.ts`).find((file) =>
  request.subjectExists(file)
);
if (!index) {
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
      schemaSource: index,
      engine: 'node:sqlite memory replay of migration SQL; no database file and no network',
    },
  });
}
