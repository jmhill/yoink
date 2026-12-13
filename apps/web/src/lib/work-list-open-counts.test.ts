import { describe, expect, it } from 'vitest';
import {
  adoptWorkListBaseline,
  creditWorkListCreate,
  dropWorkListCreate,
  emptyWorkListCountHold,
  isHoldingWorkListCounts,
  reconcileWorkListCountAfterCancel,
  requestWorkListCountReconcile,
  shareWorkListCounts,
  workListCountOverlay,
  workListOpenCountsMatch,
  workListsWithPendingCreates,
  type WorkListOpenCountPage,
} from './work-list-open-counts';

const groceries = '11111111-1111-4111-8111-111111111111';
const errands = '22222222-2222-4222-8222-222222222222';

type CountPage = {
  hasMore: boolean;
  lists: { id: string; name: string; openTaskCount: number }[];
  unlisted: { openTaskCount: number };
};

const page = (counts: { groceries: number; errands: number; unlisted: number }): CountPage => ({
  hasMore: false,
  lists: [
    { id: groceries, name: 'Groceries', openTaskCount: counts.groceries },
    { id: errands, name: 'Errands', openTaskCount: counts.errands },
  ],
  unlisted: { openTaskCount: counts.unlisted },
});

const countOf = (value: unknown, id: string): number => {
  const lists = (value as { lists: { id: string; openTaskCount: number }[] }).lists;
  const list = lists.find((item) => item.id === id);
  if (!list) {
    throw new Error(`missing list ${id}`);
  }
  return list.openTaskCount;
};

describe('work list counts with pending creates', () => {
  it('adds each pending create onto that list and leaves the others', () => {
    const server = page({ groceries: 1, errands: 4, unlisted: 2 });
    const next = workListsWithPendingCreates(server, [
      { id: 'a', listId: groceries },
      { id: 'b', listId: groceries },
      { id: 'c' },
    ]);
    expect(countOf(next, groceries)).toBe(3);
    expect(countOf(next, errands)).toBe(4);
    expect(next.unlisted.openTaskCount).toBe(3);
    expect(next.hasMore).toBe(false);
    expect(next.lists[0]).toMatchObject({ name: 'Groceries' });
    expect(server.lists[0]?.openTaskCount).toBe(1);
  });

  it('returns the same page when nothing is pending', () => {
    const server = page({ groceries: 0, errands: 0, unlisted: 0 });
    expect(workListsWithPendingCreates(server, [])).toBe(server);
    expect(workListsWithPendingCreates(server, [{ id: 'a', listId: 'missing' }])).toBe(server);
  });
});

