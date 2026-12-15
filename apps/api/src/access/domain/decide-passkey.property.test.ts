import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { decideDeletePasskeyLast } from './decide-passkey.js';
import type { PasskeyCredential } from './passkey-credential.js';

const USER_ID = '550e8400-e29b-41d4-a716-446655440001';
const NOW = '2024-01-15T10:00:00.000Z';

const credential = (id: string): PasskeyCredential => ({
  id,
  userId: USER_ID,
  publicKey: 'cHVibGlj',
  counter: 1,
  transports: ['internal'],
  deviceType: 'multiDevice',
  backedUp: true,
  createdAt: NOW,
});

const credentialIdArb = fc.stringMatching(/^cred-[a-z0-9]{1,8}$/);

const credentialsArb = fc.uniqueArray(credentialIdArb, { minLength: 0, maxLength: 6 }).map((ids) =>
  ids.map(credential)
);

describe('decideDeletePasskeyLast properties', () => {
  it('refuses exactly when the user has 0 or 1 credentials', () => {
    fc.assert(
      fc.property(credentialsArb, credentialIdArb, (credentials, credentialId) => {
        const result = decideDeletePasskeyLast({
          credentialId,
          userId: USER_ID,
          credentials,
        });

        if (credentials.length <= 1) {
          expect(result.isErr()).toBe(true);
          if (result.isErr()) {
            expect(result.error.type).toBe('CANNOT_DELETE_LAST_PASSKEY');
          }
          return result.isErr() && result.error.type === 'CANNOT_DELETE_LAST_PASSKEY';
        }

        expect(result.isOk()).toBe(true);
        if (result.isOk()) {
          expect(result.value).toEqual({ kind: 'delete-passkey', credentialId });
        }
        return result.isOk();
      }),
      { numRuns: 100 }
    );
  });

  it('never lets a user who started with one credential reach zero via deletes', () => {
    const deleteSequenceArb = fc.array(credentialIdArb, { minLength: 1, maxLength: 8 });

    fc.assert(
      fc.property(deleteSequenceArb, (deletes) => {
        let credentials: PasskeyCredential[] = [credential('cred-only')];

        for (const credentialId of deletes) {
          const before = credentials.length;
          const result = decideDeletePasskeyLast({
            credentialId,
            userId: USER_ID,
            credentials,
          });

          if (result.isOk()) {
            credentials = credentials.filter((entry) => entry.id !== credentialId);
          }

          // Starting from one credential, every delete is refused, so length stays 1.
          expect(before).toBe(1);
          expect(result.isErr()).toBe(true);
          expect(credentials).toHaveLength(1);
        }

        return credentials.length === 1;
      }),
      { numRuns: 50 }
    );
  });

  it('after any delete sequence, a user who started with one never has zero', () => {
    // Grow then try to delete down: start with one, optionally add more, then delete.
    const growthAndDeletesArb = fc.tuple(
      fc.uniqueArray(credentialIdArb.filter((id) => id !== 'cred-only'), {
        minLength: 0,
        maxLength: 5,
      }),
      fc.array(credentialIdArb, { minLength: 0, maxLength: 12 })
    );

    fc.assert(
      fc.property(growthAndDeletesArb, ([extras, deletes]) => {
        let credentials: PasskeyCredential[] = [
          credential('cred-only'),
          ...extras.map(credential),
        ];
        const startedWithOne = extras.length === 0;

        for (const credentialId of deletes) {
          const result = decideDeletePasskeyLast({
            credentialId,
            userId: USER_ID,
            credentials,
          });
          if (result.isOk()) {
            credentials = credentials.filter((entry) => entry.id !== credentialId);
          }
        }

        if (startedWithOne) {
          expect(credentials.length).toBeGreaterThanOrEqual(1);
        }
        // Regardless of starting count, the last-passkey guard never allows zero
        // once the user had at least one and only used decideDeletePasskeyLast.
        expect(credentials.length).toBeGreaterThanOrEqual(1);
        return credentials.length >= 1;
      }),
      { numRuns: 100 }
    );
  });
});
