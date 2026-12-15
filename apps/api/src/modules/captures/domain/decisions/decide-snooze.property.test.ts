import type { Capture, CaptureStatus } from '../model/capture.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { decideSnoozeCapture } from './decide-snooze.js';

const STATUSES = ['inbox', 'trashed', 'processed'] as const satisfies readonly CaptureStatus[];

const isoFromMs = (ms: number): string => new Date(ms).toISOString();

/** Finite millisecond timestamps in a safe Date range. */
const msArb = fc.integer({ min: Date.parse('2020-01-01T00:00:00.000Z'), max: Date.parse('2030-01-01T00:00:00.000Z') });

const captureArb = (status: CaptureStatus): Capture => ({
  id: 'capture-123',
  organizationId: 'org-123',
  createdById: 'user-456',
  content: 'Content',
  status,
  capturedAt: '2025-01-15T10:00:00.000Z',
  ...(status === 'trashed' ? { trashedAt: '2025-01-16T10:00:00.000Z' } : {}),
});

describe('decideSnoozeCapture properties', () => {
  it('succeeds exactly when the capture is not trashed and the time is after now', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...STATUSES),
        msArb,
        msArb,
        (status, nowMs, untilMs) => {
          const now = isoFromMs(nowMs);
          const until = isoFromMs(untilMs);
          const notTrashed = status !== 'trashed';
          const timeAfterNow = untilMs > nowMs;
          const shouldSucceed = notTrashed && timeAfterNow;

          const result = decideSnoozeCapture({
            current: captureArb(status),
            command: {
              id: 'capture-123',
              organizationId: 'org-123',
              until,
              actor: { kind: 'user', userId: 'user-456', via: 'session' },
            },
            now,
          });

          if (shouldSucceed) {
            expect(result.isOk()).toBe(true);
            if (result.isOk()) {
              expect(result.value).toEqual({
                type: 'CaptureSnoozed',
                id: 'capture-123',
                organizationId: 'org-123',
                until,
              });
            }
            return result.isOk();
          }

          expect(result.isErr()).toBe(true);
          if (result.isErr()) {
            if (!notTrashed) {
              expect(result.error.type).toBe('CAPTURE_ALREADY_TRASHED');
            } else {
              expect(result.error.type).toBe('INVALID_SNOOZE_TIME');
            }
          }
          return result.isErr();
        }
      ),
      { numRuns: 200 }
    );
  });
});
