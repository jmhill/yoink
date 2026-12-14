import { request, result } from '@githubnext/projections-sdk/extractor';
import { ANCHORS, projectOverview } from './picture.mjs';

const present = {
  database:
    request.subjectExists(ANCHORS.database) ||
    request.subjectExists('apps/api/src/database/migrations/index.ts'),
  api: request.subjectExists(ANCHORS.api),
  module: request.subjectExists(ANCHORS.module),
};

if (!present.database && !present.api && !present.module) {
  result({ schema: 'graph/v0', entities: [], relationships: [] });
} else {
  result(projectOverview(request.root, present.module ? request.files() : [], present));
}
