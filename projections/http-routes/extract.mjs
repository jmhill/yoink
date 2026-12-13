import { request, result } from '@githubnext/projections-sdk/extractor';
import { extraction } from './routes.mjs';

const anchor = 'apps/api/src/app.ts';
if (!request.subjectExists(anchor)) {
  result({ schema: 'api/v0', entities: [], relationships: [] });
} else {
  result(extraction(request.root));
}
