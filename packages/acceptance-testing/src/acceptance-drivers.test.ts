import { describe, it, expect } from 'vitest';
import {
  parseAcceptanceDrivers,
  selectAcceptanceDrivers,
} from './acceptance-drivers.js';

describe('parseAcceptanceDrivers', () => {
  it('allows all drivers when unset or blank', () => {
    expect(parseAcceptanceDrivers(undefined)).toEqual(['http', 'playwright']);
    expect(parseAcceptanceDrivers('')).toEqual(['http', 'playwright']);
    expect(parseAcceptanceDrivers('  ')).toEqual(['http', 'playwright']);
  });

  it('parses a single driver and a comma list', () => {
    expect(parseAcceptanceDrivers('http')).toEqual(['http']);
    expect(parseAcceptanceDrivers('playwright')).toEqual(['playwright']);
    expect(parseAcceptanceDrivers('http,playwright')).toEqual([
      'http',
      'playwright',
    ]);
    expect(parseAcceptanceDrivers(' playwright , http ')).toEqual([
      'playwright',
      'http',
    ]);
  });

  it('dedupes and rejects unknown tokens', () => {
    expect(parseAcceptanceDrivers('http,http')).toEqual(['http']);
    expect(() => parseAcceptanceDrivers('selenium')).toThrow(
      /unknown driver "selenium"/
    );
  });
});

describe('selectAcceptanceDrivers', () => {
  it('intersects the test request with the allow-list', () => {
    expect(
      selectAcceptanceDrivers(['http', 'playwright'], ['http'])
    ).toEqual(['http']);
    expect(
      selectAcceptanceDrivers(['playwright'], ['http'])
    ).toEqual([]);
    expect(
      selectAcceptanceDrivers(['http'], ['http', 'playwright'])
    ).toEqual(['http']);
  });
});
