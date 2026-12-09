import { defaultParseSearch, type SearchParser } from '@tanstack/react-router';

const invitationCodeParam = 'code';

const rawSearchParam = (searchStr: string, key: string): string | undefined => {
  const query = searchStr.startsWith('?') ? searchStr.slice(1) : searchStr;
  const value = new URLSearchParams(query).get(key);
  return value === null ? undefined : value;
};

/**
 * TanStack Router JSON-parses each search value. An invitation code is the
 * raw query string. A code that is a JSON number (`23456789`, or `234567E8`)
 * becomes a number, and `23E45678` becomes Infinity. Signup's schema then
 * rejects `code` (`expected string, received number`) and the router renders
 * its error boundary, so the details step never appears. The original
 * characters are still in the query string; put them back.
 */
export const preserveInvitationCode = (
  parsed: Record<string, unknown>,
  searchStr: string
): Record<string, unknown> => {
  const code = parsed[invitationCodeParam];
  if (typeof code === 'string' || !(invitationCodeParam in parsed)) {
    return parsed;
  }
  const raw = rawSearchParam(searchStr, invitationCodeParam);
  if (raw === undefined) {
    return parsed;
  }
  return { ...parsed, [invitationCodeParam]: raw };
};

export const parseAppSearch: SearchParser = (searchStr) =>
  preserveInvitationCode(
    defaultParseSearch(searchStr) as Record<string, unknown>,
    searchStr
  );
