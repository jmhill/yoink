/**
 * This oracle owns the project proposal lifecycle decides: create, confirm,
 * decline, restore, and change-status. It checks the accept/reject outcome of
 * each command in a generated sequence against a plain actor/status table.
 *
 * ```ts
 * decideCreateProject({ actor: bot, status: 'proposed', ... }) // → ok when name free
 * decideCreateProject({ actor: person, status: 'proposed', ... }) // → PROJECT_PROPOSE_REQUIRES_BOT
 * decideConfirmProposal({ actor: person, project: proposed, status: 'active' }) // → ok
 * decideDeclineProposal({ actor: person, project: proposed }) // → declined
 * decideRestoreProposal({ actor: person, project: declined }) // → proposed when name free
 * decideChangeProjectStatus({ project: proposed, status: 'active' }) // → INVALID_PROJECT_STATUS
 * ```
 *
 * A bot can propose Harbor, a person can confirm it to waiting on Mike, and a
 * second person create of Harbor must still fail while the proposal is held.
 * The Phase 1 model test already states that table; this oracle keeps the same
 * laws as product memory with named reach, calibration, and gap check.
 *
 * Laws. For every sequence of create, confirm, decline, restore, and
 * change-status commands over a small name and status alphabet, each decide's
 * accept/reject and error type matches the plain lifecycle table: person vs bot
 * gates, proposed/declined status gates, held-name uniqueness, waiting-on
 * required/blank rules, and done/reopen open-task rules
 * (project-proposal-lifecycle.decides).
 *
 * How the oracle knows. Histories are command lists. The model is the same
 * short expect table as `project-proposal-lifecycle.model.test.ts`, kept here
 * as the independent expected outcomes. The driver calls the five decide
 * functions and records each step's outcome. The check compares the outcome
 * list. Constructed histories force propose→confirm, propose→decline→restore,
 * and done-with-open-tasks edges.
 *
 * Limits. Name parsing, objective/reason fields, and waiting-since calendar
 * rules are not judged beyond the blank waiting-on reject. Level 2 HTTP
 * drivers are out of scope for this spike. Rename and import decides are not
 * owned here.
 */
import * as fc from 'fast-check';
import { differs, oracleProperty, pass, type Observation, type Verdict } from '@tanstack/oracles';

import type { Actor } from '../../../../kernel/auth-context.js';
import type { Project, ProjectStatus } from '../model/project-document.js';
import { projectNameIsTaken } from '../model/project-name.js';
import { heldProjectNames } from '../rules/project-status-filter.js';
import { decideChangeProjectStatus } from './decide-change-status.js';
import { decideConfirmProposal } from './decide-confirm-proposal.js';
import { decideCreateProject } from './decide-create-project.js';
import { decideDeclineProposal } from './decide-decline-proposal.js';
import { decideRestoreProposal } from './decide-restore-proposal.js';

const NOW = '2026-10-13T13:00:00.000Z';
const ORG = 'org-123';
const NAMES = ['Harbor', 'Dock', 'Garden', 'Shed'] as const;
const CONFIRM_TO = ['active', 'someday', 'waiting'] as const;
const ASSIGNABLE = ['active', 'waiting', 'someday', 'done'] as const;
const CREATE_STATUS = ['active', 'someday', 'proposed'] as const;

type ActorKind = 'person' | 'bot';
type CreateStatus = (typeof CREATE_STATUS)[number];
type ConfirmTo = (typeof CONFIRM_TO)[number];
type Assignable = (typeof ASSIGNABLE)[number];

type Command =
  | {
      kind: 'create';
      actor: ActorKind;
      name: (typeof NAMES)[number];
      status: CreateStatus | undefined;
      openTasks: number;
    }
  | {
      kind: 'confirm';
      actor: ActorKind;
      index: number;
      to: ConfirmTo;
      waitingOn: string | undefined;
    }
  | { kind: 'decline'; actor: ActorKind; index: number }
  | { kind: 'restore'; actor: ActorKind; index: number }
  | {
      kind: 'change';
      actor: ActorKind;
      index: number;
      to: Assignable;
      waitingOn: string | undefined;
      openTasksChoice: 'complete' | 'remove' | undefined;
    };

type History = { commands: Command[] };

type ModelProject = {
  id: string;
  name: string;
  status: ProjectStatus;
  waitingOn: string | null;
  openTasks: number;
};

