import type { Page, Request, Response } from '@playwright/test';
import {
  SIGNUP_REDIRECT_TIMER_BINDING,
  SIGNUP_REDIRECT_TIMER_STORAGE_KEY,
  formatSignupRedirectTiming,
  isSignupHomeNavigation,
  noteSignupRedirectTiming,
  shouldReportSignupRedirectTiming,
  signupRedirectTimerProbeSource,
  signupRedirectTiming,
  type SignupRedirectClock,
} from './signup-redirect-timing.js';

const probed = new WeakSet<Page>();
const timerFiredAtByPage = new WeakMap<Page, number>();

const isHomeNavigation = (request: Request): boolean =>
  request.isNavigationRequest() && isSignupHomeNavigation(request.url());

/**
 * Page-side probe for the signup success timer. Test driver only: nothing in
 * the application calls this. Safe to call more than once on the same page.
 */
export const installSignupRedirectTimerProbe = async (page: Page): Promise<void> => {
  if (probed.has(page)) {
    return;
  }
  probed.add(page);
  await page.exposeBinding(SIGNUP_REDIRECT_TIMER_BINDING, (_source, firedAt: unknown) => {
    if (typeof firedAt !== 'number' || !Number.isFinite(firedAt)) {
      return;
    }
    if (!timerFiredAtByPage.has(page)) {
      timerFiredAtByPage.set(page, firedAt);
    }
  });
  await page.addInitScript({ content: signupRedirectTimerProbeSource });
};

const readStoredTimer = async (page: Page): Promise<number | null> => {
  try {
    const raw = await page.evaluate((key) => {
      const storage = (
        globalThis as { sessionStorage?: { getItem: (name: string) => string | null } }
      ).sessionStorage;
      return storage ? storage.getItem(key) : null;
    }, SIGNUP_REDIRECT_TIMER_STORAGE_KEY);
    if (typeof raw !== 'string') {
      return null;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

export type SignupRedirectWatch = {
  markUrlReturned: (at: number) => void;
  finish: (failed: boolean) => Promise<void>;
  stop: () => void;
};

/**
 * Listen for the document navigation to `/` during `waitForRedirect`.
 * Reporting happens after the wait, so it does not spend the 5s budget.
 */
export const watchSignupRedirect = (page: Page, waitStartedAt: number): SignupRedirectWatch => {
  let navigationStartedAt: number | null = null;
  let responseArrivedAt: number | null = null;
  let serviceWorkerAnswered: boolean | null = null;
  let urlReturnedAt: number | null = null;
  let navigationRequest: Request | null = null;
  let finished = false;

  const onRequest = (request: Request): void => {
    if (navigationRequest || !isHomeNavigation(request)) {
      return;
    }
    navigationRequest = request;
    navigationStartedAt = Date.now();
  };

  const onResponse = (response: Response): void => {
    if (responseArrivedAt !== null) {
      return;
    }
    const request = response.request();
    if (navigationRequest && request !== navigationRequest) {
      return;
    }
    if (!navigationRequest && !isHomeNavigation(request)) {
      return;
    }
    responseArrivedAt = Date.now();
    serviceWorkerAnswered = response.fromServiceWorker();
  };

  page.on('request', onRequest);
  page.on('response', onResponse);

  return {
    markUrlReturned: (at: number): void => {
      urlReturnedAt = at;
    },
    finish: async (failed: boolean): Promise<void> => {
      if (finished) {
        return;
      }
      finished = true;
      const clock: SignupRedirectClock = {
        timerFiredAt: timerFiredAtByPage.get(page) ?? null,
        navigationStartedAt,
        responseArrivedAt,
        waitForUrlReturnedAt: urlReturnedAt,
        serviceWorkerAnswered,
        failed,
      };
      const preliminary = signupRedirectTiming(waitStartedAt, clock);
      if (clock.timerFiredAt === null && shouldReportSignupRedirectTiming(preliminary)) {
        clock.timerFiredAt = await readStoredTimer(page);
      }
      const timing = signupRedirectTiming(waitStartedAt, clock);
      if (!shouldReportSignupRedirectTiming(timing)) {
        return;
      }
      try {
        noteSignupRedirectTiming(timing);
        console.log(formatSignupRedirectTiming(timing));
      } catch {
        // The redirect result is the test result. A log failure must not replace it.
      }
    },
    stop: (): void => {
      page.off('request', onRequest);
      page.off('response', onResponse);
    },
  };
};
