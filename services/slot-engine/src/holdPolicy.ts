import { HoldPolicy } from '@badminton/database';

/**
 * Demo pivot Step 1 (R2): how long a guest HELD booking is kept before the held_booking_expiry job
 * releases it. Tenant-wide `Tenant.holdPolicy` (Chief ruling 19 Dec 2026): MINUTES_30 (default) or
 * UNTIL_SLOT_START. Replaces the 5-minute literal that was inlined at three hold-creation sites.
 *
 * Near-start rule: a hold never ends before MIN_HOLD_MS from now, so a slot that starts in two
 * minutes can still be paid for (the old fixed TTL was 5 minutes, so a booking made just before a
 * slot is no worse off). The hold never outlives the slot start unless that floor applies.
 */
export const HOLD_MINUTES_30_MS = 30 * 60 * 1000;
export const MIN_HOLD_MS = 5 * 60 * 1000;

export function computeHeldUntil(policy: HoldPolicy | string | null | undefined, slotStart: Date, now: Date): Date {
  const floor = now.getTime() + MIN_HOLD_MS;
  const target = policy === 'UNTIL_SLOT_START'
    ? slotStart.getTime()
    : Math.min(now.getTime() + HOLD_MINUTES_30_MS, slotStart.getTime());
  return new Date(Math.max(target, floor));
}

/** Read the tenant's policy inside the booking transaction and resolve `heldUntil`. */
export async function resolveHeldUntil(
  tx: { tenant: { findUnique: (args: any) => Promise<{ holdPolicy: HoldPolicy } | null> } },
  tenantId: string,
  slotStart: Date,
  now: Date,
): Promise<Date> {
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { holdPolicy: true } });
  return computeHeldUntil(tenant?.holdPolicy, slotStart, now);
}
