import { createFileRoute, Link, redirect, useSearch, useNavigate } from '@tanstack/react-router';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { z } from 'zod';
import { Button } from '@yoink/ui-base/components/button';
import { Input } from '@yoink/ui-base/components/input';
import { Card, CardContent } from '@yoink/ui-base/components/card';
import { Tabs, TabsList, TabsTrigger } from '@yoink/ui-base/components/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@yoink/ui-base/components/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@yoink/ui-base/components/select';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  authClient,
  captureClient,
  isNetworkFailure,
  listClient,
  organizationClient,
  projectClient,
  webTaskClient,
} from '@/api/client';
import { localCalendarDate, viewerTimeZone } from '@/lib/viewer-today';
import {
  cancelLiveQueries,
  invalidateLiveQueries,
  isBlockingQueryFailure,
} from '@/lib/live-query';
import { memberLabel } from '@/api/auth';
import { CheckSquare, Calendar, CalendarClock, ChevronLeft, List, CheckCheck, AlertCircle, User } from 'lucide-react';
import { Header } from '@/components/header';
import { MobileTasksRailDrawer } from '@/components/mobile-tasks-rail-drawer';
import { PlaceHeading } from '@/components/place-heading';
import { ErrorState } from '@/components/error-state';
import { TaskCard } from '@/components/task-card';
import { SortablePileList } from '@/components/sortable-pile-list';
import { TaskEditModal } from '@/components/task-edit-modal';
import { AnimatedList, AnimatedListItem, type ExitDirection } from '@/components/animated-list';
import { toast } from 'sonner';
import { PILE_SAFETY_CAP, TaskFilterSchema, type Task, type TaskFilter } from '@yoink/api-contracts';
import { isOptimisticTask } from '@/lib/is-optimistic-task';
import { useOpenTaskMutations } from '@/lib/use-open-task-mutations';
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
  type OutgoingPlacement,
  type QueuedTaskCreate,
  type TaskCreateDraft,
  type TaskCreateQueue,
} from '@/lib/task-create-queue';
import { useWorkListCountHold } from '@/lib/work-list-open-counts';
import {
  LoadMoreButton,
  isTaskHistoryData,
  mapTaskHistoryPageItems,
  useCompletedTaskPages,
} from '@/lib/use-history-pages';
import {
  ALL_PILE_OVERVIEW,
  ALL_PILE_UNLISTED,
  groupAllTasksByPile,
  listIdForCreateTask,
  parsePileScreen,
  showsCreateTaskListPicker,
  tasksBoardLanding,
  tasksBoardSearchEquals,
  type AllPileGroup,
  type NamedListRef,
} from '@/lib/all-tasks-piles';
import { TASK_SURFACE_TEST_ID } from '@/lib/inbox-pane';
import {
  TASK_PLACE_SUBCOPY_TEST_ID,
  taskPlaceFromBoard,
  taskPlaceHeading,
  taskPlaceSubcopy,
} from '@/lib/task-place';

/**
 * Helper to get today's date in YYYY-MM-DD format
 */
const getTodayStr = () => localCalendarDate(new Date());

/**
 * Split tasks into overdue and due today for the Today view
 */
const splitTodayTasks = (tasks: Task[]): { overdue: Task[]; dueToday: Task[] } => {
  const todayStr = getTodayStr();
  const overdue: Task[] = [];
  const dueToday: Task[] = [];

  for (const task of tasks) {
    if (task.dueDate && task.dueDate < todayStr) {
      overdue.push(task);
    } else {
      dueToday.push(task);
    }
  }

  return { overdue, dueToday };
};

const searchSchema = z.object({
  filter: TaskFilterSchema.optional(),
  pile: z.union([z.literal(ALL_PILE_OVERVIEW), z.literal(ALL_PILE_UNLISTED), z.string().uuid()]).optional(),
});

const UNKNOWN_LIST_ID = '00000000-0000-0000-0000-000000000000';

const isOpenTaskList = (
  value: unknown
): value is { tasks: Task[]; total?: number } =>
  typeof value === 'object' &&
  value !== null &&
  'tasks' in value &&
  Array.isArray(value.tasks);

export const Route = createFileRoute('/_authenticated/tasks')({
  validateSearch: searchSchema,
  beforeLoad: ({ search }) => {
    const next = tasksBoardLanding(search);
    if (!tasksBoardSearchEquals(search, next)) {
      throw redirect({
        to: '/tasks',
        search: next,
      });
    }
  },
  component: TasksPage,
});

type TodayTaskListProps = {
  tasks: Task[];
  namedLists: NamedListRef[];
  exitDirections: Record<string, ExitDirection>;
  onComplete: (id: string) => void;
  onUncomplete: (id: string) => void;
  onEdit: (task: Task) => void;
  isLoading: boolean;
  assigneeLabel: (task: Task) => string | undefined;
  listLabel: (task: Task) => string | undefined;
};

