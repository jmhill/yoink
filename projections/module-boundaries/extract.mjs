import { request, result } from '@githubnext/projections-sdk/extractor';
import { projectBoundaries } from './boundaries.mjs';

const anchor = 'apps/api/package.json';
if (!request.subjectExists(anchor)) {
  result({ schema: 'graph/v0', entities: [], relationships: [] });
} else {
  result(projectBoundaries(request.root, request.files()));
}
