import type { Project, ProjectStatus } from '../model/project-document.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Actor } from '../../../../kernel/auth-context.js';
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

// --- Model (keep this table short: one-screen lifecycle rules) ---
type ActorKind = 'person' | 'bot';
type ModelProject = {
  id: string;
  name: string;
  status: ProjectStatus;
  waitingOn: string | null;
  openTasks: number;
};
type Model = { projects: ModelProject[]; seq: number };
type Real = { projects: Map<string, Project>; openTasks: Map<string, number>; seq: number };
type Outcome = { accepted: true } | { accepted: false; error: string };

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
  status: (typeof CREATE_STATUS)[number] | undefined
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
  to: (typeof CONFIRM_TO)[number],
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
  to: (typeof ASSIGNABLE)[number],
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

const assertOutcome = (
  expected: Outcome,
  result: { isOk: () => boolean; isErr: () => boolean; error?: { type: string } }
): void => {
  if (expected.accepted) {
    expect(result.isOk()).toBe(true);
    return;
  }
  expect(result.isErr()).toBe(true);
  if (result.isErr() && result.error) {
    expect(result.error.type).toBe(expected.error);
  }
};

const emptyState = (): { model: Model; real: Real } => ({
  model: { projects: [], seq: 0 },
  real: { projects: new Map(), openTasks: new Map(), seq: 0 },
});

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

const syncProject = (m: Model, r: Real, id: string, patch: Partial<ModelProject>): void => {
  const modelProject = m.projects.find((project) => project.id === id);
  const realProject = r.projects.get(id);
  if (!modelProject || !realProject) {
    throw new Error(`missing project ${id}`);
  }
  Object.assign(modelProject, patch);
  r.projects.set(id, {
    ...realProject,
    status: modelProject.status,
    name: modelProject.name,
    waitingOn: modelProject.waitingOn,
    waitingSince: modelProject.waitingOn !== null ? (realProject.waitingSince ?? '2026-09-28') : null,
  });
  r.openTasks.set(id, modelProject.openTasks);
};

class CreateCommand implements fc.Command<Model, Real> {
  constructor(
    readonly actor: ActorKind,
    readonly name: string,
    readonly status: (typeof CREATE_STATUS)[number] | undefined,
    readonly openTasks: number
  ) {}

  check = (): boolean => true;

  run(m: Model, r: Real): void {
    const expected = expectCreate(m, this.actor, this.name, this.status);
    const id = `project-${m.seq + 1}`;
    const actor = actorOf(this.actor);
    const result = decideCreateProject({
      command: {
        name: this.name,
        organizationId: ORG,
        createdById: actor.userId,
        actor,
        ...(this.status !== undefined ? { status: this.status } : {}),
      },
      existingNames: held(m),
      id,
      now: NOW,
    });
    assertOutcome(expected, result);
    if (!expected.accepted || result.isErr()) {
      return;
    }
    const status = result.value.status;
    m.seq += 1;
    r.seq += 1;
    m.projects.push({
      id,
      name: result.value.name,
      status,
      waitingOn: null,
      openTasks: this.openTasks,
    });
    r.projects.set(id, toProject(id, result.value.name, status, actor.userId));
    r.openTasks.set(id, this.openTasks);
  }

  toString = (): string =>
    `Create(${this.actor},${this.name},${this.status ?? 'default'},open=${this.openTasks})`;
}

class ConfirmCommand implements fc.Command<Model, Real> {
  constructor(
    readonly actor: ActorKind,
    readonly index: number,
    readonly to: (typeof CONFIRM_TO)[number],
    readonly waitingOn: string | undefined
  ) {}

  check = (m: Readonly<Model>): boolean => m.projects.length > 0;

  run(m: Model, r: Real): void {
    const project = pick(m.projects, this.index);
    const expected = expectConfirm(this.actor, project, this.to, this.waitingOn);
    const realProject = r.projects.get(project.id)!;
    const result = decideConfirmProposal({
      project: realProject,
      command: {
        id: project.id,
        organizationId: ORG,
        actor: actorOf(this.actor),
        status: this.to,
        ...(this.to === 'waiting' ? { waitingOn: this.waitingOn } : {}),
      },
      existingNames: held(m),
      now: NOW,
    });
    assertOutcome(expected, result);
    if (!expected.accepted || result.isErr()) {
      return;
    }
    syncProject(m, r, project.id, {
      status: result.value.statusChanged.to,
      waitingOn: result.value.statusChanged.waitingOn,
    });
  }

  toString = (): string =>
    `Confirm(${this.actor},#${this.index},${this.to},${this.waitingOn ?? '-'})`;
}

class DeclineCommand implements fc.Command<Model, Real> {
  constructor(
    readonly actor: ActorKind,
    readonly index: number
  ) {}

  check = (m: Readonly<Model>): boolean => m.projects.length > 0;

  run(m: Model, r: Real): void {
    const project = pick(m.projects, this.index);
    const expected = expectDecline(this.actor, project);
    const result = decideDeclineProposal({
      project: r.projects.get(project.id)!,
      command: { id: project.id, organizationId: ORG, actor: actorOf(this.actor) },
      now: NOW,
    });
    assertOutcome(expected, result);
    if (!expected.accepted || result.isErr()) {
      return;
    }
    syncProject(m, r, project.id, { status: 'declined', waitingOn: null });
  }

