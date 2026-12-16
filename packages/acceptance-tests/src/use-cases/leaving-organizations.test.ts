import { usingDrivers, describe, it, expect, beforeAll, afterAll } from '@yoink/acceptance-testing';
import type { BrowserActor } from '@yoink/acceptance-testing';
import {
  CannotLeavePersonalOrgError,
  NotMemberError,
  UnsupportedOperationError,
} from '@yoink/acceptance-testing';

/**
 * Personal-org session facts need signup-shaped actors (Playwright). Leaving
 * an organization requires session auth. HTTP only covers the unsupported
 * token-path refusal.
 */
usingDrivers(['http'] as const, (ctx) => {
  describe(`Leaving organizations — HTTP stubs [${ctx.driverName}]`, () => {
    beforeAll(async () => {
      await ctx.admin.login();
    });

    afterAll(async () => {
      await ctx.admin.logout();
    });

    it('leaveOrganization is not supported in HTTP driver (requires session auth)', async () => {
      const dan = await ctx.createActor('dan-leave@example.com');

      const danWithAllMethods = ctx.createActorWithCredentials({
        email: dan.email,
        userId: dan.userId,
        organizationId: dan.organizationId,
        token: 'any-token',
      }) as BrowserActor;

      await expect(danWithAllMethods.leaveOrganization('any-org-id')).rejects.toThrow(
        UnsupportedOperationError
      );
    });
  });
});

usingDrivers(['playwright'] as const, (ctx) => {
  describe(`Leaving organizations [${ctx.driverName}]`, () => {
    beforeAll(async () => {
      await ctx.admin.login();
    });

    afterAll(async () => {
      await ctx.admin.logout();
    });

    it('user always has at least their personal organization', async () => {
      const carol = await ctx.createActor('carol-orgs@example.com');

      const session = await carol.getSessionInfo();

      expect(session.organizations.length).toBeGreaterThanOrEqual(1);

      const personalOrg = session.organizations.find((org) => org.isPersonal);
      expect(personalOrg).toBeDefined();
      expect(personalOrg?.role).toBe('owner');
    });

    it('cannot leave personal organization', async () => {
      const alice = await ctx.createActor('alice-leave@example.com');

      const session = await alice.getSessionInfo();
      const personalOrg = session.organizations.find((org) => org.isPersonal);
      expect(personalOrg).toBeDefined();

      await expect(alice.leaveOrganization(personalOrg!.id)).rejects.toThrow(
        CannotLeavePersonalOrgError
      );
    });

    it('cannot leave an organization the user is not a member of', async () => {
      const bob = await ctx.createActor('bob-leave@example.com');

      const otherOrg = await ctx.admin.createOrganization('Other Org For Leave Test');

      await expect(bob.leaveOrganization(otherOrg.id)).rejects.toThrow(NotMemberError);
    });
  });
});
