import { Section, signJwt, inspect } from '@badminton/test-harness';
import { db, baseUrl, internalKey, guestToken, SlotEngineContext } from './_fixtures';

/**
 * Step 3 (demo tenant) — PATCH /resource-pools/:id/resources/:resourceId renames a court.
 * Same gates as the create route: admin auth, GUEST_BOOKING write entitlement, pool scope.
 * Bookings reference resourceId, so a rename must never touch booking data.
 */

const DAY = 24 * 60 * 60 * 1000;

async function makePool(label: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const tenant = await db.tenant.create({
    data: { name: `Rename ${label} ${suffix}`, subdomain: `rn-${label}-${suffix}`.toLowerCase().slice(0, 40) },
  });
  const branch = await db.branch.create({
    data: { tenantId: tenant.id, name: `Rename ${label} branch`, status: 'ACTIVE', timezone: 'UTC' },
  });
  const poolRes = await fetch(`${baseUrl}/resource-pools`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${internalKey}` },
    body: JSON.stringify({ tenantId: tenant.id, branchId: branch.id, name: `Courts ${label}`, allocationMode: 'POOLED', capacity: 2 }),
  });
  const pool = ((await poolRes.json()) as any).data;
  await db.moduleEntitlement.create({
    data: { tenantId: tenant.id, module: 'GUEST_BOOKING', startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + 30 * DAY) },
  });
  const mk = async (name: string) =>
    ((await (await fetch(`${baseUrl}/resource-pools/${pool.id}/resources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${internalKey}` },
      body: JSON.stringify({ name }),
    })).json()) as any).data;
  return { tenant, branch, pool, c1: await mk('Court 1'), c2: await mk('Court 2') };
}

function rename(poolId: string, resourceId: string, token: string, name: unknown) {
  return fetch(`${baseUrl}/resource-pools/${poolId}/resources/${resourceId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name }),
  }).then(inspect);
}

function expect(res: any, status: number, code: string | null, label: string) {
  const got = res.json?.error?.code ?? null;
  console.log('RENAME_EVIDENCE', label, JSON.stringify({ status: res.status, code: got }));
  if (res.status !== status || (code && got !== code)) {
    throw new Error(`${label}: expected ${status} ${code ?? ''}, got ${res.status}: ${res.raw}`);
  }
}

export const resourceRenameSections: Section<SlotEngineContext>[] = [
  {
    name: 'Step 3: PATCH /resource-pools/:id/resources/:resourceId — rename ok (trimmed), duplicate 409, bad name 400, cross-pool id 404',
    async run() {
      const { tenant, pool, c1, c2 } = await makePool('ok');
      const owner = signJwt({ userId: 'rn-owner', tenantId: tenant.id, roles: ['owner'] });

      const ok = await rename(pool.id, c1.id, owner, '  Center Court  ');
      expect(ok, 200, null, 'owner rename');
      const row = await db.resource.findUnique({ where: { id: c1.id } });
      if (row?.name !== 'Center Court') throw new Error(`name not trimmed/persisted: ${row?.name}`);

      expect(await rename(pool.id, c2.id, owner, 'center court'), 409, 'RESOURCE_NAME_TAKEN', 'case-insensitive duplicate');
      expect(await rename(pool.id, c1.id, owner, 'Center Court'), 200, null, 'rename to own current name');
      expect(await rename(pool.id, c1.id, owner, '   '), 400, 'BAD_REQUEST', 'blank name');
      expect(await rename(pool.id, c1.id, owner, 'x'.repeat(61)), 400, 'BAD_REQUEST', 'over-long name');
      expect(await rename(pool.id, c1.id, owner, 42), 400, 'BAD_REQUEST', 'non-string name');

      const other = await makePool('other');
      const ownerOther = signJwt({ userId: 'rn-owner', tenantId: other.tenant.id, roles: ['owner'] });
      expect(await rename(other.pool.id, c1.id, ownerOther, 'Stolen'), 404, 'NOT_FOUND', 'resource id from another pool');
    },
  },
  {
    name: 'Step 3: rename auth matrix — own-branch manager 200, other-branch manager 403, guest 403, lapsed entitlement 403',
    async run() {
      const { tenant, branch, pool, c1 } = await makePool('auth');
      const manager = signJwt({ userId: 'rn-mgr', tenantId: tenant.id, roles: [`branch_manager:${branch.id}`] });
      const otherManager = signJwt({
        userId: 'rn-mgr2',
        tenantId: tenant.id,
        roles: ['branch_manager:99999999-9999-9999-9999-999999999999'],
      });

      expect(await rename(pool.id, c1.id, manager, 'Manager Named'), 200, null, 'in-scope manager');
      expect(await rename(pool.id, c1.id, otherManager, 'Nope'), 403, null, 'other-branch manager');
      expect(await rename(pool.id, c1.id, guestToken('rn-guest', tenant.id), 'Nope'), 403, null, 'guest token');

      await db.moduleEntitlement.updateMany({
        where: { tenantId: tenant.id },
        data: { startDate: new Date(Date.now() - 30 * DAY), endDate: new Date(Date.now() - DAY) },
      });
      const owner = signJwt({ userId: 'rn-owner', tenantId: tenant.id, roles: ['owner'] });
      expect(await rename(pool.id, c1.id, owner, 'Nope'), 403, 'MODULE_NOT_ENTITLED', 'lapsed entitlement');
      const row = await db.resource.findUnique({ where: { id: c1.id } });
      if (row?.name !== 'Manager Named') throw new Error(`a refused rename changed the name: ${row?.name}`);
    },
  },
];
