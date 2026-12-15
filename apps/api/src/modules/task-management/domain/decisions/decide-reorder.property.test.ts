import type { Task } from '../model/task.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { decideReorderOpenTasks } from './decide-reorder.js';

const ORG = 'org-123';
const LIST = { id: 'list-groceries', organizationId: ORG };
const NOW = '2025-01-15T10:00:00.000Z';
const ACTOR = { kind: 'user' as const, userId: 'user-1', via: 'session' as const };

const openTask = (id: string): Task => ({
  id,
  organizationId: ORG,
  createdById: 'user-456',
  title: id,
  createdAt: NOW,
  lastChangedAt: null,
  lastChangedBy: null,
  completedBy: null,
  listId: LIST.id,
});

/** Unique non-empty id strings; distinct from a reserved "unknown" sentinel. */
const taskIdArb = fc
  .stringMatching(/^[a-z][a-z0-9-]{0,11}$/)
  .filter((id) => id !== 'unknown');

const uniqueIdsArb = fc.uniqueArray(taskIdArb, { minLength: 1, maxLength: 8 });

const permutationOf = <T>(items: readonly T[]): fc.Arbitrary<T[]> =>
  fc.shuffledSubarray([...items], { minLength: items.length, maxLength: items.length });

const validReorderArb = uniqueIdsArb.chain((ids) =>
  permutationOf(ids).map((requested) => ({ ids, requested }))
);

const droppedIdsArb = uniqueIdsArb.chain((ids) =>
  fc
    .shuffledSubarray(ids, { minLength: 0, maxLength: Math.max(0, ids.length - 1) })
    .map((taskIds) => ({ ids, taskIds, kind: 'drop' as const }))
);

/** Same-length list with a repeated id (drops another open id). Length alone cannot catch this. */
const duplicatedIdsArb = uniqueIdsArb
  .filter((ids) => ids.length >= 2)
  .chain((ids) =>
    permutationOf(ids).map((base) => ({
      ids,
      taskIds: [...base.slice(0, -1), base[0]!],
      kind: 'duplicate' as const,
    }))
  );

const unknownIdArb = uniqueIdsArb.chain((ids) =>
  permutationOf(ids).map((base) => ({
    ids,
    taskIds: [...base.slice(0, -1), 'unknown'],
    kind: 'unknown' as const,
  }))
);

const invalidReorderArb = fc.oneof(droppedIdsArb, duplicatedIdsArb, unknownIdArb);

describe('decideReorderOpenTasks properties', () => {
  it('succeeds only for a permutation of the open task ids, with orders 0..n-1', () => {
    fc.assert(
      fc.property(validReorderArb, ({ ids, requested }) => {
        const result = decideReorderOpenTasks({
          command: {
            listId: LIST.id,
            organizationId: ORG,
            taskIds: requested,
            actor: ACTOR,
          },
          list: LIST,
          openTasks: ids.map(openTask),
          extraTasks: [],
          now: NOW,
        });

        expect(result.isOk()).toBe(true);
        if (!result.isOk()) {
          return false;
        }
        expect(result.value.orders).toEqual(
          requested.map((id, openOrder) => ({ id, openOrder }))
        );
        expect(result.value.orders.map((order) => order.openOrder)).toEqual([
          ...Array(ids.length).keys(),
        ]);
        return true;
      }),
      { numRuns: 100 }
    );
  });

  it('rejects a dropped, duplicated, or unknown id', () => {
    fc.assert(
      fc.property(invalidReorderArb, ({ ids, taskIds }) => {
        const result = decideReorderOpenTasks({
          command: {
            listId: LIST.id,
            organizationId: ORG,
            taskIds,
            actor: ACTOR,
          },
          list: LIST,
          openTasks: ids.map(openTask),
          extraTasks: [],
          now: NOW,
        });

        expect(result.isErr()).toBe(true);
        if (result.isErr()) {
          expect(result.error.type).toBe('INVALID_OPEN_ORDER');
        }
        return result.isErr() && result.error.type === 'INVALID_OPEN_ORDER';
      }),
      { numRuns: 100 }
    );
  });
});
