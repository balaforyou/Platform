import crypto from 'crypto';
import { Section, inspect, fixtureZone } from '@badminton/test-harness';
import {
  db,
  baseUrl,
  internalKey,
  bookingHeaders,
  SlotEngineContext,
  BRANCH_ID,
  ZONED_BRANCH_ID,
  TENANT_ID,
  USER_ID_1,
} from './_fixtures';

/**
 * F-353 — a CLOSED availability override is enforced on windows that were generated BEFORE the
 * override was saved. Before the fix a guest POST /bookings and an admin POST /bookings/negotiated
 * both returned 201 on a closed day and the closed day's slots still listed as bookable.
 *
 * Self-contained: fresh pool per section, windows written straight to the table so they exist
 * before the override (the exact "holiday set after generation" order Day 0 reproduced).
 */

const jsonHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${internalKey}` };

async function createPool(branchId: string) {
  const res = await fetch(`${baseUrl}/resource-pools`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      tenantId: TENANT_ID,
      branchId,
      name: `F-353 Pool ${crypto.randomBytes(4).toString('hex')}`,
      allocationMode: 'POOLED',
      capacity: 4,
    }),
  });
  return ((await res.json()) as any).data;
}

async function createWindowAt(poolId: string, start: Date) {
  return db.availabilityWindow.create({
    data: { resourcePoolId: poolId, startTime: start, endTime: new Date(start.getTime() + 3600_000), capacity: 4 },
  });
}

/** UTC instant at `hh:mm` on today + `daysAhead` (inside the default 7-day guest horizon). */
function utcAt(daysAhead: number, hh: number, mm: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysAhead, hh, mm));
}

async function setClosed(poolId: string, date: string) {
  const res = await inspect(
    await fetch(`${baseUrl}/resource-pools/${poolId}/availability-overrides`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ date, type: 'CLOSED', reason: 'F-353 holiday' }),
    }),
  );
  if (res.status !== 200 && res.status !== 201) throw new Error(`override create failed ${res.status}: ${res.raw}`);
}

async function guestBook(userId: string, key: string, branchId: string, poolId: string, windowId: string) {
  return inspect(
    await fetch(`${baseUrl}/bookings`, {
      method: 'POST',
      headers: bookingHeaders(userId, key),
      body: JSON.stringify({ branchId, resourcePoolId: poolId, windowId }),
    }),
  );
}

async function negotiated(userId: string, key: string, branchId: string, poolId: string, windowId: string) {
  return inspect(
    await fetch(`${baseUrl}/bookings/negotiated`, {
      method: 'POST',
      headers: { ...jsonHeaders, 'idempotency-key': key },
      body: JSON.stringify({
        tenantId: TENANT_ID, branchId, userId, resourcePoolId: poolId, windowId, negotiatedPrice: 100,
      }),
    }),
  );
}

async function listed(poolId: string, date: string): Promise<number> {
  const res = await inspect(await fetch(`${baseUrl}/resource-pools/${poolId}/availability?date=${date}`));
  const slots = res.json?.data ?? res.json;
  return Array.isArray(slots) ? slots.length : -1;
}

function expectCode(res: any, status: number, code: string, label: string) {
  if (res.status !== status || res.json?.error?.code !== code) {
    throw new Error(`${label}: expected ${status} ${code}, got ${res.status}: ${res.raw}`);
  }
}

export const closedDateSections: Section<SlotEngineContext>[] = [
  {
    name: 'F-353: closing a date AFTER its windows exist blocks all three booking paths and hides the slots; deleting the override reopens it',
    async run() {
      const pool = await createPool(BRANCH_ID);
      const closedStart = utcAt(2, 10, 0);
      const otherStart = utcAt(3, 10, 0);
      const closedWin = await createWindowAt(pool.id, closedStart);
      const closedWin2 = await createWindowAt(pool.id, new Date(closedStart.getTime() + 3600_000));
      const otherWin = await createWindowAt(pool.id, otherStart);
      const closedDate = closedStart.toISOString().slice(0, 10);

      const before = await listed(pool.id, closedDate);
      await setClosed(pool.id, closedDate);
      const after = await listed(pool.id, closedDate);
      console.log('F353_EVIDENCE listing', JSON.stringify({ before, after }));
      if (before < 2 || after !== 0) throw new Error(`closed date must list 0 slots (was ${before}), got ${after}`);

      expectCode(await guestBook(USER_ID_1, 'f353-guest', BRANCH_ID, pool.id, closedWin.id), 409, 'DATE_CLOSED', 'POST /bookings');
      expectCode(await negotiated(USER_ID_1, 'f353-neg', BRANCH_ID, pool.id, closedWin.id), 409, 'DATE_CLOSED', 'POST /bookings/negotiated');

      const order = await inspect(
        await fetch(`${baseUrl}/booking-orders`, {
          method: 'POST',
          headers: bookingHeaders(USER_ID_1, 'f353-order'),
          body: JSON.stringify({ branchId: BRANCH_ID, windowIds: [closedWin.id, closedWin2.id] }),
        }),
      );
      const body = order.json?.data ?? order.json;
      console.log('F353_EVIDENCE booking_orders', JSON.stringify({ status: order.status, held: body?.held?.length, rejected: body?.rejected }));
      if ((body?.held?.length ?? 0) !== 0 || !(body?.rejected ?? []).every((r: any) => r.code === 'DATE_CLOSED') || (body?.rejected ?? []).length !== 2) {
        throw new Error(`POST /booking-orders must reject both closed-day windows with DATE_CLOSED: ${order.raw}`);
      }
      const rows = await db.booking.count({ where: { windowId: { in: [closedWin.id, closedWin2.id] } } });
      if (rows !== 0) throw new Error(`no booking rows may exist on the closed day, found ${rows}`);

      // Another day, same pool: unaffected.
      const ok = await guestBook(USER_ID_1, 'f353-other', BRANCH_ID, pool.id, otherWin.id);
      if (ok.status !== 201) throw new Error(`other day must stay bookable, got ${ok.status}: ${ok.raw}`);

      // Reopen: delete the override.
      const overrides = await db.availabilityOverride.findMany({ where: { resourcePoolId: pool.id } });
      const del = await fetch(`${baseUrl}/resource-pools/${pool.id}/availability-overrides/${overrides[0].id}`, {
        method: 'DELETE',
        headers: jsonHeaders,
      });
      if (del.status >= 300) throw new Error(`override delete failed ${del.status}`);
      const reopened = await guestBook('f353-user-2', 'f353-reopen', BRANCH_ID, pool.id, closedWin.id);
      console.log('F353_EVIDENCE reopened', JSON.stringify({ status: reopened.status }));
      if (reopened.status !== 201) throw new Error(`deleting the override must reopen the day, got ${reopened.status}: ${reopened.raw}`);
    },
  },

  {
    name: 'F-353: the closed date is the BRANCH-local date (near-midnight window), not the UTC date',
    async run() {
      const zone = fixtureZone();
      const pool = await createPool(ZONED_BRANCH_ID);
      const start = utcAt(2, 23, 30);
      const win = await createWindowAt(pool.id, start);
      const utcDate = start.toISOString().slice(0, 10);
      const localDate = new Date(start.getTime() + zone.offsetHours * 3600_000).toISOString().slice(0, 10);
      console.log('F353_EVIDENCE zone', JSON.stringify({ zone: zone.name, utcDate, localDate }));

      if (localDate !== utcDate) {
        // Closing the UTC date (a different branch day) must NOT block this window.
        await setClosed(pool.id, utcDate);
        const stillOpen = await guestBook(USER_ID_1, 'f353-zone-utc', ZONED_BRANCH_ID, pool.id, win.id);
        if (stillOpen.status !== 201) throw new Error(`closing the UTC date must not close the branch-local day, got ${stillOpen.status}: ${stillOpen.raw}`);
        await db.booking.deleteMany({ where: { windowId: win.id } });
      }
      await setClosed(pool.id, localDate);
      expectCode(await guestBook('f353-zone-user', 'f353-zone-local', ZONED_BRANCH_ID, pool.id, win.id), 409, 'DATE_CLOSED', 'branch-local closed date');
    },
  },

  {
    name: 'F-353: booking-conflicts counts HELD bookings on a date',
    async run() {
      const pool = await createPool(BRANCH_ID);
      const start = utcAt(2, 12, 0);
      const win = await createWindowAt(pool.id, start);
      const held = await guestBook(USER_ID_1, 'f353-held', BRANCH_ID, pool.id, win.id);
      if (held.status !== 201) throw new Error(`hold setup failed ${held.status}: ${held.raw}`);
      const date = start.toISOString().slice(0, 10);
      const res = await inspect(
        await fetch(`${baseUrl}/resource-pools/${pool.id}/booking-conflicts?date=${date}`, { headers: jsonHeaders }),
      );
      const count = (res.json?.data ?? res.json)?.count;
      console.log('F353_EVIDENCE conflicts_held', JSON.stringify({ count }));
      if (count !== 1) throw new Error(`a HELD booking must be counted, got ${res.raw}`);
    },
  },
];
