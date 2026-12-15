import { usingDrivers, describe, it, expect, beforeAll, afterAll } from '@yoink/acceptance-testing';
import type { BrowserActor } from '@yoink/acceptance-testing';
import { NotMemberError, UnsupportedOperationError } from '@yoink/acceptance-testing';

/**
 * Session info is available on the HTTP token path. Switching organizations
 * still requires a web session, so that refusal stays on Playwright.
 */
usingDrivers(['http'] as const, (ctx) => {
  describe(`Switching organizations — session info [${ctx.driverName}]`, () => {
    beforeAll(async () => {
      await ctx.admin.login();
    });

    afterAll(async () => {
      await ctx.admin.logout();
    });

    it('can view session info including organizations', async () => {
      const alice = await ctx.createActor('alice-switch-http@example.com');

      const session = await alice.getSessionInfo();

      expect(session.user.email).toContain('alice-switch-http');
      expect(session.organizationId).toBeDefined();
      expect(session.organizations).toBeDefined();
      expect(session.organizations.length).toBeGreaterThanOrEqual(1);

      const personalOrg = session.organizations.find((org) => org.isPersonal);
      expect(personalOrg).toBeDefined();
      expect(personalOrg?.role).toBe('owner');
    });

    it('session info includes current organization and role', async () => {
      const carol = await ctx.createActor('carol-session-http@example.com');

      const session = await carol.getSessionInfo();

      const currentOrg = session.organizations.find((org) => org.id === session.organizationId);
      expect(currentOrg).toBeDefined();
      expect(currentOrg?.isPersonal).toBe(true);
      expect(currentOrg?.role).toBe('owner');
    });

    it('switchOrganization is not supported in HTTP driver (requires session auth)', async () => {
      const dan = await ctx.createActor('dan-switch@example.com');

      const danWithAllMethods = ctx.createActorWithCredentials({
        email: dan.email,
        userId: dan.userId,
        organizationId: dan.organizationId,
        token: 'any-token',
      }) as BrowserActor;

      await expect(danWithAllMethods.switchOrganization('any-org-id')).rejects.toThrow(
        UnsupportedOperationError
      );
    });
  });
});

usingDrivers(['playwright'] as const, (ctx) => {
  describe(`Switching organizations [${ctx.driverName}]`, () => {
    beforeAll(async () => {
      await ctx.admin.login();
    });

    afterAll(async () => {
      await ctx.admin.logout();
    });

    it('cannot switch to an organization the user is not a member of', async () => {
      const bob = await ctx.createActor('bob-switch@example.com');

      const otherOrg = await ctx.admin.createOrganization('Other Org');

      await expect(bob.switchOrganization(otherOrg.id)).rejects.toThrow(NotMemberError);
    });
  });
});