type Model = { projects: ModelProject[]; seq: number };

type Outcome = { accepted: true } | { accepted: false; error: string };

type Expected = { outcomes: Outcome[]; reaches: string[] };

type Real = {
  projects: Map<string, Project>;
  openTasks: Map<string, number>;
  seq: number;
  model: Model;
};

const personActor = (): Actor => ({ kind: 'user', userId: 'user-justin', via: 'session' });
const botActor = (): Actor => ({
  kind: 'bot',
  userId: 'user-lane',
  tokenId: 'tok-lane',
  name: 'Lane',
  via: 'token',
});
const actorOf = (kind: ActorKind): Actor => (kind === 'person' ? personActor() : botActor());
const held = (m: Model): readonly string[] => heldProjectNames(m.projects);
const pick = <T>(items: readonly T[], index: number): T => items[index % items.length]!;

const expectCreate = (
  m: Model,
  actor: ActorKind,
  name: string,
  status: CreateStatus | undefined
): Outcome => {
  if (actor === 'person') {
    if (status === 'proposed') return { accepted: false, error: 'PROJECT_PROPOSE_REQUIRES_BOT' };
  } else if (status !== 'proposed') {
    return { accepted: false, error: 'PROJECT_CREATE_REQUIRES_PERSON' };
  }
  if (projectNameIsTaken(name, held(m))) {
    return { accepted: false, error: 'DUPLICATE_PROJECT_NAME' };
  }
  return { accepted: true };
};

const expectConfirm = (
  actor: ActorKind,
  project: ModelProject,
  to: ConfirmTo,
  waitingOn: string | undefined
): Outcome => {
  if (actor !== 'person') return { accepted: false, error: 'PROJECT_CONFIRM_REQUIRES_PERSON' };
  if (project.status !== 'proposed') return { accepted: false, error: 'PROJECT_NOT_PROPOSED' };
  if (to === 'waiting') {
    if (waitingOn === undefined) return { accepted: false, error: 'PROJECT_WAITING_ON_REQUIRED' };
    if (waitingOn.trim() === '') return { accepted: false, error: 'PROJECT_WAITING_ON_BLANK' };
  }
  return { accepted: true };
};

const expectDecline = (actor: ActorKind, project: ModelProject): Outcome => {
  if (actor !== 'person') return { accepted: false, error: 'PROJECT_DECLINE_REQUIRES_PERSON' };
  if (project.status !== 'proposed') return { accepted: false, error: 'PROJECT_NOT_PROPOSED' };
  return { accepted: true };
};

const expectRestore = (m: Model, actor: ActorKind, project: ModelProject): Outcome => {
  if (actor !== 'person') return { accepted: false, error: 'PROJECT_RESTORE_REQUIRES_PERSON' };
  if (project.status !== 'declined') return { accepted: false, error: 'PROJECT_NOT_DECLINED' };
  if (projectNameIsTaken(project.name, held(m))) {
    return { accepted: false, error: 'DUPLICATE_PROJECT_NAME' };
  }
  return { accepted: true };
};

const expectChange = (
  actor: ActorKind,
  project: ModelProject,
  to: Assignable,
  waitingOn: string | undefined,
  openTasksChoice: 'complete' | 'remove' | undefined
): Outcome => {
  if (project.status === 'proposed' || project.status === 'declined') {
    return { accepted: false, error: 'INVALID_PROJECT_STATUS' };
  }
  const changing = to !== project.status;
  if (changing && to === 'done') {
    if (actor !== 'person') return { accepted: false, error: 'PROJECT_DONE_REQUIRES_PERSON' };
    if (project.openTasks > 0 && openTasksChoice === undefined) {
      return { accepted: false, error: 'PROJECT_HAS_OPEN_TASKS' };
    }
  }
  if (changing && project.status === 'done' && actor !== 'person') {
    return { accepted: false, error: 'PROJECT_REOPEN_REQUIRES_PERSON' };
  }
  if (to === 'waiting') {
    const hasOn =
      waitingOn !== undefined
        ? waitingOn.length > 0
        : project.status === 'waiting' && project.waitingOn !== null;
    if (!hasOn) return { accepted: false, error: 'PROJECT_WAITING_ON_REQUIRED' };
  }
  return { accepted: true };
};

