import type { PrismaClient } from '@badminton/database';
import { fixtureZone } from './fixtureZone';

/**
 * F-337: id of the regression branch that lives in the per-run fixture zone (branch-local ~07:00
 * at suite start). Sections that build same-day windows use it so they never run out of day.
 * Shared by the slot-engine and payment fixtures so both suites agree on the one row.
 */
export const ZONED_BRANCH_ID = '55555555-5555-5555-5555-555555555555';

/**
 * Upsert the zoned regression branch under `tenantId`. The zone is chosen once per process
 * (`fixtureZone()`), so a later suite in the same run rewrites the timezone to the same value.
 */
export async function upsertZonedBranch(db: Pick<PrismaClient, 'branch'>, tenantId: string): Promise<void> {
  const timezone = fixtureZone().name;
  await db.branch.upsert({
    where: { id: ZONED_BRANCH_ID },
    update: { timezone },
    create: { id: ZONED_BRANCH_ID, tenantId, name: 'Regression Zoned Branch', status: 'ACTIVE', timezone },
  });
}
