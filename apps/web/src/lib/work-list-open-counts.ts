import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { replaceEqualDeep, type QueryClient } from '@tanstack/react-query';

/**
 * Sidebar counts come from the work-lists page (`['work', 'lists']`).
 * The open-task list does not. While creates are queued, the sidebar
 * shows this hold instead of a refetch that has not seen those rows yet.
 * A failed create drops its credit. The next fetch after the queue goes
 * idle replaces the hold with the server page.
 */

export type PendingWorkListCreate = {
  id: string;
  listId?: string;
};

export type WorkListOpenCountPage = {
  lists: readonly { id: string; openTaskCount: number }[];
  unlisted: { openTaskCount: number };
};

export type WorkListCountHold = {
  /** Server page from when the first credit in this burst was accepted. */
  baseline: WorkListOpenCountPage | null;
  /** Accepted creates not yet replaced by a settled fetch. */
  credits: readonly PendingWorkListCreate[];
  /** The next work-lists fetch is the server page; drop the hold. */
  acceptNextFetch: boolean;
};

export type WorkListCountOverlay =
  | { status: 'unchanged' }
  | { status: 'overlay'; page: WorkListOpenCountPage };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function emptyWorkListCountHold(): WorkListCountHold {
  return { baseline: null, credits: [], acceptNextFetch: false };
}

export function isWorkListOpenCountPage(value: unknown): value is WorkListOpenCountPage {
  if (!isRecord(value) || !Array.isArray(value.lists) || !isRecord(value.unlisted)) {
    return false;
  }
  if (typeof value.unlisted.openTaskCount !== 'number') {
    return false;
  }
  return value.lists.every(
    (list) =>
      isRecord(list) && typeof list.id === 'string' && typeof list.openTaskCount === 'number'
  );
}

export function isHoldingWorkListCounts(hold: WorkListCountHold): boolean {
  return hold.baseline !== null || hold.credits.length > 0;
}

/**
 * Add one accepted create. The baseline is captured once, from the page
 * passed on the first credit, so a later page that already includes
 * credits is not used as a new baseline.
 */
export function creditWorkListCreate(
  hold: WorkListCountHold,
  credit: PendingWorkListCreate,
  currentPage: WorkListOpenCountPage | null
): WorkListCountHold {
  if (hold.credits.some((item) => item.id === credit.id)) {
    return hold;
  }
  return {
    baseline: hold.baseline ?? currentPage,
    credits: [...hold.credits, credit],
    acceptNextFetch: false,
  };
}

export function dropWorkListCreate(hold: WorkListCountHold, id: string): WorkListCountHold {
  if (!hold.credits.some((item) => item.id === id)) {
    return hold;
  }
  return {
    ...hold,
    credits: hold.credits.filter((item) => item.id !== id),
  };
}

export function adoptWorkListBaseline(
  hold: WorkListCountHold,
  page: WorkListOpenCountPage
): WorkListCountHold {
  if (hold.baseline !== null || hold.credits.length === 0) {
    return hold;
  }
  return { ...hold, baseline: page };
}

/** After the queue is idle, the next fetch becomes the sidebar page. */
export function requestWorkListCountReconcile(hold: WorkListCountHold): WorkListCountHold {
  if (!isHoldingWorkListCounts(hold)) {
    return hold;
  }
  if (hold.acceptNextFetch) {
    return hold;
  }
  return { ...hold, acceptNextFetch: true };
}

export function workListsWithPendingCreates<T extends WorkListOpenCountPage>(
  page: T,
  pending: readonly PendingWorkListCreate[]
): T {
  if (pending.length === 0) {
    return page;
  }
  const named = new Map<string, number>();
  let unlisted = 0;
  for (const item of pending) {
    if (item.listId === undefined || item.listId.length === 0) {
      unlisted += 1;
      continue;
    }
    named.set(item.listId, (named.get(item.listId) ?? 0) + 1);
  }
  const onPage = new Set(page.lists.map((list) => list.id));
  for (const id of named.keys()) {
    if (!onPage.has(id)) {
      named.delete(id);
    }
  }
  if (unlisted === 0 && named.size === 0) {
    return page;
  }
  const lists = page.lists.map((list) => {
    const extra = named.get(list.id) ?? 0;
    if (extra === 0) {
      return list;
    }
    return { ...list, openTaskCount: list.openTaskCount + extra };
  });
  return {
    ...page,
    lists,
    unlisted: {
      ...page.unlisted,
      openTaskCount: page.unlisted.openTaskCount + unlisted,
    },
  };
}

export function workListCountOverlay(hold: WorkListCountHold): WorkListCountOverlay {
  if (hold.baseline === null) {
    return { status: 'unchanged' };
  }
  return {
    status: 'overlay',
    page: workListsWithPendingCreates(hold.baseline, hold.credits),
  };
}

export function workListOpenCountsMatch(
  left: WorkListOpenCountPage,
  right: WorkListOpenCountPage
): boolean {
  if (left.unlisted.openTaskCount !== right.unlisted.openTaskCount) {
    return false;
  }
  if (left.lists.length !== right.lists.length) {
    return false;
  }
  return left.lists.every((list, index) => {
    const other = right.lists[index];
    return other !== undefined && list.id === other.id && list.openTaskCount === other.openTaskCount;
  });
}