const toProject = (
  id: string,
  name: string,
  status: ProjectStatus,
  createdById: string,
  waitingOn: string | null = null
): Project => ({
  id,
  organizationId: ORG,
  createdById,
  name,
  status,
  waitingOn,
  waitingSince: waitingOn !== null ? '2026-09-28' : null,
  nextActionTaskId: null,
  notebookPages: [],
  createdAt: NOW,
  lastChangedAt: NOW,
  lastChangedBy: createdById,
});

const syncProject = (real: Real, id: string, patch: Partial<ModelProject>): void => {
  const modelProject = real.model.projects.find((project) => project.id === id);
  const realProject = real.projects.get(id);
  if (!modelProject || !realProject) {
    throw new Error(`missing project ${id}`);
  }
  Object.assign(modelProject, patch);
  real.projects.set(id, {
    ...realProject,
    status: modelProject.status,
    name: modelProject.name,
    waitingOn: modelProject.waitingOn,
    waitingSince:
      modelProject.waitingOn !== null ? (realProject.waitingSince ?? '2026-09-28') : null,
  });
  real.openTasks.set(id, modelProject.openTasks);
};

const outcomeOf = (result: {
  isOk: () => boolean;
  isErr: () => boolean;
  error?: { type: string };
}): Outcome => {
  if (result.isOk()) return { accepted: true };
  return { accepted: false, error: result.error?.type ?? 'UNKNOWN' };
};

/** Independent model: outcomes from the lifecycle table, and which edges fired. */
const modelLifecycle = (plan: History): Expected => {
  const m: Model = { projects: [], seq: 0 };
  const outcomes: Outcome[] = [];
  const reaches = new Set<string>();

  for (const cmd of plan.commands) {
    if (cmd.kind === 'create') {
      const expected = expectCreate(m, cmd.actor, cmd.name, cmd.status);
      outcomes.push(expected);
      if (expected.accepted) {
        const id = `project-${m.seq + 1}`;
        const status: ProjectStatus =
          cmd.actor === 'bot' ? 'proposed' : (cmd.status ?? 'active');
        m.seq += 1;
        m.projects.push({
          id,
          name: cmd.name,
          status,
          waitingOn: null,
          openTasks: cmd.openTasks,
        });
        reaches.add(status === 'proposed' ? 'create-proposed' : 'create-working');
      } else {
        reaches.add(`reject:${expected.error}`);
      }
      continue;
    }

    if (m.projects.length === 0) {
      // Driver skips these the same way: no project to target.
      outcomes.push({ accepted: false, error: 'NO_PROJECT' });
      reaches.add('empty-world');
      continue;
    }

    const project = pick(m.projects, cmd.index);

    if (cmd.kind === 'confirm') {
      const expected = expectConfirm(cmd.actor, project, cmd.to, cmd.waitingOn);
      outcomes.push(expected);
      if (expected.accepted) {
        project.status = cmd.to;
        project.waitingOn = cmd.to === 'waiting' ? (cmd.waitingOn ?? null) : null;
        reaches.add('confirm');
      } else {
        reaches.add(`reject:${expected.error}`);
      }
      continue;
    }

    if (cmd.kind === 'decline') {
      const expected = expectDecline(cmd.actor, project);
      outcomes.push(expected);
      if (expected.accepted) {
        project.status = 'declined';
        project.waitingOn = null;
        reaches.add('decline');
      } else {
        reaches.add(`reject:${expected.error}`);
      }
      continue;
    }

    if (cmd.kind === 'restore') {
      const expected = expectRestore(m, cmd.actor, project);
      outcomes.push(expected);
      if (expected.accepted) {
        project.status = 'proposed';
        project.waitingOn = null;
        reaches.add('restore');
      } else {
        reaches.add(`reject:${expected.error}`);
      }
      continue;
    }

    const expected = expectChange(
      cmd.actor,
      project,
      cmd.to,
      cmd.waitingOn,
      cmd.openTasksChoice
    );
    outcomes.push(expected);
    if (expected.accepted) {
      project.status = cmd.to;
      project.waitingOn =
        cmd.to === 'waiting' ? (cmd.waitingOn ?? project.waitingOn) : null;
      reaches.add(cmd.to === 'done' ? 'change-done' : 'change');
    } else {
      reaches.add(`reject:${expected.error}`);
    }
  }

  return { outcomes, reaches: [...reaches] };
};

