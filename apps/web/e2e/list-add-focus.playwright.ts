import { expect, test, type Page, type Route } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ORG_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const LIST_ID = '11111111-1111-4111-8111-111111111111';

const emptyPage = { hasMore: false, nextCursor: null, total: 0 };

type SavedTask = {
  id: string;
  organizationId: string;
  createdById: string;
  title: string;
  listId: string;
  openOrder: number;
  createdAt: string;
  lastChangedAt: null;
  lastChangedBy: null;
  completedBy: null;
};

type FocusRecord = { blurred: boolean; disabled: boolean };

type ApiProbe = {
  seen: () => number;
  order: () => string[];
  started: () => number[];
  finished: () => number[];
  unknown: () => string[];
  release: () => void;
};

const screenshotDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../docs/pr-artifacts/list-add-focus'
);

const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.LIST_ADD_FOCUS_SCREENSHOTS !== '1') {
    return;
  }
  await mkdir(screenshotDir, { recursive: true });
  await page.screenshot({
    path: path.join(screenshotDir, `${test.info().project.name}-${name}.png`),
  });
};

const json = (route: Route, status: number, body: unknown): Promise<void> =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

const savedTask = (title: string, index: number): SavedTask => ({
  id: `44444444-4444-4444-8444-${String(index + 1).padStart(12, '0')}`,
  organizationId: ORG_ID,
  createdById: USER_ID,
  title,
  listId: LIST_ID,
  openOrder: index,
  createdAt: `2026-12-09T15:00:00.${String(index).padStart(3, '0')}Z`,
  lastChangedAt: null,
  lastChangedBy: null,
  completedBy: null,
});

const titleFromCreate = (route: Route): string => {
  const raw: unknown = route.request().postDataJSON();
  if (typeof raw === 'object' && raw !== null && 'title' in raw && typeof raw.title === 'string') {
    return raw.title;
  }
  return '';
};

const installApi = async (page: Page, failTitles: readonly string[]): Promise<ApiProbe> => {
  const saved: SavedTask[] = [];
  const order: string[] = [];
  const started: number[] = [];
  const finished: number[] = [];
  const unknown: string[] = [];
  let seen = 0;
  let releaseHold = (): void => {};
  const hold = new Promise<void>((resolve) => {
    releaseHold = resolve;
  });

  await page.route('**/*', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const isApi = pathname.startsWith('/api/') || pathname.startsWith('/web-api/');
    if (!isApi) {
      await route.continue();
      return;
    }
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204 });
      return;
    }

    if (request.method() === 'POST' && pathname === '/web-api/tasks') {
      seen += 1;
      const title = titleFromCreate(route);
      order.push(title);
      const attempt = seen;
      started.push(Date.now());
      if (attempt === 1) {
        await hold;
      }
      finished.push(Date.now());
      if (failTitles.includes(title)) {
        await json(route, 500, { message: 'nope' });
        return;
      }
      const task = savedTask(title, saved.length);
      saved.push(task);
      await json(route, 201, task);
      return;
    }

    if (pathname === `/web-api/lists/${LIST_ID}/tasks`) {
      await json(route, 200, { ...emptyPage, total: saved.length, tasks: saved });
      return;
    }
    if (pathname === '/web-api/lists' || pathname === '/api/lists') {
      await json(route, 200, {
        ...emptyPage,
        total: 1,
        lists: [
          {
            id: LIST_ID,
            organizationId: ORG_ID,
            name: 'Groceries',
            createdAt: '2026-12-01T00:00:00.000Z',
            createdById: USER_ID,
          },
        ],
      });
      return;
    }
    if (pathname === '/web-api/auth/session' || pathname === '/api/auth/session') {
      await json(route, 200, {
        user: { id: USER_ID, email: 'ada@example.com' },
        organizationId: ORG_ID,
        organizations: [{ id: ORG_ID, name: 'Home', isPersonal: true, role: 'owner' }],
      });
      return;
    }
    if (pathname === '/api/projects' || pathname === '/web-api/projects') {
      await json(route, 200, { ...emptyPage, projects: [] });
      return;
    }
    if (pathname === '/web-api/projects/imports') {
      await json(route, 200, { imports: [] });
      return;
    }
    if (pathname === '/web-api/inbox' || pathname === '/api/captures') {
      await json(route, 200, { ...emptyPage, captures: [] });
      return;
    }
    if (pathname === '/web-api/review') {
      await json(route, 200, {
        ...emptyPage,
        today: '2026-12-09',
        projects: [],
        counts: { noNextAction: 0, quiet: 0, waiting: 0 },
      });
      return;
    }
    if (pathname === '/web-api/work/lists') {
      await json(route, 200, { ...emptyPage, lists: [], unlisted: { openTaskCount: 0 } });
      return;
    }
    if (pathname === `/api/organizations/${ORG_ID}/members`) {
      await json(route, 200, { members: [] });
      return;
    }

    unknown.push(`${request.method()} ${pathname}`);
    await json(route, 200, {});
  });

  return {
    seen: () => seen,
    order: () => [...order],
    started: () => [...started],
    finished: () => [...finished],
    unknown: () => [...unknown],
    release: () => releaseHold(),
  };
};

