import { describe, expect, it } from 'vitest';
import { defaultParseSearch, defaultStringifySearch } from '@tanstack/react-router';
import { signupSearchSchema } from '../routes/signup';
import { createAppRouter } from '../router';
import { parseAppSearch } from './invitation-code-search';

describe('invitation code search', () => {
  it('keeps an all-digit invitation code as the original string', () => {
    expect(parseAppSearch('?code=23456789')).toEqual({ code: '23456789' });
  });

  it('keeps an exponent invitation code that JSON.parse would rewrite', () => {
    expect(parseAppSearch('?code=234567E8')).toEqual({ code: '234567E8' });
  });

  it('keeps an invitation code that JSON.parse would turn into Infinity', () => {
    expect(parseAppSearch('?code=23E45678')).toEqual({ code: '23E45678' });
  });

  it('leaves a letter invitation code unchanged', () => {
    expect(parseAppSearch('?code=ABCD2345')).toEqual({ code: 'ABCD2345' });
    expect(parseAppSearch('?code=E2345678')).toEqual({ code: 'E2345678' });
  });

  it('still JSON-parses other search params', () => {
    expect(parseAppSearch('?mine=true&code=234567E8')).toEqual({
      mine: true,
      code: '234567E8',
    });
  });

  it('round-trips an exponent code through the router serializer', () => {
    const parsed = parseAppSearch('?code=234567E8');
    expect(parseAppSearch(defaultStringifySearch(parsed))).toEqual({
      code: '234567E8',
    });
  });

  it('lets the signup schema accept the preserved code', () => {
    expect(signupSearchSchema.parse(parseAppSearch('?code=234567E8'))).toEqual({
      code: '234567E8',
    });
  });

  it('signup schema rejects the number the default parser produces', () => {
    const parsed = defaultParseSearch('?code=234567E8');
    expect(() => signupSearchSchema.parse(parsed)).toThrow(/expected string, received number/i);
  });

  it('is the parser the app router uses for a numeric invitation code', () => {
    expect(createAppRouter().options.parseSearch('?code=23E45678')).toMatchObject({
      code: '23E45678',
    });
  });
});