const driveLifecycle = (plan: History, observe: (checkpoint: string, value: unknown) => void): void => {
  const real: Real = {
    projects: new Map(),
    openTasks: new Map(),
    seq: 0,
    model: { projects: [], seq: 0 },
  };
  const outcomes: Outcome[] = [];
  const reaches = new Set<string>();

  for (const cmd of plan.commands) {
    if (cmd.kind === 'create') {
      const id = `project-${real.model.seq + 1}`;
      const actor = actorOf(cmd.actor);
      const result = decideCreateProject({
        command: {
          name: cmd.name,
          organizationId: ORG,
          createdById: actor.userId,
          actor,
          ...(cmd.status !== undefined ? { status: cmd.status } : {}),
        },
        existingNames: held(real.model),
        id,
        now: NOW,
      });
      const outcome = outcomeOf(result);
      outcomes.push(outcome);
      if (outcome.accepted && result.isOk()) {
        const status = result.value.status;
        real.model.seq += 1;
        real.seq += 1;
        real.model.projects.push({
          id,
          name: result.value.name,
          status,
          waitingOn: null,
          openTasks: cmd.openTasks,
        });
        real.projects.set(id, toProject(id, result.value.name, status, actor.userId));
        real.openTasks.set(id, cmd.openTasks);
        reaches.add(status === 'proposed' ? 'create-proposed' : 'create-working');
      } else if (!outcome.accepted) {
        reaches.add(`reject:${outcome.error}`);
      }
      continue;
    }

    if (real.model.projects.length === 0) {
      outcomes.push({ accepted: false, error: 'NO_PROJECT' });
      reaches.add('empty-world');
      continue;
    }

    const project = pick(real.model.projects, cmd.index);
    const realProject = real.projects.get(project.id)!;

    if (cmd.kind === 'confirm') {
      const result = decideConfirmProposal({
        project: realProject,
        command: {
          id: project.id,
          organizationId: ORG,
          actor: actorOf(cmd.actor),
          status: cmd.to,
          ...(cmd.to === 'waiting' ? { waitingOn: cmd.waitingOn } : {}),
        },
        existingNames: held(real.model),
        now: NOW,
      });
      const outcome = outcomeOf(result);
      outcomes.push(outcome);
      if (outcome.accepted && result.isOk()) {
        syncProject(real, project.id, {
          status: result.value.statusChanged.to,
          waitingOn: result.value.statusChanged.waitingOn,
        });
        reaches.add('confirm');
      } else if (!outcome.accepted) {
        reaches.add(`reject:${outcome.error}`);
      }
      continue;
    }

    if (cmd.kind === 'decline') {
      const result = decideDeclineProposal({
        project: realProject,
        command: { id: project.id, organizationId: ORG, actor: actorOf(cmd.actor) },
        now: NOW,
      });
      const outcome = outcomeOf(result);
      outcomes.push(outcome);
      if (outcome.accepted) {
        syncProject(real, project.id, { status: 'declined', waitingOn: null });
        reaches.add('decline');
      } else {
        reaches.add(`reject:${outcome.error}`);
      }
      continue;
    }

    if (cmd.kind === 'restore') {
      const result = decideRestoreProposal({
        project: realProject,
        command: { id: project.id, organizationId: ORG, actor: actorOf(cmd.actor) },
        existingNames: held(real.model),
        now: NOW,
      });
      const outcome = outcomeOf(result);
      outcomes.push(outcome);
      if (outcome.accepted) {
        syncProject(real, project.id, { status: 'proposed', waitingOn: null });
        reaches.add('restore');
      } else {
        reaches.add(`reject:${outcome.error}`);
      }
      continue;
    }

    const result = decideChangeProjectStatus({
      project: realProject,
      openTaskCount: real.openTasks.get(project.id) ?? 0,
      command: {
        id: project.id,
        organizationId: ORG,
        status: cmd.to,
        actor: actorOf(cmd.actor),
        ...(cmd.waitingOn !== undefined ? { waitingOn: cmd.waitingOn } : {}),
        ...(cmd.openTasksChoice !== undefined ? { openTasks: cmd.openTasksChoice } : {}),
      },
      now: NOW,
    });
    const outcome = outcomeOf(result);
    outcomes.push(outcome);
    if (outcome.accepted && result.isOk()) {
      if (result.value.type !== 'unchanged') {
        const event = result.value.event;
        if (event.type === 'ProjectWaitingChanged') {
          syncProject(real, project.id, { status: 'waiting', waitingOn: event.waitingOn });
        } else {
          syncProject(real, project.id, { status: event.to, waitingOn: event.waitingOn });
        }
      }
      reaches.add(cmd.to === 'done' ? 'change-done' : 'change');
    } else if (!outcome.accepted) {
      reaches.add(`reject:${outcome.error}`);
    }
  }

  observe('outcomes', outcomes);
  for (const reach of reaches) {
    observe('reach', reach);
  }
};

