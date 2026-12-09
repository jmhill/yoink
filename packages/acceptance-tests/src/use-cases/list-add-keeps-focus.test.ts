import { usingDrivers, describe, it, expect, beforeEach } from '@yoink/acceptance-testing';
import type { BrowserActor, TaskCreateIntercept } from '@yoink/acceptance-testing';

/**
 * The add box on a named list stays focused while a save is in flight.
 * Each Enter is its own item. Saves run one at a time, in the order typed.
 * A failed save puts that text back when the box is empty.
 *
 * The create request is delayed or failed at the browser edge. The API
 * behind a delayed create is the real one.
 */

const STORY = 'list-add-focus';

type CreateTiming = {
  title: string;
  started: number;
  finished: number;
};

const throttleIfRequested = async (alice: BrowserActor): Promise<void> => {
  const rate = Number(process.env.LIST_ADD_FOCUS_CPU ?? '');
  if (Number.isFinite(rate) && rate > 1) {
    await alice.emulateCpuThrottle(rate);
  }
};

usingDrivers(['playwright'] as const, (ctx) => {
  for (const viewport of ['desktop', 'phone'] as const) {
    describe(`List add field keeps focus on ${viewport} [${ctx.driverName}]`, () => {
      let alice: BrowserActor;

      beforeEach(async () => {
        alice = await ctx.createActor(`alice-list-add-focus-${viewport}@example.com`);
        if (viewport === 'phone') {
          await alice.useMobileViewport();
        } else {
          await alice.useDesktopViewport();
        }
        await alice.createNamedList('Groceries');
      });

      it('keeps the caret and typed order while an earlier item is still saving', async () => {
        await throttleIfRequested(alice);

        const timings: CreateTiming[] = [];
        let seen = 0;
        let inFlight = 0;
        let maxInFlight = 0;
        let releaseFirst: () => void = () => {};
        const firstHeld = new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });

        await alice.routeTaskCreates(async (create: TaskCreateIntercept) => {
          seen += 1;
          const index = seen;
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          const started = Date.now();
          if (index === 1) {
            await firstHeld;
          }
          await create.continue();
          inFlight -= 1;
          timings.push({ title: create.title, started, finished: Date.now() });
        });

        await alice.focusCreateTaskTitle();
        await alice.typeCreateTaskTitle('Milk');
        await alice.saveWalkthroughScreenshot({ story: STORY, step: 'before_enter' });
        await alice.pressEnterOnCreateTaskTitle();
        await expect.poll(() => seen).toBe(1);

        await alice.typeCreateTaskTitle('Eg');
        await alice.shouldSeeCreateTaskTitle('Eg');
        await alice.shouldHaveKeptCreateTitleFocus();
        await alice.saveWalkthroughScreenshot({ story: STORY, step: 'mid_save' });
        await alice.typeCreateTaskTitle('gs');
        await alice.pressEnterOnCreateTaskTitle();
        await alice.typeCreateTaskTitle('Milk');
        await alice.pressEnterOnCreateTaskTitle();

        await alice.shouldSeeCreateTaskTitle('');
        expect(seen).toBe(1);
        expect(maxInFlight).toBe(1);

        releaseFirst();
        await alice.shouldSeeSavedOpenTasksInOrder(['Milk', 'Eggs', 'Milk']);
        await alice.shouldHaveKeptCreateTitleFocus();
        await alice.saveWalkthroughScreenshot({ story: STORY, step: 'after_adds' });

        expect(timings.map((item) => item.title)).toEqual(['Milk', 'Eggs', 'Milk']);
        expect(maxInFlight).toBe(1);
        for (let index = 1; index < timings.length; index += 1) {
          const previous = timings[index - 1];
          const current = timings[index];
          if (previous === undefined || current === undefined) {
            throw new Error('missing create timing');
          }
          expect(current.started).toBeGreaterThanOrEqual(previous.finished);
        }
      });

      it('puts the failed title back and shows an error', async () => {
        await throttleIfRequested(alice);

        await alice.routeTaskCreates(async (create: TaskCreateIntercept) => {
          await create.fail();
        });

        await alice.focusCreateTaskTitle();
        await alice.typeCreateTaskTitle('Broken');
        await alice.pressEnterOnCreateTaskTitle();

        await alice.shouldSeeCreateTaskTitle('Broken');
        await alice.shouldSeeCreateTaskError('Failed to create task');
        await alice.shouldHaveKeptCreateTitleFocus();
        await alice.shouldSeeSavedOpenTasksInOrder([]);
        await alice.saveWalkthroughScreenshot({
          story: STORY,
          step: 'failure',
          includeToasts: true,
        });
      });
    });
  }
});
