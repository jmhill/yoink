import { request, result } from '@githubnext/projections-sdk/extractor';
import { OWNERSHIP_FILE, projectTableOwnership } from './ownership.mjs';

if (!request.subjectExists(OWNERSHIP_FILE)) {
  result({ schema: 'graph/v0', entities: [], relationships: [] });
} else {
  result(projectTableOwnership(request.root));
}
