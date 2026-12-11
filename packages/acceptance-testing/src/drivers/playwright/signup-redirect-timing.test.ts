import vm from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SIGNUP_REDIRECT_TIMER_BINDING,
  SIGNUP_REDIRECT_TIMER_MARK,
  SIGNUP_REDIRECT_TIMER_STORAGE_KEY,
  formatSignupRedirectTiming,
  isSignupHomeNavigation,
  noteSignupRedirectTiming,
  resetSignupRedirectTimings,
  shouldReportSignupRedirectTiming,
  signupRedirectTimerProbeSource,
  signupRedirectTiming,
  signupRedirectTimings,
} from './signup-redirect-timing.js';

afterEach(() => {
  resetSignupRedirectTimings();
});

describe('signup redirect timing', () => {
  it('measures each event from the start of the wait', () => {
    const timing = signupRedirectTiming(1_000, {
      timerFiredAt: 2_800,
      navigationStartedAt: 2_805,
      responseArrivedAt: 2_820,
      waitForUrlReturnedAt: 2_830,
      serviceWorkerAnswered: false,
      failed: false,
    });

    expect(timing.sinceWaitMs).toEqual({
      timerFired: 1_800,
      navigationStarted: 1_805,
      responseArrived: 1_820,
      waitForUrlReturned: 1_830,
    });
    expect(timing.serviceWorkerAnswered).toBe(false);
    expect(timing.failed).toBe(false);
  });

  it('keeps a timer that fired before the wait as a negative offset', () => {
    const timing = signupRedirectTiming(5_000, {
      timerFiredAt: 4_200,
      navigationStartedAt: null,
      responseArrivedAt: null,
      waitForUrlReturnedAt: null,
      serviceWorkerAnswered: null,
      failed: true,
    });

    expect(timing.sinceWaitMs.timerFired).toBe(-800);
    expect(timing.sinceWaitMs.navigationStarted).toBeNull();
    expect(timing.serviceWorkerAnswered).toBeNull();
  });

  it('reports a failure even when the URL wait never returned', () => {
    const timing = signupRedirectTiming(0, {
      timerFiredAt: null,
      navigationStartedAt: null,
      responseArrivedAt: null,
      waitForUrlReturnedAt: null,
      serviceWorkerAnswered: null,
      failed: true,
    });

    expect(shouldReportSignupRedirectTiming(timing, {})).toBe(true);
  });

  it('reports a commit slower than 3s and stays quiet inside that', () => {
    const slow = signupRedirectTiming(0, {
      timerFiredAt: 2_000,
      navigationStartedAt: 2_010,
      responseArrivedAt: 3_200,
      waitForUrlReturnedAt: 3_001,
      serviceWorkerAnswered: true,
      failed: false,
    });
    const steady = signupRedirectTiming(0, {
      timerFiredAt: 1_990,
      navigationStartedAt: 1_995,
      responseArrivedAt: 2_010,
      waitForUrlReturnedAt: 2_020,
      serviceWorkerAnswered: false,
      failed: false,
    });

    expect(shouldReportSignupRedirectTiming(slow, {})).toBe(true);
    expect(shouldReportSignupRedirectTiming(steady, {})).toBe(false);
    expect(shouldReportSignupRedirectTiming(steady, { SIGNUP_REDIRECT_TIMING: '1' })).toBe(true);
  });

  it('treats only the home document URL as the signup redirect', () => {
    expect(isSignupHomeNavigation('http://localhost:3333/')).toBe(true);
    expect(isSignupHomeNavigation('http://localhost:3333/?code=1')).toBe(true);
    expect(isSignupHomeNavigation('http://localhost:3333/login')).toBe(false);
    expect(isSignupHomeNavigation('http://localhost:3333/signup')).toBe(false);
    expect(isSignupHomeNavigation('not a url')).toBe(false);
  });

  it('remembers noted records until reset', () => {
    const timing = signupRedirectTiming(0, {
      timerFiredAt: null,
      navigationStartedAt: null,
      responseArrivedAt: null,
      waitForUrlReturnedAt: null,
      serviceWorkerAnswered: null,
      failed: true,
    });
    noteSignupRedirectTiming(timing);
    expect(signupRedirectTimings()).toEqual([timing]);
    expect(formatSignupRedirectTiming(timing)).toContain('[signup-redirect-timing]');
    resetSignupRedirectTimings();
    expect(signupRedirectTimings()).toEqual([]);
  });
});

type Scheduled = {
  handler: (...args: unknown[]) => void;
  timeout: number | undefined;
};

const runProbe = (pathname: string) => {
  const scheduled: Scheduled[] = [];
  const stored: string[] = [];
  const marks: string[] = [];
  const window: Record<string, unknown> = {
    setTimeout(handler: (...args: unknown[]) => void, timeout?: number) {
      scheduled.push({ handler, timeout });
      return scheduled.length;
    },
  };
  const context = vm.createContext({
    window,
    location: { pathname },
    sessionStorage: {
      setItem(_key: string, value: string) {
        stored.push(value);
      },
    },
    performance: {
      mark(name: string) {
        marks.push(name);
      },
    },
    Date,
  });
  const install = (): void => {
    vm.runInContext(signupRedirectTimerProbeSource, context);
  };
  install();
  return {
    scheduled,
    stored,
    marks,
    install,
    setTimeout: window.setTimeout as (handler: () => void, timeout?: number) => number,
    binding(note: (firedAt: number) => unknown) {
      window[SIGNUP_REDIRECT_TIMER_BINDING] = note;
    },
  };
};

describe('signup redirect timer probe', () => {
  it('records the signup 2000ms timer and still runs it immediately', () => {
    const probe = runProbe('/signup');
    let ran = false;
    let sawHandler = false;
    probe.binding(() => {
      sawHandler = ran;
      return new Promise(() => undefined);
    });
    probe.setTimeout(() => {
      ran = true;
    }, 2000);

    expect(probe.scheduled).toHaveLength(1);
    expect(probe.scheduled[0]?.timeout).toBe(2000);
    probe.scheduled[0]?.handler();

    expect(ran).toBe(true);
    expect(sawHandler).toBe(false);
    expect(probe.stored).toHaveLength(1);
    expect(Number(probe.stored[0])).toBeGreaterThan(0);
    expect(probe.marks).toEqual([SIGNUP_REDIRECT_TIMER_MARK]);
    expect(signupRedirectTimerProbeSource).toContain(SIGNUP_REDIRECT_TIMER_STORAGE_KEY);
  });

  it('leaves other timers and other pages alone', () => {
    const home = runProbe('/login');
    const fn = (): void => undefined;
    home.setTimeout(fn, 2000);
    expect(home.scheduled[0]?.handler).toBe(fn);
    expect(home.marks).toEqual([]);

    const signup = runProbe('/signup');
    signup.setTimeout(fn, 1500);
    expect(signup.scheduled[0]?.handler).toBe(fn);
    expect(signup.stored).toEqual([]);
  });

  it('installs once, so a second copy does not record the timer twice', () => {
    const probe = runProbe('/signup');
    probe.install();
    const notes: number[] = [];
    probe.binding((firedAt) => {
      notes.push(firedAt);
    });
    probe.setTimeout(() => undefined, 2000);
    probe.scheduled[0]?.handler();
    probe.setTimeout(() => undefined, 2000);
    probe.scheduled[1]?.handler();
    expect(notes).toHaveLength(1);
    expect(probe.stored).toHaveLength(1);
  });
});
