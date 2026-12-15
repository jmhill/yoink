import { usingDrivers, describe, it, expect, beforeAll, afterAll } from '@yoink/acceptance-testing';
import type { BrowserActor } from '@yoink/acceptance-testing';
import { NotMemberError, UnsupportedOperationError } from '@yoink/acceptance-testing';

/**
 * Session info with personal-org membership comes from signup-shaped actors
 * (Playwright). Switching organizations requires a web session. HTTP only
 * covers the unsupported token-path refusal.
 */
usingDrivers(['http'] as const, (ctx) => {
  describe(`Switching organizations — HTTP stubs [${ctx.driverName}]`, () => {
    beforeAll(async () => {
      await ctx.admin.login();
    });

    afterAll(async () => {
      await ctx.admin.logout();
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

    it('can view session info including organizations', async () => {
      const alice = await ctx.createActor('alice-switch@example.com');

      const session = await alice.getSessionInfo();

      expect(session.user.email).toContain('alice-switch');
      expect(session.organizationId).toBeDefined();
      expect(session.organizations).toBeDefined();
      expect(session.organizations.length).toBeGreaterThanOrEqual(1);

      const personalOrg = session.organizations.find((org) => org.isPersonal);
      expect(personalOrg).toBeDefined();
      expect(personalOrg?.role).toBe('owner');
    });

    it('session info includes current organization and role', async () => {
      const carol = await ctx.createActor('carol-session@example.com');

      const session = await carol.getSessionInfo();

      const currentOrg = session.organizations.find((org) => org.id === session.organizationId);
      expect(currentOrg).toBeDefined();
      expect(currentOrg?.isPersonal).toBe(true);
      expect(currentOrg?.role).toBe('owner');
    });

    it('cannot switch to an organization the user is not a member of', async () => {
      const bob = await ctx.createActor('bob-switch@example.com');

      const otherOrg = await ctx.admin.createOrganization('Other Org');

      await expect(bob.switchOrganization(otherOrg.id)).rejects.toThrow(NotMemberError);
    });
  });
});
