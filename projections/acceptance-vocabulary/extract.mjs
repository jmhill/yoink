import { request, result } from '@githubnext/projections-sdk/extractor';
import { projectVocabulary } from './vocabulary.mjs';

const anchor = 'packages/acceptance-testing/src/dsl/actor.ts';
if (!request.subjectExists(anchor)) {
  result({ schema: 'graph/v0', entities: [], relationships: [] });
} else {
  result(projectVocabulary(request.root, request.files()));
}
