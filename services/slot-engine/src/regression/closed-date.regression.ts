import crypto from 'crypto';
import { Section, inspect } from '@badminton/test-harness';
import { BookingStatus } from '@badminton/database';
import { db, baseUrl, internalKey, bookingHeaders, SlotEngineContext, TENANT_ID, BRANCH_ID } from './_fixtures';

/**
 * F-353 (demo pivot): a CLOSED availability override must stop BOOKING, not just new window
 * generation. Covers all three booking paths (POST /bookings, /booking-orders, /bookings/negotiated),
 * the adjacent day, reopening by deleting the override, a branch-local (Asia/Kolkata) late-evening
 * slot, the guest availability display, and the F-222 conflict count including HELD.
 * Windows are created straight through Prisma on a date 2 days ahead so the result does not depend
 * on the time of day.
 */

const authJson = { 'Content-Type': 'application/json', Authorization: `Bearer ${internalKey}` };
const IST_BRANCH_ID = '66666666-6666-6666-6666-666666666353';

function utcDay(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);
}
const dayKey = (d: string) => new Date(`${d}T00:00:00.000Z`);

async function freshPool(branchId: string) {
  const res = await fetch(`${baseUrl}/resource-pools`, {
    method: 'POST',
    headers: authJson,
    body: JSON.stringify({
      tenantId: TENANT_ID, branchId, allocationMode: 'POOLED', capacity: 4,
      name: `F353 Pool ${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    }),
  });
  const pool = ((await res.json()) as any).data;
  await fetch(`${baseUrl}/booking-rules`, {
    method: 'POST', headers: authJson,
    body: JSON.stringify({ resourcePoolId: pool.id, cancellationPolicyJson: { type: 'tiered', tiers: [{ min_hours_before_slot: 0, refund_percent: 0 }] } }),
  });
  return pool;
}

const windowAt = (poolId: string, iso: string) =>
  db.availabilityWindow.create({
    data: { resourcePoolId: poolId, startTime: new Date(iso), endTime: new Date(new Date(iso).getTime() + 3600000), capacity: 4 },
  });

const closeDay = (poolId: string, d: string) =>
  db.availabilityOverride.create({ data: { resourcePoolId: poolId, date: dayKey(d), type: 'CLOSED' } });

const postBooking = async (user: string, key: string, poolId: string, windowId: string, branchId = BRANCH_ID) =>
  inspect(await fetch(`${baseUrl}/bookings`, {
    method: 'POST', headers: bookingHeaders(user, key),
    body: JSON.stringify({ branchId, resourcePoolId: poolId, windowId }),
  }));
const postOrder = async (user: string, key: string, windowIds: string[], branchId = BRANCH_ID) =>
  inspect(await fetch(`${baseUrl}/booking-orders`, {
    method: 'POST', headers: bookingHeaders(user, key), body: JSON.stringify({ branchId, windowIds }),
  }));
const postNegotiated = async (user: string, key: string, poolId: string, windowId: string, branchId = BRANCH_ID) =>
  inspect(await fetch(`${baseUrl}/bookings/negotiated`, {
    method: 'POST', headers: { ...authJson, 'idempotency-key': key },
    body: JSON.stringify({ tenantId: TENANT_ID, branchId, userId: user, resourcePoolId: poolId, windowId, negotiatedPrice: 200 }),
  }));

function expectClosed(label: string, res: { status: number; json: any; raw: string }) {
  const code = res.json?.error?.code;
  console.log('F353_EVIDENCE', label, JSON.stringify({ status: res.status, code }));
  if (res.status !== 409 || code !== 'DATE_CLOSED') {
    throw new Error(`${label}: expected 409 DATE_CLOSED, got ${res.status}: ${res.raw}`);
  }
}

export const closedDateSections: Section<SlotEngineContext>[] = [
  {
    name: 'F-353: a CLOSED date refuses POST /bookings, /booking-orders and /bookings/negotiated with 409 DATE_CLOSED; the adjacent day books; deleting the override reopens',
    async run() {
      const pool = await freshPool(BRANCH_ID);
      const closedDate = utcDay(2);
      const openDate = utcDay(3);
      const w1 = await windowAt(pool.id, `${closedDate}T10:00:00.000Z`);
      const w2 = await windowAt(pool.id, `${closedDate}T11:00:00.000Z`);
      const w3 = await windowAt(pool.id, `${closedDate}T12:00:00.000Z`);
      const open = await windowAt(pool.id, `${openDate}T10:00:00.000Z`);
      const override = await closeDay(pool.id, closedDate);

      expectClosed('bookings', await postBooking('f353-user-a', 'f353-a', pool.id, w1.id));
      // /booking-orders reports per-window rejections inside a 201 (its existing partial-success contract).
      const order = await postOrder('f353-user-b', 'f353-b', [w2.id]);
      const orderBody = order.json?.data ?? order.json;
      console.log('F353_EVIDENCE booking_orders', JSON.stringify({ status: order.status, held: orderBody?.held?.length, rejected: orderBody?.rejected }));
      if (order.status !== 201 || orderBody.held.length !== 0 || orderBody.rejected?.[0]?.code !== 'DATE_CLOSED') {
        throw new Error(`booking_orders: expected held=[] and rejected DATE_CLOSED, got ${order.status}: ${order.raw}`);
      }
      expectClosed('negotiated', await postNegotiated('f353-user-c', 'f353-c', pool.id, w3.id));
      const leaked = await db.booking.count({ where: { windowId: { in: [w1.id, w2.id, w3.id] } } });
      if (leaked !== 0) throw new Error(`A refused closed-day booking must leave no row, found ${leaked}`);

      const adjacent = await postBooking('f353-user-d', 'f353-d', pool.id, open.id);
      if (adjacent.status !== 201) throw new Error(`Adjacent open day must still book (201), got ${adjacent.status}: ${adjacent.raw}`);

      const del = await fetch(`${baseUrl}/resource-pools/${pool.id}/availability-overrides/${override.id}`, { method: 'DELETE', headers: authJson });
      if (!del.ok) throw new Error(`Deleting the override failed: ${del.status}`);
      const reopened = await postBooking('f353-user-a', 'f353-a2', pool.id, w1.id);
      console.log('F353_EVIDENCE reopened_after_delete', JSON.stringify({ status: reopened.status }));
      if (reopened.status !== 201) throw new Error(`Deleting the override must reopen the date (201), got ${reopened.status}: ${reopened.raw}`);
    },
  },

  {
    name: 'F-353: the closed date is judged on the BRANCH-local day (Asia/Kolkata): 20:00Z is already the next day in IST',
    async run() {
      await db.branch.upsert({
        where: { id: IST_BRANCH_ID },
        update: { timezone: 'Asia/Kolkata' },
        create: { id: IST_BRANCH_ID, tenantId: TENANT_ID, name: 'F353 IST Branch', status: 'ACTIVE', timezone: 'Asia/Kolkata' },
      });
      const pool = await freshPool(IST_BRANCH_ID);
      const utcDate = utcDay(2);
      const istDate = utcDay(3); // 20:00Z on utcDate is 01:30 IST on istDate
      const late = await windowAt(pool.id, `${utcDate}T20:00:00.000Z`);

      // Closing the UTC calendar date must NOT block a slot whose local date is the next day.
      const wrongDay = await closeDay(pool.id, utcDate);
      const ok = await postBooking('f353-ist-a', 'f353-ist-a', pool.id, late.id, IST_BRANCH_ID);
      console.log('F353_EVIDENCE ist_utc_date_closed', JSON.stringify({ status: ok.status }));
      if (ok.status !== 201) throw new Error(`Closing the UTC date must not block the IST-next-day slot, got ${ok.status}: ${ok.raw}`);
      await db.booking.deleteMany({ where: { windowId: late.id } });
      await db.availabilityOverride.delete({ where: { id: wrongDay.id } });

      // Closing the branch-local date does block it.
      await closeDay(pool.id, istDate);
      expectClosed('ist_local_date', await postBooking('f353-ist-b', 'f353-ist-b', pool.id, late.id, IST_BRANCH_ID));
    },
  },

  {
    name: 'F-353: guest availability hides windows on a closed date (and shows the adjacent day); the windows still exist for admin views; override removal restores them',
    async run() {
      const pool = await freshPool(BRANCH_ID);
      const closedDate = utcDay(2);
      const openDate = utcDay(3);
      const closedWin = await windowAt(pool.id, `${closedDate}T10:00:00.000Z`);
      const openWin = await windowAt(pool.id, `${openDate}T10:00:00.000Z`);
      const override = await closeDay(pool.id, closedDate);

      const ids = async () => {
        const res = await inspect(await fetch(`${baseUrl}/resource-pools/${pool.id}/availability?from=${closedDate}T00:00:00.000Z&to=${openDate}T23:59:59.999Z`));
        const body = res.json?.data ?? res.json;
        const list: any[] = Array.isArray(body) ? body : body?.availableSlots ?? [];
        return list.map((s) => s.window?.id ?? s.windowId ?? s.id);
      };
      const hidden = await ids();
      console.log('F353_EVIDENCE availability_closed', JSON.stringify({ ids: hidden }));
      if (hidden.includes(closedWin.id)) throw new Error('A closed-date window must not appear in guest availability');
      if (!hidden.includes(openWin.id)) throw new Error('The adjacent open-date window must still appear');
      if (!(await db.availabilityWindow.findUnique({ where: { id: closedWin.id } }))) throw new Error('The window row must still exist (admin views read it)');

      await db.availabilityOverride.delete({ where: { id: override.id } });
      if (!(await ids()).includes(closedWin.id)) throw new Error('Removing the override must restore the window');
    },
  },

  {
    name: 'F-353 / F-222: booking-conflicts counts HELD bookings as well as CONFIRMED',
    async run() {
      const pool = await freshPool(BRANCH_ID);
      const d = utcDay(2);
      const w = await windowAt(pool.id, `${d}T10:00:00.000Z`);
      const held = await postBooking('f353-conf-a', 'f353-conf-a', pool.id, w.id);
      if (held.status !== 201) throw new Error(`Expected a HELD booking (201), got ${held.status}: ${held.raw}`);
      const row = await db.booking.findFirstOrThrow({ where: { windowId: w.id } });
      if (row.status !== BookingStatus.HELD) throw new Error(`Expected HELD, got ${row.status}`);

      const res = await inspect(await fetch(`${baseUrl}/resource-pools/${pool.id}/booking-conflicts?date=${d}`, { headers: authJson }));
      const count = (res.json?.data ?? res.json)?.count;
      console.log('F353_EVIDENCE conflicts_with_held', JSON.stringify({ status: res.status, count }));
      if (res.status !== 200 || count !== 1) throw new Error(`Expected count 1 for one HELD booking, got ${res.status}: ${res.raw}`);
    },
  },
];
