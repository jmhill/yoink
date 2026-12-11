/**
 * Serial queue for the task quick-add box.
 *
 * Enter stays in the field while a save is in flight. Each accepted title
 * is its own item. Saves start at the head only, so a fast series lands in
 * the order it was typed. A second submit of the same title is ignored until
 * the field changes, which drops an accidental double Enter without blocking
 * the next item.
 */

export type TaskCreateDraft = {
  title: string;
  dueDate?: string;
  assigneeId?: string;
  listId?: string;
  projectId?: string;
};

export type QueuedTaskCreate = {
  id: string;
  draft: TaskCreateDraft;
};

export type TaskCreateQueue = {
  /** Accepted creates, oldest first. The head is in flight when `running` is set. */
  items: readonly QueuedTaskCreate[];
  running: boolean;
  /** Title of the submit just accepted. A repeat is ignored until the field changes. */
  blockedTitle: string | null;
};

export type OutgoingPlacement = 'append' | 'prepend';

export function emptyTaskCreateQueue(): TaskCreateQueue {
  return { items: [], running: false, blockedTitle: null };
}

const draftFrom = (raw: TaskCreateDraft, title: string): TaskCreateDraft => ({
  title,
  ...(raw.dueDate !== undefined ? { dueDate: raw.dueDate } : {}),
  ...(raw.assigneeId !== undefined ? { assigneeId: raw.assigneeId } : {}),
  ...(raw.listId !== undefined ? { listId: raw.listId } : {}),
  ...(raw.projectId !== undefined ? { projectId: raw.projectId } : {}),
});

/**
 * Piles show open order, first typed at the top. Boards show newest first.
 */
export function outgoingTaskPlacement(onPile: boolean): OutgoingPlacement {
  return onPile ? 'append' : 'prepend';
}

/**
 * Call this from the field's change handler, not when the submit handler
 * clears the box. Clearing is not an edit, so a second Enter of the same
 * title is still blocked until the person types.
 */
export function noteTaskCreateFieldEdited(
  queue: TaskCreateQueue,
  rawTitle: string
): TaskCreateQueue {
  if (queue.blockedTitle === null || rawTitle.trim() === queue.blockedTitle) {
    return queue;
  }
  return { ...queue, blockedTitle: null };
}

export function unblockTaskCreate(queue: TaskCreateQueue): TaskCreateQueue {
  if (queue.blockedTitle === null) {
    return queue;
  }
  return { ...queue, blockedTitle: null };
}

export function enqueueTaskCreate(
  queue: TaskCreateQueue,
  options: { draft: TaskCreateDraft; id: string }
): { queue: TaskCreateQueue; accepted: QueuedTaskCreate | null } {
  const title = options.draft.title.trim();
  if (title.length === 0 || queue.blockedTitle === title) {
    return { queue, accepted: null };
  }
  const accepted: QueuedTaskCreate = {
    id: options.id,
    draft: draftFrom(options.draft, title),
  };
  return {
    queue: {
      items: [...queue.items, accepted],
      running: queue.running,
      blockedTitle: title,
    },
    accepted,
  };
}

/** The head, when nothing is in flight. */
export function taskCreateToStart(queue: TaskCreateQueue): QueuedTaskCreate | null {
  if (queue.running) {
    return null;
  }
  return queue.items[0] ?? null;
}

export function markTaskCreateRunning(queue: TaskCreateQueue, id: string): TaskCreateQueue {
  const head = queue.items[0];
  if (queue.running || head === undefined || head.id !== id) {
    return queue;
  }
  return { ...queue, running: true };
}

export function settleTaskCreate(queue: TaskCreateQueue, id: string): TaskCreateQueue {
  const head = queue.items[0];
  if (head === undefined || head.id !== id) {
    return queue;
  }
  return {
    ...queue,
    items: queue.items.slice(1),
    running: false,
  };
}

/**
 * Put a failed title back only when the box is empty. A draft typed since
 * the submit stays put. `unblock` lets Enter retry the restored title.
 */
export function fieldAfterFailedCreate(
  currentField: string,
  failedTitle: string
): { title: string; unblock: boolean } {
  if (currentField.trim().length > 0) {
    return { title: currentField, unblock: false };
  }
  return { title: failedTitle, unblock: true };
}

/**
 * Tasks still waiting on the server, placed in the order the list uses.
 * Pending items are in typed order. Prepend shows the newest of those first.
 */
export function mergeOutgoingTasks<T extends { id: string }>(options: {
  serverTasks: readonly T[];
  outgoing: readonly T[];
  placement: OutgoingPlacement;
}): T[] {
  const serverIds = new Set(options.serverTasks.map((task) => task.id));
  const pending = options.outgoing.filter((task) => !serverIds.has(task.id));
  if (options.placement === 'prepend') {
    return [...pending].reverse().concat(options.serverTasks);
  }
  return [...options.serverTasks, ...pending];
}

export type ListCacheInsert =
  | { status: 'missing' }
  | { status: 'present' }
  | { status: 'inserted'; cache: unknown };

/**
 * Insert a saved task into a list cache.
 * `missing` means there is no task list to update yet.
 * `present` means that id is already in the list.
 */
export function listCacheWithCreatedTask<TTask extends { id: string }>(
  previous: unknown,
  task: TTask,
  placement: OutgoingPlacement
): ListCacheInsert {
  if (typeof previous !== 'object' || previous === null || !('tasks' in previous)) {
    return { status: 'missing' };
  }
  const list = previous as { tasks?: unknown; total?: number };
  if (!Array.isArray(list.tasks)) {
    return { status: 'missing' };
  }
  const tasks = list.tasks as TTask[];
  if (tasks.some((item) => item.id === task.id)) {
    return { status: 'present' };
  }
  const nextTasks = placement === 'append' ? [...tasks, task] : [task, ...tasks];
  const total = (typeof list.total === 'number' ? list.total : tasks.length) + 1;
  return { status: 'inserted', cache: { ...list, tasks: nextTasks, total } };
}