/**
 * Today is a deadline view: overdue vs due today on the outside, then
 * named list plus unlisted inside each. No reorder.
 */
function TodayTaskList({
  tasks,
  namedLists,
  exitDirections,
  onComplete,
  onUncomplete,
  onEdit,
  isLoading,
  assigneeLabel,
  listLabel,
}: TodayTaskListProps) {
  const { overdue, dueToday } = splitTodayTasks(tasks);
  const overdueGroups = groupAllTasksByPile(overdue, namedLists);
  const dueTodayGroups = groupAllTasksByPile(dueToday, namedLists);

  const renderPileTasks = (group: AllPileGroup) => (
    <AnimatedList>
      {group.tasks.map((task) => (
        <AnimatedListItem
          key={task.id}
          id={task.id}
          exitDirection={exitDirections[task.id] ?? 'right'}
        >
          <TaskCard
            task={task}
            onComplete={onComplete}
            onUncomplete={onUncomplete}
            onEdit={onEdit}
            isLoading={isLoading}
            assigneeLabel={assigneeLabel(task)}
            listLabel={listLabel(task)}
          />
        </AnimatedListItem>
      ))}
    </AnimatedList>
  );

  return (
    <div className="space-y-6">
      {overdueGroups.length > 0 && (
        <div data-today-section="overdue">
          <div className="mb-2 flex items-center gap-2 text-destructive">
            <AlertCircle className="h-4 w-4" />
            <span className="text-sm font-medium">Overdue</span>
          </div>
          <PileGroupList groups={overdueGroups}>{renderPileTasks}</PileGroupList>
        </div>
      )}

      {dueTodayGroups.length > 0 && (
        <div data-today-section="due-today">
          <div className="mb-2 flex items-center gap-2 text-orange-600 dark:text-orange-400">
            <Calendar className="h-4 w-4" />
            <span className="text-sm font-medium">Due Today</span>
          </div>
          <PileGroupList groups={dueTodayGroups}>{renderPileTasks}</PileGroupList>
        </div>
      )}
    </div>
  );
}

type PileGroupListProps = {
  groups: AllPileGroup[];
  children: (group: AllPileGroup) => ReactNode;
};

/**
 * Named-list (plus unlisted) groups for overview views. Only piles with
 * tasks in the current result set are shown. No reorder.
 */
function PileGroupList({ groups, children }: PileGroupListProps) {
  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <div
          key={group.key}
          data-pile-group={group.kind}
          data-pile-name={group.name}
        >
          <div className="mb-2 flex items-center gap-2 text-muted-foreground">
            <List className="h-4 w-4" />
            <span className="text-sm font-medium">{group.name}</span>
          </div>
          {children(group)}
        </div>
      ))}
    </div>
  );
}

/** Radix Select forbids an empty item value; map to/from the unlisted create state. */
const UNLISTED_VALUE = 'unlisted';

type PendingCreate = {
  id: string;
  task: Task;
  viewKey: string;
  queryKey: string[];
  placement: OutgoingPlacement;
};