  toString = (): string => `Decline(${this.actor},#${this.index})`;
}

class RestoreCommand implements fc.Command<Model, Real> {
  constructor(
    readonly actor: ActorKind,
    readonly index: number
  ) {}

  check = (m: Readonly<Model>): boolean => m.projects.length > 0;

  run(m: Model, r: Real): void {
    const project = pick(m.projects, this.index);
    const expected = expectRestore(m, this.actor, project);
    const result = decideRestoreProposal({
      project: r.projects.get(project.id)!,
      command: { id: project.id, organizationId: ORG, actor: actorOf(this.actor) },
      existingNames: held(m),
      now: NOW,
    });
    assertOutcome(expected, result);
    if (!expected.accepted || result.isErr()) {
      return;
    }
    syncProject(m, r, project.id, { status: 'proposed', waitingOn: null });
  }

  toString = (): string => `Restore(${this.actor},#${this.index})`;
}

class ChangeStatusCommand implements fc.Command<Model, Real> {
  constructor(
    readonly actor: ActorKind,
    readonly index: number,
    readonly to: (typeof ASSIGNABLE)[number],
    readonly waitingOn: string | undefined,
    readonly openTasksChoice: 'complete' | 'remove' | undefined
  ) {}

  check = (m: Readonly<Model>): boolean => m.projects.length > 0;

  run(m: Model, r: Real): void {
    const project = pick(m.projects, this.index);
    const expected = expectChange(
      this.actor,
      project,
      this.to,
      this.waitingOn,
      this.openTasksChoice
    );
    const result = decideChangeProjectStatus({
      project: r.projects.get(project.id)!,
      openTaskCount: r.openTasks.get(project.id) ?? 0,
      command: {
        id: project.id,
        organizationId: ORG,
        status: this.to,
        actor: actorOf(this.actor),
        ...(this.waitingOn !== undefined ? { waitingOn: this.waitingOn } : {}),
        ...(this.openTasksChoice !== undefined ? { openTasks: this.openTasksChoice } : {}),
      },
      now: NOW,
    });
    assertOutcome(expected, result);
    if (!expected.accepted || result.isErr()) {
      return;
    }
    if (result.value.type === 'unchanged') {
      return;
    }
    const event = result.value.event;
    if (event.type === 'ProjectWaitingChanged') {
      syncProject(m, r, project.id, {
        status: 'waiting',
        waitingOn: event.waitingOn,
      });
      return;
    }
    syncProject(m, r, project.id, {
      status: event.to,
      waitingOn: event.waitingOn,
    });
  }

  toString = (): string =>
    `Change(${this.actor},#${this.index},${this.to},${this.waitingOn ?? '-'},${this.openTasksChoice ?? '-'})`;
}

const commands = [
  fc
    .record({
      actor: fc.constantFrom('person', 'bot' as const),
      name: fc.constantFrom(...NAMES),
      status: fc.option(fc.constantFrom(...CREATE_STATUS), { nil: undefined }),
      openTasks: fc.nat({ max: 3 }),
    })
    .map(
      ({ actor, name, status, openTasks }) => new CreateCommand(actor, name, status, openTasks)
    ),
  fc
    .record({
      actor: fc.constantFrom('person', 'bot' as const),
      index: fc.nat({ max: 7 }),
      to: fc.constantFrom(...CONFIRM_TO),
      waitingOn: fc.option(fc.constantFrom('Mike', 'Pat', ''), { nil: undefined }),
    })
    .map(
      ({ actor, index, to, waitingOn }) => new ConfirmCommand(actor, index, to, waitingOn)
    ),
  fc
    .record({
      actor: fc.constantFrom('person', 'bot' as const),
      index: fc.nat({ max: 7 }),
    })
    .map(({ actor, index }) => new DeclineCommand(actor, index)),
  fc
    .record({
      actor: fc.constantFrom('person', 'bot' as const),
      index: fc.nat({ max: 7 }),
    })
    .map(({ actor, index }) => new RestoreCommand(actor, index)),
  fc
    .record({
      actor: fc.constantFrom('person', 'bot' as const),
      index: fc.nat({ max: 7 }),
      to: fc.constantFrom(...ASSIGNABLE),
      waitingOn: fc.option(fc.constantFrom('Mike', 'Pat'), { nil: undefined }),
      openTasksChoice: fc.option(fc.constantFrom('complete', 'remove' as const), {
        nil: undefined,
      }),
    })
    .map(
      ({ actor, index, to, waitingOn, openTasksChoice }) =>
        new ChangeStatusCommand(actor, index, to, waitingOn, openTasksChoice)
    ),
];

describe('project proposal lifecycle model', () => {
  it('level 1: decide commands match the plain table model', () => {
    fc.assert(
      fc.property(fc.commands(commands, { maxCommands: 40, size: '+1' }), (cmds) => {
        fc.modelRun(emptyState, cmds);
      }),
      { numRuns: 80 }
    );
  });
});
