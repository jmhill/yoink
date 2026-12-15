import type { Project, ProjectStatus } from '../model/project-document.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { decideChangeProjectStatus } from './decide-change-status.js';
import type { ChangeProjectStatusCommand } from '../messages/project-commands.js';

const NOW = '2026-10-10T15:00:00.000Z';

const ASSIGNABLE = ['active', 'waiting', 'someday', 'done'] as const;
const WORKING = ['active', 'waiting', 'someday', 'done'] as const;

const projectWith = (status: ProjectStatus): Project => ({
  id: 'project-garden',
  organizationId: 'org-123',
  createdById: 'user-456',
  name: 'Garden',
  status,
  waitingOn: status === 'waiting' ? 'Mike' : null,
  waitingSince: status === 'waiting' ? '2026-09-28' : null,
  nextActionTaskId: null,
  notebookPages: [],
  createdAt: '2025-01-15T10:00:00.000Z',
  lastChangedAt: '2025-01-15T10:00:00.000Z',
  lastChangedBy: 'user-456',
});

const personCommand = (
  status: ChangeProjectStatusCommand['status'],
  extras: Partial<ChangeProjectStatusCommand> = {}
): ChangeProjectStatusCommand => ({
  id: 'project-garden',
  organizationId: 'org-123',
  status,
  actor: { kind: 'user', userId: 'user-456', via: 'session' },
  ...(status === 'waiting' ? { waitingOn: 'Mike' } : {}),
  ...extras,
});

const botCommand = (
  status: ChangeProjectStatusCommand['status'],
  extras: Partial<ChangeProjectStatusCommand> = {}
): ChangeProjectStatusCommand => ({
  id: 'project-garden',
  organizationId: 'org-123',
  status,
  actor: { kind: 'bot', userId: 'user-lane', tokenId: 'tok-lane', name: 'Lane', via: 'token' },
  ...(status === 'waiting' ? { waitingOn: 'Mike' } : {}),
  ...extras,
});

describe('decideChangeProjectStatus properties', () => {
  it('always rejects when the project is proposed or declined', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('proposed', 'declined' as const),
        fc.constantFrom(...ASSIGNABLE),
        fc.constantFrom('person', 'bot' as const),
        fc.nat({ max: 5 }),
        (projectStatus, nextStatus, actorKind, openTaskCount) => {
          const command =
            actorKind === 'person' ? personCommand(nextStatus) : botCommand(nextStatus);

          const result = decideChangeProjectStatus({
            project: projectWith(projectStatus),
            openTaskCount,
            command,
            now: NOW,
          });

          expect(result.isErr()).toBe(true);
          if (result.isErr()) {
            expect(result.error.type).toBe('INVALID_PROJECT_STATUS');
          }
          return result.isErr() && result.error.type === 'INVALID_PROJECT_STATUS';
        }
      ),
      { numRuns: 50 }
    );
  });

  it('a bot never moves a project to done or reopens one', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...WORKING),
        fc.nat({ max: 3 }),
        (fromStatus, openTaskCount) => {
          const project = projectWith(fromStatus);

          if (fromStatus !== 'done') {
            const toDone = decideChangeProjectStatus({
              project,
              openTaskCount,
              command: botCommand('done', { openTasks: 'complete' }),
              now: NOW,
            });
            expect(toDone.isErr()).toBe(true);
            if (toDone.isErr()) {
              expect(toDone.error.type).toBe('PROJECT_DONE_REQUIRES_PERSON');
            }
          }

          if (fromStatus === 'done') {
            for (const next of ['active', 'waiting', 'someday'] as const) {
              const reopen = decideChangeProjectStatus({
                project,
                openTaskCount: 0,
                command: botCommand(next),
                now: NOW,
              });
              expect(reopen.isErr()).toBe(true);
              if (reopen.isErr()) {
                expect(reopen.error.type).toBe('PROJECT_REOPEN_REQUIRES_PERSON');
              }
            }
          }

          return true;
        }
      ),
      { numRuns: 40 }
    );
  });
});
