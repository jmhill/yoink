import { request, result } from '@githubnext/projections-sdk/extractor';
import { projectClientEdges } from './edges.mjs';

const anchor = 'apps/api/src/app.ts';
if (!request.subjectExists(anchor)) {
  result({ schema: 'graph/v0', entities: [], relationships: [] });
} else {
  result(projectClientEdges(request.root));
}