describe('work list count hold', () => {
  it('keeps the original baseline when a later page already includes credits', () => {
    const server = page({ groceries: 1, errands: 0, unlisted: 0 });
    const once = creditWorkListCreate(
      emptyWorkListCountHold(),
      { id: 'a', listId: groceries },
      server
    );
    const shown = workListCountOverlay(once);
    expect(shown.status).toBe('overlay');
    if (shown.status !== 'overlay') {
      return;
    }
    const twice = creditWorkListCreate(once, { id: 'b', listId: groceries }, shown.page);
    const again = workListCountOverlay(twice);
    expect(again.status).toBe('overlay');
    if (again.status !== 'overlay') {
      return;
    }
    expect(countOf(again.page, groceries)).toBe(3);
    expect(twice.baseline).toBe(server);
  });

  it('drops one failed create and leaves the ones still queued', () => {
    const server = page({ groceries: 0, errands: 0, unlisted: 0 });
    const held = ['a', 'b', 'c'].reduce(
      (hold, id) => creditWorkListCreate(hold, { id, listId: groceries }, server),
      emptyWorkListCountHold()
    );
    const dropped = dropWorkListCreate(held, 'b');
    const shown = workListCountOverlay(dropped);
    expect(shown.status).toBe('overlay');
    if (shown.status !== 'overlay') {
      return;
    }
    expect(countOf(shown.page, groceries)).toBe(2);
    expect(dropWorkListCreate(dropped, 'missing')).toBe(dropped);
  });

  it('rolls the count back to the baseline when the last credit drops', () => {
    const server = page({ groceries: 2, errands: 0, unlisted: 1 });
    const held = creditWorkListCreate(
      emptyWorkListCountHold(),
      { id: 'a', listId: groceries },
      server
    );
    const cleared = dropWorkListCreate(held, 'a');
    const shown = workListCountOverlay(cleared);
    expect(shown.status).toBe('overlay');
    if (shown.status !== 'overlay') {
      return;
    }
    expect(shown.page).toBe(server);
    expect(isHoldingWorkListCounts(cleared)).toBe(true);
    expect(isHoldingWorkListCounts(emptyWorkListCountHold())).toBe(false);
  });

  it('adopts the first fetched page when the hold started before the cache existed', () => {
    const held = creditWorkListCreate(
      emptyWorkListCountHold(),
      { id: 'a' },
      null
    );
    expect(workListCountOverlay(held).status).toBe('unchanged');
    const server = page({ groceries: 0, errands: 0, unlisted: 4 });
    const adopted = adoptWorkListBaseline(held, server);
    const shown = workListCountOverlay(adopted);
    expect(shown.status).toBe('overlay');
    if (shown.status !== 'overlay') {
      return;
    }
    expect(shown.page.unlisted.openTaskCount).toBe(5);
    expect(adoptWorkListBaseline(adopted, page({ groceries: 9, errands: 0, unlisted: 0 }))).toBe(
      adopted
    );
  });

  it('does not count a credit twice when the overlay is fed back as a fetch', () => {
    const server = page({ groceries: 0, errands: 1, unlisted: 0 });
    const held = creditWorkListCreate(
      emptyWorkListCountHold(),
      { id: 'a', listId: groceries },
      server
    );
    const shown = workListCountOverlay(held);
    expect(shown.status).toBe('overlay');
    if (shown.status !== 'overlay') {
      return;
    }
    const fedBack = shareWorkListCounts({ hold: held, fetched: shown.page });
    expect(countOf(fedBack.page, groceries)).toBe(1);
    expect(countOf(fedBack.page, errands)).toBe(1);
    expect(fedBack.hold.baseline).toBe(server);
  });

  it('ignores a refetch that has not seen the queued creates', () => {
    const server = page({ groceries: 0, errands: 0, unlisted: 0 });
    const held = ['a', 'b'].reduce(
      (hold, id) => creditWorkListCreate(hold, { id, listId: groceries }, server),
      emptyWorkListCountHold()
    );
    const shared = shareWorkListCounts({
      hold: held,
      fetched: page({ groceries: 1, errands: 0, unlisted: 0 }),
    });
    expect(countOf(shared.page, groceries)).toBe(2);
    expect(shared.hold.credits).toHaveLength(2);
    expect(workListOpenCountsMatch(shared.page as WorkListOpenCountPage, server)).toBe(false);
  });

  it('replaces the hold with the next fetch after the queue is idle', () => {
    const server = page({ groceries: 0, errands: 0, unlisted: 0 });
    const held = creditWorkListCreate(
      emptyWorkListCountHold(),
      { id: 'a', listId: groceries },
      server
    );
    const waiting = requestWorkListCountReconcile(held);
    expect(waiting.acceptNextFetch).toBe(true);
    const settled = page({ groceries: 1, errands: 0, unlisted: 0 });
    const shared = shareWorkListCounts({ hold: waiting, fetched: settled });
    expect(shared.page).toBe(settled);
    expect(isHoldingWorkListCounts(shared.hold)).toBe(false);
    expect(requestWorkListCountReconcile(emptyWorkListCountHold())).toEqual(
      emptyWorkListCountHold()
    );
  });

  it('does not accept the next fetch when a create is credited during the cancel', () => {
    const server = page({ groceries: 1, errands: 0, unlisted: 0 });
    const idle = creditWorkListCreate(
      emptyWorkListCountHold(),
      { id: 'saved', listId: groceries },
      server
    );
    const startedGeneration = idle.generation;
    const duringCancel = creditWorkListCreate(idle, { id: 'next', listId: groceries }, server);
    const after = reconcileWorkListCountAfterCancel({
      hold: duringCancel,
      startedGeneration,
      queueEmpty: true,
    });
    expect(after).toBe(duringCancel);
    expect(after.acceptNextFetch).toBe(false);
    expect(after.generation).toBe(startedGeneration + 1);
    const shared = shareWorkListCounts({
      hold: after,
      fetched: page({ groceries: 1, errands: 0, unlisted: 0 }),
    });
    expect(countOf(shared.page, groceries)).toBe(3);
    expect(isHoldingWorkListCounts(shared.hold)).toBe(true);
    expect(
      reconcileWorkListCountAfterCancel({
        hold: idle,
        startedGeneration,
        queueEmpty: false,
      }).acceptNextFetch
    ).toBe(false);
    expect(
      reconcileWorkListCountAfterCancel({
        hold: idle,
        startedGeneration,
        queueEmpty: true,
      }).acceptNextFetch
    ).toBe(true);
  });

  it('counts an unlisted create on the unlisted total', () => {
    const server = page({ groceries: 0, errands: 0, unlisted: 1 });
    const held = creditWorkListCreate(emptyWorkListCountHold(), { id: 'a', listId: '' }, server);
    const shown = workListCountOverlay(held);
    expect(shown.status).toBe('overlay');
    if (shown.status !== 'overlay') {
      return;
    }
    expect(shown.page.unlisted.openTaskCount).toBe(2);
    expect(countOf(shown.page, groceries)).toBe(0);
  });
});
