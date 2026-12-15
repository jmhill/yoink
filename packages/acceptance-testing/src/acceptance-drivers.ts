import type { DriverCapability } from './drivers/types.js';

const ALL_DRIVERS: readonly DriverCapability[] = ['http', 'playwright'];

/**
 * Parse YOINK_ACCEPTANCE_DRIVERS into a allow-list.
 *
 * - unset / empty → all drivers
 * - comma-separated list of `http` and/or `playwright`
 *
 * Unknown tokens throw so a typo fails the run instead of silently
 * running every driver.
 */
export const parseAcceptanceDrivers = (
  raw: string | undefined = process.env.YOINK_ACCEPTANCE_DRIVERS
): readonly DriverCapability[] => {
  if (raw === undefined || raw.trim() === '') {
    return ALL_DRIVERS;
  }

  const tokens = raw
    .split(',')
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  if (tokens.length === 0) {
    return ALL_DRIVERS;
  }

  const selected: DriverCapability[] = [];
  for (const token of tokens) {
    if (token !== 'http' && token !== 'playwright') {
      throw new Error(
        `YOINK_ACCEPTANCE_DRIVERS: unknown driver "${token}". ` +
          `Use a comma-separated list of: http, playwright.`
      );
    }
    if (!selected.includes(token)) {
      selected.push(token);
    }
  }

  return selected;
};

/**
 * Keep only the drivers that both the test requested and the env allow-list
 * permits. Used by `usingDrivers` so PR CI can run HTTP-only or smoke Playwright.
 */
export const selectAcceptanceDrivers = (
  requested: readonly DriverCapability[],
  allowed: readonly DriverCapability[] = parseAcceptanceDrivers()
): DriverCapability[] => requested.filter((driver) => allowed.includes(driver));
