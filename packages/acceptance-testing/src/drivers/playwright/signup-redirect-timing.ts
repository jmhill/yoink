/**
 * Timing record for the signup redirect wait. Milliseconds are relative to
 * the start of `SignupPage.waitForRedirect`. A negative timer time means the
 * success-screen timeout fired while the session read was still in progress.
 */

export const SLOW_SIGNUP_URL_COMMIT_MS = 3_000;

export const SIGNUP_REDIRECT_TIMER_STORAGE_KEY = 'yoink-signup-redirect-timer-at';
export const SIGNUP_REDIRECT_TIMER_MARK = 'yoink-signup-redirect-timer';
export const SIGNUP_REDIRECT_TIMER_BINDING = 'yoinkNoteSignupRedirectTimer';

export type SignupRedirectClock = {
  timerFiredAt: number | null;
  navigationStartedAt: number | null;
  responseArrivedAt: number | null;
  waitForUrlReturnedAt: number | null;
  serviceWorkerAnswered: boolean | null;
  failed: boolean;
};

export type SignupRedirectTiming = {
  failed: boolean;
  sinceWaitMs: {
    timerFired: number | null;
    navigationStarted: number | null;
    responseArrived: number | null;
    waitForUrlReturned: number | null;
  };
  serviceWorkerAnswered: boolean | null;
};

const sinceWait = (waitStartedAt: number, at: number | null): number | null =>
  at === null ? null : at - waitStartedAt;

export const signupRedirectTiming = (
  waitStartedAt: number,
  clock: SignupRedirectClock
): SignupRedirectTiming => ({
  failed: clock.failed,
  sinceWaitMs: {
    timerFired: sinceWait(waitStartedAt, clock.timerFiredAt),
    navigationStarted: sinceWait(waitStartedAt, clock.navigationStartedAt),
    responseArrived: sinceWait(waitStartedAt, clock.responseArrivedAt),
    waitForUrlReturned: sinceWait(waitStartedAt, clock.waitForUrlReturnedAt),
  },
  serviceWorkerAnswered: clock.serviceWorkerAnswered,
});

export const isSignupHomeNavigation = (url: string): boolean => {
  try {
    return new URL(url).pathname === '/';
  } catch {
    return false;
  }
};

export const shouldReportSignupRedirectTiming = (
  timing: SignupRedirectTiming,
  env: Record<string, string | undefined> = process.env
): boolean => {
  if (env.SIGNUP_REDIRECT_TIMING === '1') {
    return true;
  }
  if (timing.failed) {
    return true;
  }
  const commit = timing.sinceWaitMs.waitForUrlReturned;
  return commit !== null && commit > SLOW_SIGNUP_URL_COMMIT_MS;
};

export const formatSignupRedirectTiming = (timing: SignupRedirectTiming): string =>
  `[signup-redirect-timing] ${JSON.stringify(timing)}`;

const noted: SignupRedirectTiming[] = [];

export const noteSignupRedirectTiming = (timing: SignupRedirectTiming): void => {
  noted.push(timing);
};

export const signupRedirectTimings = (): readonly SignupRedirectTiming[] => noted;

export const resetSignupRedirectTimings = (): void => {
  noted.length = 0;
};

/**
 * Installed on the signup document by Playwright before the app loads.
 * The 2000ms success-screen timer is wrapped in the page so the test can see
 * when it fired. The binding call is not awaited: waiting would hold
 * `location.href` until the test process answered.
 */
export const signupRedirectTimerProbeSource = `(() => {
  const storageKey = ${JSON.stringify(SIGNUP_REDIRECT_TIMER_STORAGE_KEY)};
  const markName = ${JSON.stringify(SIGNUP_REDIRECT_TIMER_MARK)};
  const bindingName = ${JSON.stringify(SIGNUP_REDIRECT_TIMER_BINDING)};
  const flag = '__yoinkSignupRedirectTimerProbe';
  if (window[flag]) return;
  window[flag] = true;
  const original = window.setTimeout.bind(window);
  window.setTimeout = function (handler, timeout) {
    const extra = Array.prototype.slice.call(arguments, 2);
    const signupRedirect =
      location.pathname === '/signup' && timeout === 2000 && typeof handler === 'function';
    if (!signupRedirect) {
      return original.apply(window, arguments);
    }
    return original(function () {
      if (typeof window[flag + 'At'] !== 'number') {
        const firedAt = Date.now();
        window[flag + 'At'] = firedAt;
        try { sessionStorage.setItem(storageKey, String(firedAt)); } catch { /* unavailable */ }
        try { performance.mark(markName); } catch { /* unavailable */ }
        try {
          const note = window[bindingName];
          if (typeof note === 'function') void note(firedAt);
        } catch { /* binding unavailable */ }
      }
      handler.apply(this, arguments);
    }, timeout, ...extra);
  };
})();
`;
