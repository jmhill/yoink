import { describe, expect, it } from 'vitest';
import {
  emptyTaskCreateQueue,
  enqueueTaskCreate,
  fieldAfterFailedCreate,
  listCacheWithCreatedTask,
  markTaskCreateRunning,
  mergeOutgoingTasks,
  noteTaskCreateFieldEdited,
  outgoingTaskPlacement,
  settleTaskCreate,
  taskCreateToStart,
  unblockTaskCreate,
  type TaskCreateDraft,
  type TaskCreateQueue,
} from './task-create-queue';

const milk = (title = 'Milk'): TaskCreateDraft => ({
  title,
  listId: '11111111-1111-4111-8111-111111111111',
});

const accept = (queue: TaskCreateQueue, title: string, id: string) =>
  enqueueTaskCreate(queue, { draft: milk(title), id });

describe('task create queue', () => {
  it('rejects a blank title', () => {
    const blank = accept(emptyTaskCreateQueue(), '   ', 'a');
    expect(blank.accepted).toBeNull();
    expect(blank.queue.items).toEqual([]);
  });

  it('blocks a second submit of the same title until the field changes', () => {
    const first = accept(emptyTaskCreateQueue(), '  Milk  ', 'a');
    expect(first.accepted?.draft.title).toBe('Milk');
    const repeat = accept(first.queue, 'Milk', 'b');
    expect(repeat.accepted).toBeNull();
    expect(repeat.queue.items).toHaveLength(1);

    const edited = noteTaskCreateFieldEdited(first.queue, 'Mi');
    const again = accept(edited, 'Milk', 'b');
    expect(again.accepted?.id).toBe('b');
    expect(again.queue.items.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('accepts a different title while the first save is still queued', () => {
    const first = accept(emptyTaskCreateQueue(), 'Milk', 'a');
    const running = markTaskCreateRunning(first.queue, 'a');
    const second = accept(running, 'Eggs', 'b');
    expect(second.accepted?.draft.title).toBe('Eggs');
    expect(second.queue.running).toBe(true);
    expect(second.queue.items.map((item) => item.draft.title)).toEqual(['Milk', 'Eggs']);
    expect(taskCreateToStart(second.queue)).toBeNull();
  });

  it('starts only the head, then the next item after that one settles', () => {
    const first = accept(emptyTaskCreateQueue(), 'Milk', 'a');
    const second = accept(first.queue, 'Eggs', 'b');
    expect(taskCreateToStart(second.queue)?.id).toBe('a');

    const running = markTaskCreateRunning(second.queue, 'a');
    expect(taskCreateToStart(running)).toBeNull();
    expect(markTaskCreateRunning(running, 'b')).toBe(running);

    const settled = settleTaskCreate(running, 'a');
    expect(settled.running).toBe(false);
    expect(taskCreateToStart(settled)?.id).toBe('b');
    expect(settleTaskCreate(settled, 'a')).toBe(settled);
  });

  it('keeps the repeat block until the field value actually changes', () => {
    const first = accept(emptyTaskCreateQueue(), 'Milk', 'a');
    expect(noteTaskCreateFieldEdited(first.queue, 'Milk')).toBe(first.queue);
    expect(noteTaskCreateFieldEdited(first.queue, '').blockedTitle).toBeNull();
  });

  it('unblocks a restored title so Enter can retry it', () => {
    const first = accept(emptyTaskCreateQueue(), 'Milk', 'a');
    const open = unblockTaskCreate(first.queue);
    expect(open.blockedTitle).toBeNull();
    const retry = accept(open, 'Milk', 'c');
    expect(retry.accepted?.id).toBe('c');
    expect(unblockTaskCreate(emptyTaskCreateQueue())).toEqual(emptyTaskCreateQueue());
  });
});

describe('field after a failed create', () => {
  it('restores the failed title when the box is empty', () => {
    expect(fieldAfterFailedCreate('', 'Milk')).toEqual({ title: 'Milk', unblock: true });
    expect(fieldAfterFailedCreate('   ', 'Milk')).toEqual({ title: 'Milk', unblock: true });
  });

  it('keeps a draft typed since the failed item was submitted', () => {
    expect(fieldAfterFailedCreate('Eggs', 'Milk')).toEqual({ title: 'Eggs', unblock: false });
  });
});

describe('outgoing task order', () => {
  it('appends on a pile and prepends newest-first on a board', () => {
    expect(outgoingTaskPlacement(true)).toBe('append');
    expect(outgoingTaskPlacement(false)).toBe('prepend');
  });

  it('appends pending titles in typed order and skips ids the server already has', () => {
    const server = [{ id: 'saved-milk' }];
    const outgoing = [{ id: 'saved-milk' }, { id: 'temp-eggs' }, { id: 'temp-bread' }];
    expect(
      mergeOutgoingTasks({ serverTasks: server, outgoing, placement: 'append' }).map(
        (task) => task.id
      )
    ).toEqual(['saved-milk', 'temp-eggs', 'temp-bread']);
  });

  it('shows the newest pending board item first', () => {
    const server = [{ id: 'old' }];
    const outgoing = [{ id: 'temp-a' }, { id: 'temp-b' }];
    expect(
      mergeOutgoingTasks({ serverTasks: server, outgoing, placement: 'prepend' }).map(
        (task) => task.id
      )
    ).toEqual(['temp-b', 'temp-a', 'old']);
  });

  it('inserts a saved task into the list cache without duplicating it', () => {
    const previous = { tasks: [{ id: 'old' }], total: 4, hasMore: false };
    const appended = listCacheWithCreatedTask(previous, { id: 'new' }, 'append');
    expect(appended.status).toBe('inserted');
    if (appended.status !== 'inserted') {
      return;
    }
    const cache = appended.cache as {
      tasks: { id: string }[];
      total: number;
      hasMore: boolean;
    };
    expect(cache.tasks.map((task) => task.id)).toEqual(['old', 'new']);
    expect(cache.total).toBe(5);
    expect(cache.hasMore).toBe(false);
    expect(listCacheWithCreatedTask(cache, { id: 'new' }, 'append')).toEqual({
      status: 'present',
    });

    const prepended = listCacheWithCreatedTask(previous, { id: 'new' }, 'prepend');
    expect(prepended.status).toBe('inserted');
    if (prepended.status !== 'inserted') {
      return;
    }
    expect((prepended.cache as { tasks: { id: string }[] }).tasks.map((task) => task.id)).toEqual([
      'new',
      'old',
    ]);
    expect(listCacheWithCreatedTask(undefined, { id: 'new' }, 'append')).toEqual({
      status: 'missing',
    });
    expect(listCacheWithCreatedTask({ tasks: 'nope' }, { id: 'new' }, 'append')).toEqual({
      status: 'missing',
    });
  });
});