const checkLifecycle = (
  _plan: History,
  observations: ReadonlyArray<Observation>,
  expected: Expected
): Verdict => {
  const actual = observations.find((o) => o.checkpoint === 'outcomes')?.value;
  return (
    differs('outcomes', 'project-proposal-lifecycle.decides', actual, expected.outcomes) ?? pass
  );
};

const createArb = fc.record({
  kind: fc.constant('create' as const),
  actor: fc.constantFrom('person', 'bot' as const),
  name: fc.constantFrom(...NAMES),
  status: fc.option(fc.constantFrom(...CREATE_STATUS), { nil: undefined }),
  openTasks: fc.nat({ max: 3 }),
});

const confirmArb = fc.record({
  kind: fc.constant('confirm' as const),
  actor: fc.constantFrom('person', 'bot' as const),
  index: fc.nat({ max: 7 }),
  to: fc.constantFrom(...CONFIRM_TO),
  waitingOn: fc.option(fc.constantFrom('Mike', 'Pat', ''), { nil: undefined }),
});

const declineArb = fc.record({
  kind: fc.constant('decline' as const),
  actor: fc.constantFrom('person', 'bot' as const),
  index: fc.nat({ max: 7 }),
});

const restoreArb = fc.record({
  kind: fc.constant('restore' as const),
  actor: fc.constantFrom('person', 'bot' as const),
  index: fc.nat({ max: 7 }),
});

const changeArb = fc.record({
  kind: fc.constant('change' as const),
  actor: fc.constantFrom('person', 'bot' as const),
  index: fc.nat({ max: 7 }),
  to: fc.constantFrom(...ASSIGNABLE),
  waitingOn: fc.option(fc.constantFrom('Mike', 'Pat'), { nil: undefined }),
  openTasksChoice: fc.option(fc.constantFrom('complete', 'remove' as const), { nil: undefined }),
});

const commandArb: fc.Arbitrary<Command> = fc.oneof(
  createArb,
  confirmArb,
  declineArb,
  restoreArb,
  changeArb
);

const historyArb: fc.Arbitrary<History> = fc.record({
  commands: fc.array(commandArb, { minLength: 1, maxLength: 24 }),
});

