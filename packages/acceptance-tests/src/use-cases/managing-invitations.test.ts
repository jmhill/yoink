import { usingDrivers, describe, it, expect, beforeAll, afterAll } from '@yoink/acceptance-testing';
import type { CoreActor, HttpContext } from '@yoink/acceptance-testing';
import {
  ForbiddenError,
  NotFoundError,
} from '@yoink/acceptance-testing';

/**
 * Organization invitations.
 *
 * Create / list / revoke / accept domain rules run on the HTTP token path
 * (`/api/invitations`). Playwright keeps a short smoke journey (create + accept
 * via session) so PR smoke still covers “invite someone.”
 *
 * Permission model:
 * - Only admins and owners can create invitations
 * - Only admins and owners can view pending invitations
 * - Only admins and owners can revoke invitations
 * - Members cannot perform any invitation operations
 */

const stamp = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const actorInOrg = async (
  ctx: HttpContext,
  orgId: string,
  email: string,
  role: 'admin' | 'member'
): Promise<CoreActor> => {
  const user = await ctx.admin.createUser(orgId, email, { role, name: email.split('@')[0] });
  const { rawToken } = await ctx.admin.createToken(orgId, user.id, 'invite-test');
  return ctx.createActorWithCredentials({
    email: user.email,
    userId: user.id,
    organizationId: orgId,
    token: rawToken,
  });
};