const openNamedList = async (page: Page): Promise<void> => {
  await page.goto(`/lists/${LIST_ID}`);
  await expect(page).toHaveURL(new RegExp(`[?&]pile=${LIST_ID}`));
  await expect(page.getByRole('heading', { name: 'Groceries' })).toBeVisible();
  await expect(page.getByText('No open tasks on this list')).toBeVisible();
  await page.locator('#create-task-title').click();
  await page.evaluate(() => {
    const input = document.querySelector('#create-task-title');
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const record: FocusRecord = { blurred: false, disabled: false };
    (window as unknown as { __addFocus?: FocusRecord }).__addFocus = record;
    input.addEventListener('blur', () => {
      record.blurred = true;
    });
    const observer = new MutationObserver(() => {
      if (input.disabled) {
        record.disabled = true;
      }
    });
    observer.observe(input, { attributes: true, attributeFilter: ['disabled'] });
  });
};

const focusRecord = (page: Page): Promise<FocusRecord> =>
  page.evaluate(() => {
    const record = (window as unknown as { __addFocus?: FocusRecord }).__addFocus;
    if (!record) {
      return { blurred: true, disabled: true };
    }
    return record;
  });

const openTaskTitles = (page: Page): Promise<string[]> =>
  page.locator('[data-open-task-id]').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-open-task-title') ?? '')
  );

test.beforeEach(async ({ page }) => {
  const rate = Number(process.env.LIST_ADD_FOCUS_CPU ?? '0');
  if (Number.isFinite(rate) && rate > 1) {
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate });
  }
});

test('keeps the caret and typed order while earlier items are still saving', async ({ page }) => {
  const api = await installApi(page, []);
  await openNamedList(page);
  const input = page.locator('#create-task-title');
  const titles = ['Milk', 'Eggs', 'Milk'];

  await input.pressSequentially(titles[0] ?? '', { delay: 15 });
  await expect(input).toHaveValue('Milk');
  await expect(input).toBeFocused();
  await shot(page, 'before-enter');

  await input.press('Enter');
  await expect.poll(() => api.seen()).toBe(1);
  await expect(input).toBeEnabled();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  await expect.poll(() => openTaskTitles(page)).toEqual(['Milk']);

  await input.pressSequentially('Eg', { delay: 15 });
  await expect(input).toHaveValue('Eg');
  await expect(input).toBeFocused();
  await shot(page, 'mid-save');

  await input.pressSequentially('gs', { delay: 15 });
  await expect(input).toHaveValue('Eggs');
  await input.press('Enter');
  await input.pressSequentially('Milk', { delay: 15 });
  await expect(input).toHaveValue('Milk');
  await expect(input).toBeFocused();
  await input.press('Enter');

  await expect.poll(() => openTaskTitles(page)).toEqual(titles);
  await expect(input).toHaveValue('');
  expect(api.seen()).toBe(1);

  api.release();

  await expect.poll(() => api.order()).toEqual(titles);
  await expect.poll(async () => {
    const ids = await page.locator('[data-open-task-id]').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-open-task-id') ?? '')
    );
    return ids.length === titles.length && ids.every((id) => id.length > 0 && !id.startsWith('temp-'));
  }).toBe(true);
  await expect.poll(() => openTaskTitles(page)).toEqual(titles);

  const started = api.started();
  const finished = api.finished();
  expect(started).toHaveLength(titles.length);
  for (let index = 1; index < started.length; index += 1) {
    const startedAt = started[index] ?? 0;
    const previousFinished = finished[index - 1] ?? Number.POSITIVE_INFINITY;
    expect(startedAt).toBeGreaterThanOrEqual(previousFinished);
  }

  await expect(input).toBeFocused();
  await expect(input).toBeEnabled();
  expect(await focusRecord(page)).toEqual({ blurred: false, disabled: false });
  await shot(page, 'after-adds');
});

test('puts the failed title back and shows an error', async ({ page }) => {
  const api = await installApi(page, ['Broken']);
  await openNamedList(page);
  const input = page.locator('#create-task-title');

  await input.pressSequentially('Broken', { delay: 15 });
  await input.press('Enter');
  await expect.poll(() => api.seen()).toBe(1);
  await expect(input).toBeEnabled();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');

  api.release();

  await expect(input).toHaveValue('Broken');
  await expect(input).toBeFocused();
  await expect(input).toBeEnabled();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Failed to create task' })).toBeVisible();
  await expect(page.locator('[data-open-task-id]')).toHaveCount(0);
  expect(await focusRecord(page)).toEqual({ blurred: false, disabled: false });
  await shot(page, 'failure');
});
