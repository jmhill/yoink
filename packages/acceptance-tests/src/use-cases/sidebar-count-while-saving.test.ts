import { usingDrivers, describe, it, expect, beforeEach } from '@yoink/acceptance-testing';
import type { BrowserActor } from '@yoink/acceptance-testing';

/**
 * The sidebar count for a list comes from the work-lists query. The rows
 * on the list include creates that are still queued. While several saves
 * run one after another, those two numbers stay equal. A failed save
 * removes that row and the count drops with it. An item added as
 * the last queued save settles does not let the count fall behind.
 *
 * The create request is held or failed at the browser edge. The API
 * behind a continued create is the real one.
 *
 * On a phone the drawer is opened only for the shots, so the count is
 * on screen. The assertion reads the rail that is already mounted.
 */

const STORY = 'sidebar-count-while-saving';

const throttleIfRequested = async (alice: BrowserActor): Promise<void> => {
  const rate = Number(process.env.SIDEBAR_COUNT_CPU ?? '');
  if (Number.isFinite(rate) && rate > 1) {
    await alice.emulateCpuThrottle(rate);
  }
};

usingDrivers(['playwright'] as const, (ctx) => {
  for (const viewport of ['desktop', 'phone'] as const) {
    describe(`Sidebar count matches the list while saves run on ${viewport} [${ctx.driverName}]`, () => {
      let alice: BrowserActor;
      let listId: string;

      beforeEach(async () => {
        alice = await ctx.createActor(`alice-sidebar-count-${viewport}@example.com`);
        if (viewport === 'phone') {
          await alice.useMobileViewport();
        } else {
          await alice.useDesktopViewport();
        }
        const list = await alice.createNamedList('Groceries');
        listId = list.id;
      });

      it('keeps the rail count equal to the visible rows, and a failed save brings it back', async () => {
        await throttleIfRequested(alice);

        let seen = 0;
        let releaseFirst: () => void = () => {};
        const firstHeld = new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        let releaseFail: () => void = () => {};
        const failHeld = new Promise<void>((resolve) => {
          releaseFail = resolve;
        });
        let releaseJam: () => void = () => {};
        const jamHeld = new Promise<void>((resolve) => {
          releaseJam = resolve;
        });
        let releaseHoney: () => void = () => {};
        const honeyHeld = new Promise<void>((resolve) => {
          releaseHoney = resolve;
        });

        await alice.routeTaskCreates(async (create) => {
          seen += 1;
          const index = seen;
          if (index === 1) {
            await firstHeld;
            await create.continue();
            return;
          }
          if (index === 4) {
            await failHeld;
            await create.fail();
            return;
          }
          if (index === 5) {
            await jamHeld;
            await create.continue();
            return;
          }
          if (index === 6) {
            await honeyHeld;
            await create.continue();
            return;
          }
          await create.continue();
        });

        const expectSidebarMatchesVisible = async (titles: string[]): Promise<void> => {
          await alice.shouldSeeOpenTasksInOrder(titles);
          await alice.shouldSeeRailListCount(listId, titles.length);
        };

        const shot = async (step: string, includeToasts = false): Promise<void> => {
          if (viewport === 'phone') {
            await alice.openMobileTasksRail();
          }
          await alice.saveWalkthroughScreenshot({
            story: STORY,
            step,
            ...(includeToasts ? { includeToasts: true } : {}),
          });
          if (viewport === 'phone') {
            await alice.closeMobileTasksRail();
          }
        };

        await alice.focusCreateTaskTitle();
        await alice.typeCreateTaskTitle('Milk');
        await expectSidebarMatchesVisible([]);
        await shot('before_enter');

        await alice.pressEnterOnCreateTaskTitle();
        await expect.poll(() => seen).toBe(1);
        await expectSidebarMatchesVisible(['Milk']);

        await alice.typeCreateTaskTitle('Eggs');
        await alice.pressEnterOnCreateTaskTitle();
        await expectSidebarMatchesVisible(['Milk', 'Eggs']);

        await alice.typeCreateTaskTitle('Bread');
        await alice.pressEnterOnCreateTaskTitle();
        expect(seen).toBe(1);
        await expectSidebarMatchesVisible(['Milk', 'Eggs', 'Bread']);
        await shot('mid_save');

        await alice.shouldKeepRailListCountMatchedDuring(listId, async () => {
          releaseFirst();
          await alice.shouldSeeSavedOpenTasksInOrder(['Milk', 'Eggs', 'Bread']);
        });
        await expect.poll(() => seen).toBe(3);
        await alice.shouldSeeRailListCount(listId, 3);
        await shot('after_adds');

        await alice.typeCreateTaskTitle('Broken');
        await alice.pressEnterOnCreateTaskTitle();
        await expect.poll(() => seen).toBe(4);
        await expectSidebarMatchesVisible(['Milk', 'Eggs', 'Bread', 'Broken']);

        await alice.shouldKeepRailListCountMatchedDuring(listId, async () => {
          releaseFail();
          await alice.shouldSeeOpenTasksInOrder(['Milk', 'Eggs', 'Bread']);
        });
        await alice.shouldSeeSavedOpenTasksInOrder(['Milk', 'Eggs', 'Bread']);
        await alice.shouldSeeRailListCount(listId, 3);
        await alice.shouldSeeCreateTaskError('Failed to create task');
        await alice.shouldSeeCreateTaskTitle('Broken');
        await shot('failure', true);

        const workLists = await alice.holdWorkListReads();
        await alice.replaceCreateTaskTitle('Jam');
        await alice.pressEnterOnCreateTaskTitle();
        await expect.poll(() => seen).toBe(5);
        await expectSidebarMatchesVisible(['Milk', 'Eggs', 'Bread', 'Jam']);

        await alice.shouldKeepRailListCountMatchedDuring(
          listId,
          async () => {
            const honey = (async () => {
              await alice.typeCreateTaskTitle('Honey');
              await alice.pressEnterOnCreateTaskTitle();
            })();
            releaseJam();
            await honey;
            await expect.poll(() => seen).toBe(6);
            await alice.shouldSeeOpenTasksInOrder(['Milk', 'Eggs', 'Bread', 'Jam', 'Honey']);
            workLists.release();
            await alice.shouldSeeRailListCount(listId, 5);
          },
          'atLeast'
        );
        releaseHoney();
      });
    });
  }
});