function TasksPage() {
  const { filter, pile } = useSearch({ from: '/_authenticated/tasks' });
  const navigate = useNavigate();
  const boardFilter: TaskFilter = filter ?? 'today';
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskListId, setNewTaskListId] = useState('');
  const [newTaskProjectId, setNewTaskProjectId] = useState('');
  const [exitDirections, setExitDirections] = useState<Record<string, ExitDirection>>({});
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [isReordering, setIsReordering] = useState(false);
  const [pendingCreates, setPendingCreates] = useState<PendingCreate[]>([]);
  const pendingRef = useRef<PendingCreate[]>([]);
  const queueRef = useRef<TaskCreateQueue>(emptyTaskCreateQueue());
  const titleRef = useRef('');
  const drainingRef = useRef(false);
  const queryClient = useQueryClient();
  const workListCounts = useWorkListCountHold(queryClient);
  const allPile = parsePileScreen(pile);
  const namedPileId = allPile?.kind === 'named' ? allPile.listId : undefined;
  const showsPileGroups =
    allPile === null &&
    (boardFilter === 'today' || boardFilter === 'upcoming' || boardFilter === 'mine');

  const { data: sourceCaptureData, isPending: isLoadingCapture } = useQuery({
    queryKey: ['capture', editingTask?.captureId ?? ''],
    queryFn: () => captureClient.get({ id: editingTask?.captureId ?? '' }),
    enabled: !!editingTask?.captureId,
    refetchInterval: false,
  });
  const sourceCapture = sourceCaptureData ?? null;

  const { data: sessionData } = useQuery({
    queryKey: ['session'],
    queryFn: () => authClient.session(),
    refetchInterval: false,
  });
  const organizationId = sessionData?.organizationId;
  const currentUserId = sessionData?.user.id;

  const membersQuery = useQuery({
    queryKey: ['organization-members', organizationId ?? ''],
    queryFn: () => organizationClient.listMembers({ organizationId: organizationId ?? '' }),
    enabled: Boolean(organizationId),
    refetchInterval: false,
  });
  const members = membersQuery.data?.members ?? [];

  useEffect(() => {
    if (editingTask) {
      void membersQuery.refetch();
    }
  }, [editingTask, membersQuery.refetch]);

  useEffect(() => {
    setIsReordering(false);
  }, [pile, filter]);

  const assigneeLabelFor = (task: Task): string | undefined => {
    if (!task.assigneeId) return undefined;
    const member = members.find((m) => m.userId === task.assigneeId);
    return member ? memberLabel(member) : task.assigneeId;
  };

  const { data: listsData, isPending: listsPending } = useQuery({
    queryKey: ['lists'],
    queryFn: () => listClient.list({ limit: PILE_SAFETY_CAP }),
  });
  const namedLists = listsData?.lists ?? [];
  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectClient.list({ limit: PILE_SAFETY_CAP }),
    refetchInterval: false,
  });
  const projects = projectsData?.projects ?? [];
  const pickableProjects = projects.filter(
    (project) =>
      project.status !== 'done' &&
      project.status !== 'proposed' &&
      project.status !== 'declined'
  );
  const namedPileList =
    allPile?.kind === 'named'
      ? namedLists.find((list) => list.id === allPile.listId)
      : undefined;
  const namedPileMissing =
    allPile?.kind === 'named' &&
    listsData !== undefined &&
    !namedPileList;

  const listLabelFor = (task: Task): string | undefined => {
    if (!task.listId) return undefined;
    const list = namedLists.find((item) => item.id === task.listId);
    return list ? list.name : undefined;
  };

  const boardQueryEnabled = allPile === null;
  const completedBoard = boardQueryEnabled && boardFilter === 'completed';
  const liveBoard = boardQueryEnabled && boardFilter !== 'completed';
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['tasks', boardFilter],
    queryFn: () =>
      webTaskClient.list({
        filter: boardFilter,
        limit: PILE_SAFETY_CAP,
        timeZone: viewerTimeZone(),
      }),
    enabled: liveBoard,
  });
  const completedPages = useCompletedTaskPages(completedBoard);

  const {
    data: namedPileData,
    isPending: namedPilePending,
    error: namedPileError,
    refetch: refetchNamedPile,
  } = useQuery({
    queryKey: ['lists', namedPileId ?? 'none', 'tasks'],
    queryFn: () =>
      listClient.listOpenTasks({
        id: namedPileId ?? UNKNOWN_LIST_ID,
        limit: PILE_SAFETY_CAP,
      }),
    enabled: Boolean(namedPileId) && !namedPileMissing,
  });

  const {
    data: unlistedPileData,
    isPending: unlistedPilePending,
    error: unlistedPileError,
    refetch: refetchUnlistedPile,
  } = useQuery({
    queryKey: ['unlisted', 'tasks'],
    queryFn: () => listClient.listUnlistedOpenTasks({ limit: PILE_SAFETY_CAP }),
    enabled: allPile?.kind === 'unlisted',
  });

  const reorderNamedMutation = useMutation({
    mutationFn: (input: Parameters<typeof listClient.reorderOpenTasks>[0]) =>
      listClient.reorderOpenTasks(input),
    onMutate: async ({ taskIds }) => {
      await cancelLiveQueries(queryClient);
      if (!namedPileId) {
        return {};
      }
      const queryKey = ['lists', namedPileId, 'tasks'];
      const previous = queryClient.getQueryData(queryKey);
      if (isOpenTaskList(previous)) {
        const byId = new Map(previous.tasks.map((task) => [task.id, task]));
        const tasks = taskIds
          .map((id) => byId.get(id))
          .filter((task): task is Task => task !== undefined);
        queryClient.setQueryData(queryKey, {
          ...previous,
          tasks,
        });
      }
      return { previous, queryKey };
    },
    onSuccess: (result) => {
      if (namedPileId) {
        queryClient.setQueryData(['lists', namedPileId, 'tasks'], result);
      }
      toast.success('Order updated');
    },
    onError: (err, _variables, context) => {
      if (context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
      if (isNetworkFailure(err)) {
        toast.error('Network error. Please check your connection.');
        return;
      }
      toast.error('Failed to change order');
    },
    onSettled: () => {
      void invalidateLiveQueries(queryClient);
    },
  });

  const reorderUnlistedMutation = useMutation({
    mutationFn: (input: Parameters<typeof listClient.reorderUnlistedOpenTasks>[0]) =>
      listClient.reorderUnlistedOpenTasks(input),
    onMutate: async ({ taskIds }) => {
      await cancelLiveQueries(queryClient);
      const queryKey = ['unlisted', 'tasks'];
      const previous = queryClient.getQueryData(queryKey);
      if (isOpenTaskList(previous)) {
        const byId = new Map(previous.tasks.map((task) => [task.id, task]));
        const tasks = taskIds
          .map((id) => byId.get(id))
          .filter((task): task is Task => task !== undefined);
        queryClient.setQueryData(queryKey, {
          ...previous,
          tasks,
        });
      }
      return { previous, queryKey };
    },
    onSuccess: (result) => {
      queryClient.setQueryData(['unlisted', 'tasks'], result);
      toast.success('Order updated');
    },
    onError: (err, _variables, context) => {
      if (context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
      if (isNetworkFailure(err)) {
        toast.error('Network error. Please check your connection.');
        return;
      }
      toast.error('Failed to change order');
    },
    onSettled: () => {
      void invalidateLiveQueries(queryClient);
    },
  });

  const displayedTasksQueryKey = (): string[] => {
    if (namedPileId) {
      return ['lists', namedPileId, 'tasks'];
    }
    if (allPile?.kind === 'unlisted') {
      return ['unlisted', 'tasks'];
    }
    return ['tasks', boardFilter];
  };

  const rememberPending = (next: PendingCreate[]) => {
    pendingRef.current = next;
    setPendingCreates(next);
  };

  const setTitle = (value: string) => {
    titleRef.current = value;
    setNewTaskTitle(value);
  };

  const createViewKey = (): string => {
    if (allPile?.kind === 'named') {
      return `named:${allPile.listId}`;
    }
    if (allPile?.kind === 'unlisted') {
      return 'unlisted';
    }
    return `board:${boardFilter}`;
  };

  const optimisticTask = (tempId: string, draft: TaskCreateDraft): Task => ({
    id: tempId,
    organizationId: 'temp',
    createdById: 'temp',
    title: draft.title,
    createdAt: new Date().toISOString(),
    lastChangedAt: new Date().toISOString(),
    lastChangedBy: null,
    completedBy: null,
    ...(draft.dueDate !== undefined ? { dueDate: draft.dueDate } : {}),
    ...(draft.assigneeId !== undefined ? { assigneeId: draft.assigneeId } : {}),
    ...(draft.listId !== undefined ? { listId: draft.listId } : {}),
    ...(draft.projectId !== undefined ? { projectId: draft.projectId } : {}),
  });

  const saveQueuedCreate = async (item: QueuedTaskCreate): Promise<void> => {
    const pending = pendingRef.current.find((entry) => entry.id === item.id);
    if (!pending) {
      return;
    }
    try {
      const created = await webTaskClient.create({
        title: item.draft.title,
        ...(item.draft.dueDate !== undefined ? { dueDate: item.draft.dueDate } : {}),
        ...(item.draft.assigneeId !== undefined ? { assigneeId: item.draft.assigneeId } : {}),
        ...(item.draft.listId !== undefined ? { listId: item.draft.listId } : {}),
        ...(item.draft.projectId !== undefined ? { projectId: item.draft.projectId } : {}),
      });
      await cancelLiveQueries(queryClient);
      const inserted = listCacheWithCreatedTask(
        queryClient.getQueryData(pending.queryKey),
        created,
        pending.placement
      );
      const nextPending =
        inserted.status === 'missing'
          ? pendingRef.current.map((entry) =>
              entry.id === item.id ? { ...entry, task: created } : entry
            )
          : pendingRef.current.filter((entry) => entry.id !== item.id);
      // The cache write notifies React on a timer. Flushing the pending
      // removal in the same commit keeps the saved row from appearing
      // beside its temporary row.
      flushSync(() => {
        if (inserted.status === 'inserted') {
          queryClient.setQueryData(pending.queryKey, inserted.cache);
        }
        rememberPending(nextPending);
      });
      toast.success('Task created');
    } catch (err) {
      workListCounts.drop(item.id);
      rememberPending(pendingRef.current.filter((entry) => entry.id !== item.id));
      const nextField = fieldAfterFailedCreate(titleRef.current, item.draft.title);
      if (nextField.unblock) {
        queueRef.current = unblockTaskCreate(queueRef.current);
      }
      setTitle(nextField.title);
      if (isNetworkFailure(err)) {
        toast.error('Network error. Please check your connection.');
      } else {
        toast.error('Failed to create task');
      }
    }
  };

  const drainCreates = async (): Promise<void> => {
    if (drainingRef.current) {
      return;
    }
    drainingRef.current = true;
    try {
      for (;;) {
        const next = taskCreateToStart(queueRef.current);
        if (!next) {
          return;
        }
        queueRef.current = markTaskCreateRunning(queueRef.current, next.id);
        try {
          await saveQueuedCreate(next);
        } finally {
          queueRef.current = settleTaskCreate(queueRef.current, next.id);
          await workListCounts.releaseIfIdle(() => queueRef.current.items.length === 0);
          void invalidateLiveQueries(queryClient).catch(() => undefined);
        }
      }
    } finally {
      drainingRef.current = false;
    }
  };

  const { completeMutation, deleteMutation, updateMutation } = useOpenTaskMutations(
    queryClient,
    {
      commands: webTaskClient,
      onUpdated: () => setEditingTask(null),
      mapUpdate: (tasks, queryKey, { id, body }) =>
        tasks.flatMap((task) => {
          if (task.id !== id) {
            return [task];
          }
          const nextListId = body?.listId === null ? undefined : body?.listId ?? task.listId;
          const displayedKey = displayedTasksQueryKey();
          const keyMatches =
            queryKey.length === displayedKey.length &&
            queryKey.every((part, index) => part === displayedKey[index]);
          const leftNamedPile =
            Boolean(namedPileId) && keyMatches && nextListId !== namedPileId;
          const leftUnlisted =
            allPile?.kind === 'unlisted' && keyMatches && Boolean(nextListId);
          if (leftNamedPile || leftUnlisted) {
            return [];
          }
          return [
            {
              ...task,
              title: body?.title ?? task.title,
              dueDate: body?.dueDate === null ? undefined : body?.dueDate ?? task.dueDate,
              assigneeId:
                body?.assigneeId === null ? undefined : body?.assigneeId ?? task.assigneeId,
              listId: body?.listId === null ? undefined : nextListId,
              projectId:
                body?.projectId === null ? undefined : body?.projectId ?? task.projectId,
            },
          ];
        }),
    }
  );

  // Uncomplete mutation
  const uncompleteMutation = useMutation({
    mutationFn: (input: Parameters<typeof webTaskClient.uncomplete>[0]) =>
      webTaskClient.uncomplete(input),
    onMutate: async ({ id }) => {
      await cancelLiveQueries(queryClient);
      const queryKey = displayedTasksQueryKey();
      const previousTasks = queryClient.getQueryData(queryKey);

      if (completedBoard) {
        if (isTaskHistoryData(previousTasks)) {
          queryClient.setQueryData(
            queryKey,
            mapTaskHistoryPageItems(previousTasks, (items) =>
              items.filter((task) => task.id !== id)
            )
          );
        }
        return { previousTasks, queryKey };
      }

      if (isOpenTaskList(previousTasks)) {
        queryClient.setQueryData(queryKey, {
          ...previousTasks,
          tasks: previousTasks.tasks.map((task) =>
            task.id === id ? { ...task, completedAt: undefined } : task
          ),
        });
      }

      return { previousTasks, queryKey };
    },

    onError: (err, _variables, context) => {
      if (context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previousTasks);
      }
      if (isNetworkFailure(err)) {
        toast.error('Network error. Please check your connection.');
      } else {
        toast.error('Failed to uncomplete task');
      }
    },

    onSettled: () => {
      void invalidateLiveQueries(queryClient);
    },
  });

  const handleTitleChange = (value: string) => {
    queueRef.current = noteTaskCreateFieldEdited(queueRef.current, value);
    setTitle(value);
  };

  const handleQuickAdd = (event: React.FormEvent) => {
    event.preventDefault();
    const dueDate =
      boardFilter === 'today' && !allPile ? new Date().toISOString().split('T')[0] : undefined;
    const assigneeId = boardFilter === 'mine' && !allPile ? currentUserId : undefined;
    const listId = listIdForCreateTask({ allPile, pickedListId: newTaskListId });
    const result = enqueueTaskCreate(queueRef.current, {
      id: crypto.randomUUID(),
      draft: {
        title: newTaskTitle,
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(assigneeId !== undefined ? { assigneeId } : {}),
        ...(listId !== undefined ? { listId } : {}),
        ...(newTaskProjectId !== '' ? { projectId: newTaskProjectId } : {}),
      },
    });
    queueRef.current = result.queue;
    const accepted = result.accepted;
    if (!accepted) {
      return;
    }
    const tempId = `temp-${accepted.id}`;
    workListCounts.credit({
      id: accepted.id,
      ...(accepted.draft.listId !== undefined ? { listId: accepted.draft.listId } : {}),
    });
    rememberPending([
      ...pendingRef.current,
      {
        id: accepted.id,
        task: optimisticTask(tempId, accepted.draft),
        viewKey: createViewKey(),
        queryKey: displayedTasksQueryKey(),
        placement: outgoingTaskPlacement(allPile !== null),
      },
    ]);
    setTitle('');
    void drainCreates();
  };

  const handleComplete = (id: string) => {
    completeMutation.mutate({ id });
  };

  const handleUncomplete = (id: string) => {
    uncompleteMutation.mutate({ id });
  };

  const handleDelete = (id: string) => {
    setExitDirections((prev) => ({ ...prev, [id]: 'right' }));
    deleteMutation.mutate({ id });
    setDeleteConfirmId(null);
  };

  const handleFilterChange = (newFilter: string) => {
    navigate({
      to: '/tasks',
      search: { filter: newFilter as Exclude<TaskFilter, 'all'> },
    });
  };

  const handleEdit = (task: Task) => {
    setEditingTask(task);
  };

  const handleSaveEdit = (taskId: string, updates: { title?: string; dueDate?: string | null; assigneeId?: string | null; listId?: string | null; projectId?: string | null }) => {
    updateMutation.mutate({
      id: taskId,
      body: updates,
    });
  };

  const boardTasks = completedBoard ? completedPages.items : data?.tasks ?? [];
  const namedPileTasks = namedPileData?.tasks ?? [];
  const unlistedPileTasks = unlistedPileData?.tasks ?? [];
  const canReorder = allPile?.kind === 'named' || allPile?.kind === 'unlisted';
  const serverTasks =
    allPile?.kind === 'named'
      ? namedPileTasks
      : allPile?.kind === 'unlisted'
        ? unlistedPileTasks
        : boardTasks;
  const outgoingTasks = pendingCreates
    .filter((entry) => entry.viewKey === createViewKey())
    .map((entry) => entry.task);
  const tasks = mergeOutgoingTasks({
    serverTasks,
    outgoing: outgoingTasks,
    placement: outgoingTaskPlacement(allPile !== null),
  });
  const pileGroups =
    allPile === null && (boardFilter === 'upcoming' || boardFilter === 'mine')
      ? groupAllTasksByPile(tasks, namedLists)
      : [];

  const activeData =
    allPile?.kind === 'named'
      ? namedPileData
      : allPile?.kind === 'unlisted'
        ? unlistedPileData
        : completedBoard
          ? completedPages.data
          : data;
  const activeError =
    allPile?.kind === 'named'
      ? namedPileMissing
        ? null
        : namedPileError
      : allPile?.kind === 'unlisted'
        ? unlistedPileError
        : completedBoard
          ? completedPages.error
          : error;
  const blockingError = isBlockingQueryFailure(activeError, activeData)
    ? activeError
    : null;
  const activePending =
    allPile?.kind === 'named'
      ? listsPending || (!namedPileMissing && namedPilePending)
      : allPile?.kind === 'unlisted'
        ? unlistedPilePending
        : completedBoard
          ? completedPages.isPending
          : isPending || (showsPileGroups && listsPending);
  const refetchActive = () => {
    if (allPile?.kind === 'named') {
      void refetchNamedPile();
      return;
    }
    if (allPile?.kind === 'unlisted') {
      void refetchUnlistedPile();
      return;
    }
    if (completedBoard) {
      void completedPages.refetch();
      return;
    }
    void refetch();
  };
  const serverTaskIds = new Set(serverTasks.map((task) => task.id));
  const pendingNotOnServer = outgoingTasks.filter((task) => !serverTaskIds.has(task.id)).length;
  const displayedCount =
    (allPile?.kind === 'named'
      ? namedPileData?.total ?? namedPileTasks.length
      : allPile?.kind === 'unlisted'
        ? unlistedPileData?.total ?? unlistedPileTasks.length
        : completedBoard
          ? completedPages.total
          : data?.total ?? boardTasks.length) + pendingNotOnServer;

  const reorderPending = reorderNamedMutation.isPending || reorderUnlistedMutation.isPending;
  const createsInFlight = pendingCreates.some((entry) => isOptimisticTask(entry.task));
  const isLoading =
    createsInFlight ||
    completeMutation.isPending ||
    uncompleteMutation.isPending ||
    deleteMutation.isPending ||
    reorderPending;

  const persistPileOrder = (taskIds: string[]) => {
    if (allPile?.kind === 'named') {
      reorderNamedMutation.mutate({
        id: allPile.listId,
        taskIds,
      });
      return;
    }
    if (allPile?.kind === 'unlisted') {
      reorderUnlistedMutation.mutate({
        taskIds,
      });
    }
  };

  const emptyTitle =
    allPile?.kind === 'named'
      ? 'No open tasks on this list'
      : allPile?.kind === 'unlisted'
        ? 'No open unlisted tasks'
        : boardFilter === 'today'
          ? 'No tasks for today'
          : boardFilter === 'upcoming'
            ? 'No upcoming tasks'
            : boardFilter === 'mine'
              ? 'No tasks assigned to you'
              : boardFilter === 'completed'
                ? 'No completed tasks'
                : 'No tasks yet';

  const emptyHint =
    allPile?.kind === 'named' || allPile?.kind === 'unlisted'
      ? 'Open tasks in this pile will appear here'
      : boardFilter === 'today'
        ? 'Add a task above or process a capture'
        : boardFilter === 'upcoming'
          ? 'Tasks with future due dates will appear here'
          : boardFilter === 'mine'
            ? 'Add a task above or assign one to yourself'
            : boardFilter === 'completed'
              ? 'Complete a task to see it here'
              : 'Create your first task above';

  const place = taskPlaceFromBoard({
    pile: allPile,
    filter: boardFilter,
    namedListName: namedPileList?.name,
  });

  return (
    <div
      data-testid={TASK_SURFACE_TEST_ID}
      data-task-surface=""
      className="container mx-auto max-w-2xl bg-background p-4"
    >
      <Header leading={<MobileTasksRailDrawer />} />
      {allPile !== null ? (
        <Button
          variant="ghost"
          size="sm"
          asChild
          className="-ml-2 min-h-10 text-muted-foreground md:hidden"
        >
          <Link to="/work" data-back-to-work="" aria-label="Back to Work">
            <ChevronLeft className="size-4" />
            Work
          </Link>
        </Button>
      ) : null}
      <PlaceHeading
        title={isReordering ? 'Reorder' : taskPlaceHeading(place)}
        subcopy={taskPlaceSubcopy(place, displayedCount)}
        subcopyTestId={TASK_PLACE_SUBCOPY_TEST_ID}
        action={
          canReorder && tasks.length > 0 ? (
            isReordering ? (
              <Button
                type="button"
                variant="secondary"
                data-reorder-done=""
                onClick={() => setIsReordering(false)}
              >
                Done
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                data-reorder-enter=""
                onClick={() => setIsReordering(true)}
              >
                Reorder
              </Button>
            )
          ) : null
        }
      />

      <Tabs value={filter ?? 'none'} onValueChange={handleFilterChange} className="mb-6 hidden md:block">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="today" className="flex items-center gap-1 px-2 sm:gap-2 sm:px-3">
            <Calendar className="h-4 w-4 shrink-0" />
            <span className="truncate">Today</span>
          </TabsTrigger>
          <TabsTrigger value="upcoming" className="flex items-center gap-1 px-2 sm:gap-2 sm:px-3">
            <CalendarClock className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline truncate">Upcoming</span>
            <span className="sm:hidden truncate">Soon</span>
          </TabsTrigger>
          <TabsTrigger value="mine" className="flex items-center gap-1 px-2 sm:gap-2 sm:px-3">
            <User className="h-4 w-4 shrink-0" />
            <span className="truncate">My tasks</span>
          </TabsTrigger>
          <TabsTrigger value="completed" className="flex items-center gap-1 px-2 sm:gap-2 sm:px-3">
            <CheckCheck className="h-4 w-4 shrink-0" />
            <span className="truncate">Done</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {boardFilter !== 'completed' && (
        <form onSubmit={handleQuickAdd} className="mb-6">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
            <Input
              id="create-task-title"
              value={newTaskTitle}
              onChange={(event) => handleTitleChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
                  return;
                }
                // Keep the caret in this box. Implicit submit focuses the
                // Add button, and a disabled button then drops focus.
                event.preventDefault();
                const form = event.currentTarget.form;
                if (!form || event.currentTarget.value.trim().length === 0) {
                  return;
                }
                const submitter = form.querySelector('button[type="submit"]');
                if (!(submitter instanceof HTMLButtonElement) || submitter.disabled) {
                  return;
                }
                form.requestSubmit(submitter);
              }}
              placeholder={`Add task${boardFilter === 'today' && !allPile ? ' for today' : ''}...`}
              className="min-w-0 flex-1"
            />
            <div className="flex min-w-0 gap-2">
              {showsCreateTaskListPicker(allPile) ? (
                <Select
                  value={newTaskListId || UNLISTED_VALUE}
                  onValueChange={(value) =>
                    setNewTaskListId(value === UNLISTED_VALUE ? '' : value)
                  }
                >
                  <SelectTrigger
                    id="create-task-list"
                    className="min-w-0 flex-1 sm:w-[12rem] sm:flex-none"
                  >
                    <SelectValue placeholder="No list" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNLISTED_VALUE}>No list</SelectItem>
                    {namedLists.map((list) => (
                      <SelectItem key={list.id} value={list.id}>
                        {list.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <Select
                value={newTaskProjectId || 'none'}
                onValueChange={(value) =>
                  setNewTaskProjectId(value === 'none' ? '' : value)
                }
              >
                <SelectTrigger
                  id="create-task-project"
                  className="min-w-0 flex-1 sm:w-[12rem] sm:flex-none"
                >
                  <SelectValue placeholder="No project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No project</SelectItem>
                  {pickableProjects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="submit"
                className="shrink-0"
                disabled={!newTaskTitle.trim()}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </form>
      )}

      {blockingError ? (
        <ErrorState error={blockingError} onRetry={() => refetchActive()} />
      ) : activePending ? (
        <p className="text-center text-muted-foreground">Loading...</p>
      ) : namedPileMissing ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            <List className="mx-auto mb-2 h-8 w-8" />
            <p>List not found</p>
          </CardContent>
        </Card>
      ) : tasks.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            {boardFilter === 'completed' && !allPile ? (
              <CheckCheck className="mx-auto mb-2 h-8 w-8" />
            ) : (
              <CheckSquare className="mx-auto mb-2 h-8 w-8" />
            )}
            <p>{emptyTitle}</p>
            <p className="text-sm">{emptyHint}</p>
          </CardContent>
        </Card>
      ) : allPile === null && boardFilter === 'today' ? (
        <TodayTaskList
          tasks={tasks}
          namedLists={namedLists}
          exitDirections={exitDirections}
          onComplete={handleComplete}
          onUncomplete={handleUncomplete}
          onEdit={handleEdit}
          isLoading={isLoading}
          assigneeLabel={assigneeLabelFor}
          listLabel={listLabelFor}
        />
      ) : allPile === null && (boardFilter === 'upcoming' || boardFilter === 'mine') ? (
        <PileGroupList groups={pileGroups}>
          {(group) => (
            <AnimatedList>
              {group.tasks.map((task) => (
                <AnimatedListItem
                  key={task.id}
                  id={task.id}
                  exitDirection={exitDirections[task.id] ?? 'right'}
                >
                  <TaskCard
                    task={task}
                    onComplete={handleComplete}
                    onUncomplete={handleUncomplete}
                    onEdit={handleEdit}
                    isLoading={isLoading}
                    assigneeLabel={assigneeLabelFor(task)}
                    listLabel={listLabelFor(task)}
                  />
                </AnimatedListItem>
              ))}
            </AnimatedList>
          )}
        </PileGroupList>
      ) : (
        canReorder ? (
          <SortablePileList
            tasks={tasks}
            disabled={isLoading}
            onPersistOrder={persistPileOrder}
            renderTask={(task, dragHandle) => (
              <TaskCard
                task={task}
                onComplete={handleComplete}
                onUncomplete={handleUncomplete}
                onEdit={handleEdit}
                isLoading={isLoading}
                assigneeLabel={assigneeLabelFor(task)}
                listLabel={listLabelFor(task)}
                dragHandle={dragHandle}
                reorderMode={isReordering}
              />
            )}
          />
        ) : (
        <>
        <AnimatedList>
          {tasks.map((task) => (
            <AnimatedListItem
              key={task.id}
              id={task.id}
              exitDirection={exitDirections[task.id] ?? 'right'}
            >
              <TaskCard
                task={task}
                onComplete={handleComplete}
                onUncomplete={handleUncomplete}
                onEdit={handleEdit}
                isLoading={isLoading}
                assigneeLabel={assigneeLabelFor(task)}
                listLabel={listLabelFor(task)}
              />
            </AnimatedListItem>
          ))}
        </AnimatedList>
        {completedBoard ? (
          <LoadMoreButton
            hasNextPage={Boolean(completedPages.hasNextPage)}
            isFetchingNextPage={completedPages.isFetchingNextPage}
            onLoadMore={() => void completedPages.fetchNextPage()}
          />
        ) : null}
        </>
        )
      )}

      {/* Delete confirmation dialog */}
      <Dialog open={deleteConfirmId !== null} onOpenChange={(open) => !open && setDeleteConfirmId(null)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete task?</DialogTitle>
            <DialogDescription>
              This action cannot be undone. This task will be permanently deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteConfirmId && handleDelete(deleteConfirmId)}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Task edit modal */}
      <TaskEditModal
        open={editingTask !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingTask(null);
          }
        }}
        task={editingTask}
        sourceCapture={sourceCapture}
        onSave={handleSaveEdit}
        onDelete={(id) => {
          setEditingTask(null);
          setDeleteConfirmId(id);
        }}
        isLoading={updateMutation.isPending}
        isLoadingCapture={isLoadingCapture}
        members={members.map((m) => ({ userId: m.userId, label: memberLabel(m) }))}
        lists={namedLists.map((list) => ({ id: list.id, name: list.name }))}
        projects={projects.map((project) => ({
          id: project.id,
          name: project.name,
          status: project.status,
        }))}
      />
    </div>
  );
}