oracleProperty({
  id: 'project-proposal-lifecycle',
  law: {
    statement:
      'For every sequence of create, confirm, decline, restore, and change-status commands over the small alphabet, each decide accept/reject and error type matches the plain lifecycle table (actor gates, status gates, held names, waiting-on, open tasks).',
    authority:
      'apps/api/src/modules/task-management/domain/decisions/project-proposal-lifecycle.model.test.ts (Phase 1 level-1 model); decide-*-proposal unit tests; maintainer spike decision memo next-verification-levers.md (same laws as existing model test).',
    limits:
      'Does not judge name/objective parsing beyond the table, waiting-since calendars, HTTP edges, or rename/import decides.',
  },
  owns: [
    'src/modules/task-management/domain/decisions/decide-create-project.ts#decideCreateProject',
    'src/modules/task-management/domain/decisions/decide-confirm-proposal.ts#decideConfirmProposal',
    'src/modules/task-management/domain/decisions/decide-decline-proposal.ts#decideDeclineProposal',
    'src/modules/task-management/domain/decisions/decide-restore-proposal.ts#decideRestoreProposal',
    'src/modules/task-management/domain/decisions/decide-change-status.ts#decideChangeProjectStatus',
  ],
  histories: {
    arbitrary: historyArb,
    runs: 40,
    fixedSeeds: [1, 2, 3],
    states: [
      'create-proposed',
      'create-working',
      'confirm',
      'decline',
      'restore',
      'change-done',
      'reject:PROJECT_PROPOSE_REQUIRES_BOT',
      'reject:PROJECT_HAS_OPEN_TASKS',
      'reject:PROJECT_CONFIRM_REQUIRES_PERSON',
    ],
    measured: [
      'change',
      'empty-world',
      'reject:DUPLICATE_PROJECT_NAME',
      'reject:INVALID_PROJECT_STATUS',
      'reject:PROJECT_CREATE_REQUIRES_PERSON',
      'reject:PROJECT_WAITING_ON_REQUIRED',
      'reject:PROJECT_WAITING_ON_BLANK',
      'reject:PROJECT_NOT_PROPOSED',
      'reject:PROJECT_NOT_DECLINED',
      'reject:PROJECT_DECLINE_REQUIRES_PERSON',
      'reject:PROJECT_RESTORE_REQUIRES_PERSON',
      'reject:PROJECT_DONE_REQUIRES_PERSON',
      'reject:PROJECT_REOPEN_REQUIRES_PERSON',
    ],
    bases: 3,
    constructed: [
      {
        name: 'propose-then-confirm',
        enters: ['create-proposed', 'confirm'],
        build: () => ({
          commands: [
            {
              kind: 'create',
              actor: 'bot',
              name: 'Harbor',
              status: 'proposed',
              openTasks: 0,
            },
            {
              kind: 'confirm',
              actor: 'person',
              index: 0,
              to: 'active',
              waitingOn: undefined,
            },
          ],
        }),
      },
      {
        name: 'propose-decline-restore',
        enters: ['create-proposed', 'decline', 'restore'],
        build: () => ({
          commands: [
            {
              kind: 'create',
              actor: 'bot',
              name: 'Dock',
              status: 'proposed',
              openTasks: 0,
            },
            { kind: 'decline', actor: 'person', index: 0 },
            { kind: 'restore', actor: 'person', index: 0 },
          ],
        }),
      },
      {
        name: 'person-propose-rejected',
        enters: ['reject:PROJECT_PROPOSE_REQUIRES_BOT'],
        build: () => ({
          commands: [
            {
              kind: 'create',
              actor: 'person',
              name: 'Garden',
              status: 'proposed',
              openTasks: 0,
            },
          ],
        }),
      },
      {
        name: 'done-blocked-by-open-tasks',
        enters: ['create-working', 'reject:PROJECT_HAS_OPEN_TASKS'],
        build: () => ({
          commands: [
            {
              kind: 'create',
              actor: 'person',
              name: 'Shed',
              status: 'active',
              openTasks: 2,
            },
            {
              kind: 'change',
              actor: 'person',
              index: 0,
              to: 'done',
              waitingOn: undefined,
              openTasksChoice: undefined,
            },
          ],
        }),
      },
      {
        name: 'done-with-complete-choice',
        enters: ['create-working', 'change-done'],
        build: () => ({
          commands: [
            {
              kind: 'create',
              actor: 'person',
              name: 'Shed',
              status: 'active',
              openTasks: 2,
            },
            {
              kind: 'change',
              actor: 'person',
              index: 0,
              to: 'done',
              waitingOn: undefined,
              openTasksChoice: 'complete',
            },
          ],
        }),
      },
      {
        name: 'bot-cannot-confirm',
        enters: ['create-proposed', 'reject:PROJECT_CONFIRM_REQUIRES_PERSON'],
        build: () => ({
          commands: [
            {
              kind: 'create',
              actor: 'bot',
              name: 'Harbor',
              status: 'proposed',
              openTasks: 0,
            },
            {
              kind: 'confirm',
              actor: 'bot',
              index: 0,
              to: 'active',
              waitingOn: undefined,
            },
          ],
        }),
      },
    ],
  },
  model: (plan) => modelLifecycle(plan),
  reached: (_plan, _trace, expected) => expected.reaches,
  driver: driveLifecycle,
  check: checkLifecycle,
  calibrations: [
    {
      name: 'flip-first-accept-to-reject',
      law: 'project-proposal-lifecycle.decides',
      difference: /observed value differs|owed value/,
      history: { constructed: 'propose-then-confirm' },
      corrupt: (trace) => {
        const outcomesObs = trace.find((o) => o.checkpoint === 'outcomes');
        if (!outcomesObs || !Array.isArray(outcomesObs.value)) return undefined;
        const flipped = (outcomesObs.value as Outcome[]).map((outcome, index) =>
          index === 0 ? { accepted: false as const, error: 'CALIBRATION_FLIP' } : outcome
        );
        return trace.map((o) =>
          o.checkpoint === 'outcomes' ? { checkpoint: 'outcomes', value: flipped } : o
        );
      },
    },
  ],
});
