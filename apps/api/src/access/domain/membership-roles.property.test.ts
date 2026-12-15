import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  countAdmins,
  lastAdminBlocksChange,
  roleAtLeast,
  ROLE_HIERARCHY,
} from './membership-roles.js';
import type { MembershipRole, OrganizationMembership } from './organization-membership.js';
import { membershipsWithRole, membershipsWithout } from './owner-presence.js';

const ORG = '550e8400-e29b-41d4-a716-446655440001';
const ROLES = ['owner', 'admin', 'member'] as const satisfies readonly MembershipRole[];

const roleArb = fc.constantFrom(...ROLES);

const membershipArb = (index: number): fc.Arbitrary<OrganizationMembership> =>
  roleArb.map((role) => ({
    id: `550e8400-e29b-41d4-a716-44665544${String(100 + index).padStart(4, '0')}`,
    userId: `550e8400-e29b-41d4-a716-44665545${String(100 + index).padStart(4, '0')}`,
    organizationId: ORG,
    role,
    isPersonalOrg: false,
    joinedAt: '2024-01-01T00:00:00.000Z',
  }));

/** At most one owner — matches the product rule. */
const membershipsArb = fc
  .integer({ min: 1, max: 5 })
  .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => membershipArb(i))))
  .map((members) => {
    const owners = members.filter((m) => m.role === 'owner');
    if (owners.length <= 1) {
      return members;
    }
    let seenOwner = false;
    return members.map((m) => {
      if (m.role !== 'owner') {
        return m;
      }
      if (!seenOwner) {
        seenOwner = true;
        return m;
      }
      return { ...m, role: 'admin' as const };
    });
  });

describe('roleAtLeast properties', () => {
  it('is a total order over membership roles', () => {
    fc.assert(
      fc.property(roleArb, roleArb, roleArb, (a, b, c) => {
        // Reflexive
        expect(roleAtLeast(a, a)).toBe(true);

        // Total: comparable both ways or equal
        expect(roleAtLeast(a, b) || roleAtLeast(b, a)).toBe(true);

        // Antisymmetric on the hierarchy ranks
        if (roleAtLeast(a, b) && roleAtLeast(b, a)) {
          expect(ROLE_HIERARCHY[a]).toBe(ROLE_HIERARCHY[b]);
        }

        // Transitive
        if (roleAtLeast(a, b) && roleAtLeast(b, c)) {
          expect(roleAtLeast(a, c)).toBe(true);
        }

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

describe('lastAdminBlocksChange properties', () => {
  it('removing or demoting an unblocked non-owner admin leaves at least one admin', () => {
    // Owners are never gated by lastAdminBlocksChange (owner-presence guards
    // them instead). This property only covers the last-admin guard's domain.
    fc.assert(
      fc.property(membershipsArb, fc.nat(), (members, indexSeed) => {
        if (countAdmins(members) === 0) {
          return true;
        }

        const target = members[indexSeed % members.length]!;
        if (target.role !== 'admin') {
          return true;
        }
        if (lastAdminBlocksChange(target, members)) {
          return true;
        }

        const afterRemove = membershipsWithout(members, target.userId);
        expect(countAdmins(afterRemove)).toBeGreaterThanOrEqual(1);

        const afterDemote = membershipsWithRole(members, target.userId, 'member');
        expect(countAdmins(afterDemote)).toBeGreaterThanOrEqual(1);

        return true;
      }),
      { numRuns: 200 }
    );
  });
});