usingDrivers(['http'] as const, (ctx) => {
  describe(`Managing organization invitations [${ctx.driverName}]`, () => {
    beforeAll(async () => {
      await ctx.admin.login();
    });

    afterAll(async () => {
      await ctx.admin.logout();
    });

    it('admin can create invitation with member role', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Invite Member Org ${id}`);
      const admin = await actorInOrg(ctx, org.id, `admin-invite-${id}@example.com`, 'admin');

      const invitation = await admin.createInvitation({ role: 'member' });

      expect(invitation.code).toBeDefined();
      expect(invitation.code.length).toBeGreaterThanOrEqual(8);
      expect(invitation.role).toBe('member');
      expect(invitation.organizationId).toBe(org.id);
    });

    it('admin can create invitation with admin role', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Invite Admin Org ${id}`);
      const admin = await actorInOrg(ctx, org.id, `admin-inviteadmin-${id}@example.com`, 'admin');

      const invitation = await admin.createInvitation({ role: 'admin' });

      expect(invitation.role).toBe('admin');
    });

    it('admin can create invitation with email restriction', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Invite Email Org ${id}`);
      const admin = await actorInOrg(ctx, org.id, `admin-inviteemail-${id}@example.com`, 'admin');

      const invitation = await admin.createInvitation({
        role: 'member',
        email: `restricted-${id}@example.com`,
      });

      expect(invitation.email).toBe(`restricted-${id}@example.com`);
    });

    it('admin can view pending invitations', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`View Invites Org ${id}`);
      const admin = await actorInOrg(ctx, org.id, `admin-viewinvites-${id}@example.com`, 'admin');

      await admin.createInvitation({ role: 'member' });
      await admin.createInvitation({ role: 'admin' });

      const pending = await admin.listPendingInvitations();

      expect(pending.length).toBeGreaterThanOrEqual(2);
      expect(pending.some((i) => i.role === 'member')).toBe(true);
      expect(pending.some((i) => i.role === 'admin')).toBe(true);
    });

    it('admin can revoke invitation', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Revoke Invite Org ${id}`);
      const admin = await actorInOrg(ctx, org.id, `admin-revoke-${id}@example.com`, 'admin');

      const invitation = await admin.createInvitation({ role: 'member' });
      await admin.revokeInvitation(invitation.id);

      const pending = await admin.listPendingInvitations();
      expect(pending.some((i) => i.id === invitation.id)).toBe(false);
    });

    it('revoking non-existent invitation throws NotFoundError', async () => {
      const actor = await ctx.createActor(`revoke-notfound-${stamp()}@example.com`);

      const nonExistentId = '00000000-0000-0000-0000-000000000000';
      await expect(actor.revokeInvitation(nonExistentId)).rejects.toThrow(NotFoundError);
    });

    it('member cannot create invitation', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Member No Invite Org ${id}`);
      const member = await actorInOrg(ctx, org.id, `member-noinvite-${id}@example.com`, 'member');

      await expect(member.createInvitation({ role: 'member' })).rejects.toThrow(ForbiddenError);
    });

    it('member cannot view pending invitations', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Member No View Org ${id}`);
      const member = await actorInOrg(ctx, org.id, `member-noview-${id}@example.com`, 'member');

      await expect(member.listPendingInvitations()).rejects.toThrow(ForbiddenError);
    });

    it('tenant admin can manage invitations in their org', async () => {
      // HTTP createActor provisions an admin tenant (no signup personal org).
      const owner = await ctx.createActor(`owner-invites-${stamp()}@example.com`);

      const invitation = await owner.createInvitation({ role: 'admin' });
      expect(invitation.code).toBeDefined();

      const pending = await owner.listPendingInvitations();
      expect(pending.some((i) => i.id === invitation.id)).toBe(true);

      await owner.revokeInvitation(invitation.id);
      const pendingAfter = await owner.listPendingInvitations();
      expect(pendingAfter.some((i) => i.id === invitation.id)).toBe(false);
    });

    it('existing user can accept invitation to join organization', async () => {
      const id = stamp();
      const existingUser = await ctx.createActor(`existing-user-${id}@example.com`);
      const originalOrgId = existingUser.organizationId;

      const targetOrg = await ctx.admin.createOrganization(`Target Org ${id}`);
      const invitation = await ctx.admin.createInvitation(targetOrg.id, { role: 'member' });

      const result = await existingUser.acceptInvitation(invitation.code);

      expect(result.organizationId).toBe(targetOrg.id);
      expect(result.organizationName).toContain('Target Org');
      expect(result.role).toBe('member');

      // Bearer tokens stay on their org; membership still appears on the session list.
      const session = await existingUser.getSessionInfo();
      expect(session.organizationId).toBe(originalOrgId);
      expect(session.organizations.some((o) => o.id === targetOrg.id)).toBe(true);
      expect(session.organizations.some((o) => o.id === originalOrgId)).toBe(true);
    });

    it('accepting invitation fails if already a member', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Already Member Org ${id}`);
      const member = await actorInOrg(ctx, org.id, `already-member-${id}@example.com`, 'member');

      const secondInvite = await ctx.admin.createInvitation(org.id, { role: 'admin' });

      await expect(member.acceptInvitation(secondInvite.code)).rejects.toThrow('Already a member');
    });

    it('accepting invitation fails for expired invitation', async () => {
      const existingUser = await ctx.createActor(`expired-invite-${stamp()}@example.com`);

      await expect(existingUser.acceptInvitation('EXPIRED1')).rejects.toThrow();
    });
  });
});

/**
 * PR smoke: invite someone through the session / Playwright path.
 */
usingDrivers(['playwright'] as const, (ctx) => {
  describe(`Managing organization invitations — smoke [${ctx.driverName}]`, () => {
    beforeAll(async () => {
      await ctx.admin.login();
    });

    afterAll(async () => {
      await ctx.admin.logout();
    });

    it('admin can create an invitation and an existing user can accept it', async () => {
      const id = stamp();
      const org = await ctx.admin.createOrganization(`Smoke Invite Org ${id}`);
      const adminInvite = await ctx.admin.createInvitation(org.id, { role: 'admin' });
      const admin = await ctx.createActorWithInvitation(
        adminInvite.code,
        `admin-smoke-invite-${id}@example.com`
      );
      await admin.switchOrganization(org.id);

      const invitation = await admin.createInvitation({ role: 'member' });
      expect(invitation.code.length).toBeGreaterThanOrEqual(8);

      const existingUser = await ctx.createActor(`smoke-join-${id}@example.com`);
      const result = await existingUser.acceptInvitation(invitation.code);
      expect(result.organizationId).toBe(org.id);
      expect(result.role).toBe('member');

      const session = await existingUser.getSessionInfo();
      expect(session.organizationId).toBe(org.id);
      expect(session.organizations.some((o) => o.id === org.id)).toBe(true);
    }, 60_000);
  });
});