export type SharedWorkListCounts = {
  hold: WorkListCountHold;
  page: unknown;
};

/**
 * Decide what a work-lists fetch stores while creates are in flight.
 * `page === fetched` means the fetch is the server page and should be
 * shared as usual. Any other page is the hold, shown instead of the fetch.
 */
export function shareWorkListCounts(options: {
  hold: WorkListCountHold;
  fetched: unknown;
}): SharedWorkListCounts {
  const fetched = options.fetched;
  const page = isWorkListOpenCountPage(fetched) ? fetched : null;
  if (page === null) {
    return { hold: options.hold, page: fetched };
  }
  if (options.hold.acceptNextFetch) {
    return { hold: emptyWorkListCountHold(), page };
  }
  if (!isHoldingWorkListCounts(options.hold)) {
    return { hold: options.hold, page };
  }
  const hold =
    options.hold.baseline === null ? adoptWorkListBaseline(options.hold, page) : options.hold;
  const overlay = workListCountOverlay(hold);
  if (overlay.status !== 'overlay') {
    return { hold, page };
  }
  return { hold, page: overlay.page };
}

const WORK_LISTS_KEY = ['work', 'lists'] as const;

const EMPTY_HOLD = emptyWorkListCountHold();
let currentHold: WorkListCountHold = EMPTY_HOLD;

const replaceHold = (next: WorkListCountHold): void => {
  currentHold = next;
};

const currentWorkListPage = (queryClient: QueryClient): WorkListOpenCountPage | null => {
  const current = queryClient.getQueryData(WORK_LISTS_KEY);
  return isWorkListOpenCountPage(current) ? current : null;
};

type WorkListCountContextValue = {
  hold: WorkListCountHold;
  setHold: (next: WorkListCountHold) => void;
};

const WorkListCountContext = createContext<WorkListCountContextValue | null>(null);

/**
 * Sidebar and the task list both read this hold. Updating it is a normal
 * React state change, so it lands in the same commit as the open rows.
 */
export function WorkListCountProvider({ children }: { children: ReactNode }) {
  const [hold, setHoldState] = useState<WorkListCountHold>(EMPTY_HOLD);
  const setHold = useCallback((next: WorkListCountHold) => {
    replaceHold(next);
    setHoldState(next);
  }, []);
  const value = useMemo(() => ({ hold, setHold }), [hold, setHold]);
  return createElement(WorkListCountContext.Provider, { value }, children);
}

/**
 * The page the sidebar should show. While creates are queued this is the
 * hold, so the count changes in the same render as the open rows.
 */
export function useWorkListCountPage<T extends WorkListOpenCountPage>(
  fetched: T | undefined
): T | WorkListOpenCountPage | undefined {
  const hold = useContext(WorkListCountContext)?.hold ?? EMPTY_HOLD;
  const overlay = workListCountOverlay(hold);
  if (overlay.status === 'overlay') {
    return overlay.page;
  }
  return fetched;
}

/**
 * Keeps `['work', 'lists']` on the hold while creates are queued, and
 * lets the next fetch through once the queue is idle.
 */
export function useWorkListCountHold(queryClient: QueryClient): {
  credit: (credit: PendingWorkListCreate) => void;
  drop: (id: string) => void;
  releaseIfIdle: (queueEmpty: boolean) => Promise<void>;
} {
  const counts = useContext(WorkListCountContext);
  const setHoldRef = useRef(counts?.setHold);
  setHoldRef.current = counts?.setHold;
  const shareRef = useRef<(oldData: unknown, newData: unknown) => unknown>((oldData, newData) => {
    const shared = shareWorkListCounts({ hold: currentHold, fetched: newData });
    replaceHold(shared.hold);
    setHoldRef.current?.(shared.hold);
    if (shared.page === newData) {
      return replaceEqualDeep(oldData, newData);
    }
    return shared.page;
  });

  useEffect(() => {
    const structuralSharing = (oldData: unknown, newData: unknown): unknown =>
      shareRef.current(oldData, newData);
    queryClient.setQueryDefaults(WORK_LISTS_KEY, { structuralSharing });
    const query = queryClient.getQueryCache().find({ queryKey: WORK_LISTS_KEY, exact: true });
    if (query) {
      query.options.structuralSharing = structuralSharing;
    }
    return () => {
      queryClient.setQueryDefaults(WORK_LISTS_KEY, { structuralSharing: replaceEqualDeep });
      const current = queryClient.getQueryCache().find({
        queryKey: WORK_LISTS_KEY,
        exact: true,
      });
      if (current) {
        current.options.structuralSharing = replaceEqualDeep;
      }
    };
  }, [queryClient]);

  const setHold = (next: WorkListCountHold): void => {
    if (!counts) {
      replaceHold(next);
      return;
    }
    counts.setHold(next);
  };

  return {
    credit: (credit) => {
      setHold(creditWorkListCreate(currentHold, credit, currentWorkListPage(queryClient)));
    },
    drop: (id) => {
      setHold(dropWorkListCreate(currentHold, id));
    },
    releaseIfIdle: async (queueEmpty) => {
      if (!queueEmpty || !isHoldingWorkListCounts(currentHold)) {
        return;
      }
      await queryClient.cancelQueries({ queryKey: WORK_LISTS_KEY });
      setHold(requestWorkListCountReconcile(currentHold));
    },
  };
}
