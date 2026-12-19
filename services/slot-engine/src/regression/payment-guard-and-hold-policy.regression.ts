import crypto from 'crypto';
import { Section, inspect } from '@badminton/test-harness';
import { BookingStatus } from '@badminton/database';
import { computeHeldUntil, MIN_HOLD_MS, HOLD_MINUTES_30_MS } from '../holdPolicy.js';
import { db, baseUrl, internalKey, bookingHeaders, nextAlignedHour, SlotEngineContext, TENANT_ID, BRANCH_ID } from './_fixtures';

/**
 * Demo pivot Step 1 (F-351, R2): POST /bookings/:id/confirm needs a captured payment, and the
 * tenant hold policy replaces the old 5-minute literal. Self-contained: fresh pool/rule/window per
 * section through the HTTP API, reusing TENANT_ID/BRANCH_ID. Windows are 6+ hours out so the
 * result does not depend on the time of day.
 */

const POLICY = { type: 'tiered', tiers: [{ min_hours_before_slot: 0, refund_percent: 0 }] };
const authJson = { 'Content-Type': 'application/json', Authorization: `Bearer ${internalKey}` };

async function freshWindow(hoursFromNow: number): Promise<{ poolId: string; windowId: string; startTime: Date }> {
  const poolRes = await fetch(`${baseUrl}/resource-pools`, {
    method: 'POST',
    headers: authJson,
    body: JSON.stringify({
      tenantId: TENANT_ID, branchId: BRANCH_ID, allocationMode: 'POOLED', capacity: 4,
      name: `Step1 Pool ${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    }),
  });
  const pool = ((await poolRes.json()) as any).data;
  await fetch(`${baseUrl}/booking-rules`, {
    method: 'POST', headers: authJson, body: JSON.stringify({ resourcePoolId: pool.id, cancellationPolicyJson: POLICY }),
  });
  const start = nextAlignedHour(hoursFromNow);
  const winRes = await fetch(`${baseUrl}/resource-pools/${pool.id}/availability-windows`, {
    method: 'POST', headers: authJson,
    body: JSON.stringify({ startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600000).toISOString() }),
  });
  const win = ((await winRes.json()) as any).data;
  return { poolId: pool.id, windowId: win.id, startTime: new Date(win.startTime) };
}

async function guestHold(userId: string, poolId: string, windowId: string) {
  const res = await inspect(
    await fetch(`${baseUrl}/bookings`, {
      method: 'POST',
      headers: bookingHeaders(userId, `step1-${userId}-${Date.now()}`),
      body: JSON.stringify({ branchId: BRANCH_ID, resourcePoolId: poolId, windowId }),
    }),
  );
  if (res.status !== 201) throw new Error(`Expected hold 201, got ${res.status}: ${res.raw}`);
  return (res.json?.data ?? res.json) as any;
}

const confirm = async (id: string) =>
  inspect(await fetch(`${baseUrl}/bookings/${id}/confirm`, { method: 'POST', headers: { Authorization: `Bearer ${internalKey}` } }));

export const paymentGuardAndHoldPolicySections: Section<SlotEngineContext>[] = [
  {
    name: 'Step 1 (F-351): confirm is refused without a captured payment, a pending intent does not count, a captured one confirms, and a retry stays idempotent',
    async run() {
      const { poolId, windowId } = await freshWindow(6);
      const booking = await guestHold('step1-confirm-user', poolId, windowId);

      const none = await confirm(booking.id);
      console.log('STEP1_EVIDENCE confirm_no_intent', JSON.stringify({ status: none.status, code: none.json?.error?.code }));
      if (none.status !== 409 || none.json?.error?.code !== 'PAYMENT_NOT_CAPTURED') {
        throw new Error(`Expected 409 PAYMENT_NOT_CAPTURED with no intent, got ${none.status}: ${none.raw}`);
      }
      if ((await db.booking.findUnique({ where: { id: booking.id } }))?.status !== BookingStatus.HELD) {
        throw new Error('A refused confirm must leave the booking HELD');
      }

      const intent = await db.paymentIntent.create({
        data: {
          tenantId: TENANT_ID, userId: booking.userId, amount: 10000, purpose: 'guest_booking',
          referenceId: booking.id, status: 'pending', gatewayRef: `step1_pending_${booking.id}`,
        },
      });
      const pending = await confirm(booking.id);
      if (pending.status !== 409 || pending.json?.error?.code !== 'PAYMENT_NOT_CAPTURED') {
        throw new Error(`A pending intent must not confirm, got ${pending.status}: ${pending.raw}`);
      }

      // A captured intent of ANOTHER purpose or another booking must not count either.
      await db.paymentIntent.create({
        data: {
          tenantId: TENANT_ID, userId: booking.userId, amount: 100, purpose: 'subscription_billing',
          referenceId: booking.id, status: 'captured', gatewayRef: `step1_wrongpurpose_${booking.id}`,
        },
      });
      const wrongPurpose = await confirm(booking.id);
      if (wrongPurpose.status !== 409) throw new Error(`A captured intent of another purpose must not confirm, got ${wrongPurpose.status}`);

      await db.paymentIntent.update({ where: { id: intent.id }, data: { status: 'captured' } });
      const ok = await confirm(booking.id);
      console.log('STEP1_EVIDENCE confirm_captured', JSON.stringify({ status: ok.status }));
      if (ok.status !== 200 || (ok.json?.data ?? ok.json)?.status !== BookingStatus.CONFIRMED) {
        throw new Error(`Expected 200 CONFIRMED with a captured intent, got ${ok.status}: ${ok.raw}`);
      }
      const again = await confirm(booking.id);
      if (again.status !== 200) throw new Error(`Retried confirm must stay idempotent (200), got ${again.status}`);
    },
  },

  {
    name: 'Step 1 (R2): hold TTL follows Tenant.holdPolicy: default 30 minutes, UNTIL_SLOT_START ends at the slot start',
    async run() {
      const before = await db.tenant.findUnique({ where: { id: TENANT_ID }, select: { holdPolicy: true, paymentMode: true } });
      if (before?.holdPolicy !== 'MINUTES_30' || before?.paymentMode !== 'OFFLINE') {
        throw new Error(`Expected tenant defaults MINUTES_30 / OFFLINE, got ${JSON.stringify(before)}`);
      }
      try {
        const a = await freshWindow(6);
        const b30 = await guestHold('step1-hold-30', a.poolId, a.windowId);
        const row30 = await db.booking.findUniqueOrThrow({ where: { id: b30.id } });
        const ttl30 = row30.heldUntil.getTime() - row30.heldAt.getTime();
        console.log('STEP1_EVIDENCE hold_minutes_30', JSON.stringify({ ttlMinutes: ttl30 / 60000 }));
        if (Math.abs(ttl30 - HOLD_MINUTES_30_MS) > 2000) throw new Error(`Expected a 30-minute hold, got ${ttl30 / 60000} minutes`);

        await db.tenant.update({ where: { id: TENANT_ID }, data: { holdPolicy: 'UNTIL_SLOT_START' } });
        const c = await freshWindow(7);
        const bStart = await guestHold('step1-hold-start', c.poolId, c.windowId);
        const rowStart = await db.booking.findUniqueOrThrow({ where: { id: bStart.id } });
        console.log('STEP1_EVIDENCE hold_until_slot_start', JSON.stringify({ heldUntil: rowStart.heldUntil, slotStart: c.startTime }));
        if (rowStart.heldUntil.getTime() !== c.startTime.getTime()) {
          throw new Error(`Expected heldUntil = slot start ${c.startTime.toISOString()}, got ${rowStart.heldUntil.toISOString()}`);
        }
      } finally {
        await db.tenant.update({ where: { id: TENANT_ID }, data: { holdPolicy: 'MINUTES_30' } });
      }
    },
  },

  {
    name: 'Step 1 (R2): a slot starting in 2 minutes is held for the 5-minute floor through the real route, under both policies',
    async run() {
      const poolRes = await fetch(`${baseUrl}/resource-pools`, {
        method: 'POST', headers: authJson,
        body: JSON.stringify({ tenantId: TENANT_ID, branchId: BRANCH_ID, allocationMode: 'POOLED', capacity: 4, name: `Step1 NearStart ${Date.now()}-${crypto.randomBytes(4).toString('hex')}` }),
      });
      const pool = ((await poolRes.json()) as any).data;
      await fetch(`${baseUrl}/booking-rules`, { method: 'POST', headers: authJson, body: JSON.stringify({ resourcePoolId: pool.id, cancellationPolicyJson: POLICY }) });
      try {
        for (const [policy, user] of [['MINUTES_30', 'step1-near-30'], ['UNTIL_SLOT_START', 'step1-near-start']] as const) {
          await db.tenant.update({ where: { id: TENANT_ID }, data: { holdPolicy: policy } });
          const start = new Date(Date.now() + 2 * 60 * 1000);
          // A window starting in 2 minutes. Created directly: the window API may refuse near-past times.
          const win = await db.availabilityWindow.create({ data: { resourcePoolId: pool.id, startTime: start, endTime: new Date(start.getTime() + 3600000), capacity: 4 } });
          const booking = await guestHold(user, pool.id, win.id);
          const row = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
          const ttl = row.heldUntil.getTime() - row.heldAt.getTime();
          console.log('STEP1_EVIDENCE near_start_floor', JSON.stringify({ policy, ttlMinutes: ttl / 60000 }));
          if (Math.abs(ttl - MIN_HOLD_MS) > 2000) throw new Error(`${policy}: expected the 5-minute floor for a slot starting in 2 minutes, got ${ttl / 60000} minutes`);
        }
      } finally {
        await db.tenant.update({ where: { id: TENANT_ID }, data: { holdPolicy: 'MINUTES_30' } });
      }
    },
  },

  {
    name: 'Step 1 (R2): computeHeldUntil clamps a near-start slot to a 5-minute floor and never outlives the slot otherwise',
    async run() {
      const now = new Date('2026-12-21T10:00:00.000Z');
      const at = (mins: number) => new Date(now.getTime() + mins * 60000);
      const cases: [string, string, Date, number][] = [
        ['MINUTES_30', 'far slot', at(240), 30],
        ['MINUTES_30', 'slot in 20 min ends at slot start', at(20), 20],
        ['MINUTES_30', 'slot in 2 min uses the 5-minute floor', at(2), 5],
        ['MINUTES_30', 'slot already started uses the floor', at(-10), 5],
        ['UNTIL_SLOT_START', 'far slot', at(240), 240],
        ['UNTIL_SLOT_START', 'slot in 2 min uses the floor', at(2), 5],
        ['UNTIL_SLOT_START', 'slot already started uses the floor', at(-10), 5],
      ];
      for (const [policy, label, slotStart, expectMin] of cases) {
        const got = (computeHeldUntil(policy, slotStart, now).getTime() - now.getTime()) / 60000;
        if (got !== expectMin) throw new Error(`${policy} / ${label}: expected ${expectMin} min, got ${got}`);
      }
      if (computeHeldUntil(undefined, at(240), now).getTime() - now.getTime() !== HOLD_MINUTES_30_MS) {
        throw new Error('A missing policy must behave as MINUTES_30');
      }
      if (MIN_HOLD_MS !== 5 * 60 * 1000) throw new Error('MIN_HOLD_MS changed');
    },
  },
];
