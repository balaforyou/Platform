import { Section, signJwt, inspect } from '@badminton/test-harness';
import { db, slotEngineUrl, paymentUrl, internalKey, futureAlignedHour, PaymentContext, TENANT_ID, BRANCH_ID, USER_ID } from './_fixtures';

/**
 * STEP 2 (pay-at-venue) — POST /bookings/:id/record-payment
 * Records cash / UPI on an EXISTING held booking: captured intent + recorder columns, then the
 * guarded slot-engine confirm. Shares one code path with /bookings/manual.
 */
const ownerJwt = `Bearer ${signJwt({ userId: 'rp-owner', tenantId: TENANT_ID, roles: ['owner'], userType: 'MEMBER' })}`;
const wrongBranchJwt = `Bearer ${signJwt({ userId: 'rp-mgr', tenantId: TENANT_ID, roles: ['branch_manager:99999999-9999-9999-9999-999999999999'], userType: 'MEMBER' })}`;
const nonAdminJwt = `Bearer ${signJwt({ userId: 'rp-member', tenantId: TENANT_ID, roles: [], userType: 'MEMBER' })}`;

let seq = 0;
let POOL_ID = '';

async function heldBooking(price = 300): Promise<string> {
  seq += 1;
  const start = futureAlignedHour(400 + seq * 2);
  const end = futureAlignedHour(401 + seq * 2);
  const w = await fetch(`${slotEngineUrl}/resource-pools/${POOL_ID}/availability-windows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${internalKey}` },
    body: JSON.stringify({ startTime: start.toISOString(), endTime: end.toISOString(), capacity: 5 }),
  });
  const windowId = ((await w.json()) as any).data.id;
  const res = await inspect(await fetch(`${slotEngineUrl}/bookings/negotiated`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `rp-hold-${Date.now()}-${seq}`, Authorization: `Bearer ${internalKey}` },
    body: JSON.stringify({ tenantId: TENANT_ID, branchId: BRANCH_ID, resourcePoolId: POOL_ID, windowId, userId: USER_ID, negotiatedPrice: price }),
  }));
  return res.json.data.id;
}

const record = (id: string, body: unknown, key: string, auth: string = ownerJwt) =>
  fetch(`${paymentUrl}/bookings/${id}/record-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, Authorization: auth },
    body: JSON.stringify(body),
  });

function expect(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

export const recordPaymentSections: Section<PaymentContext>[] = [
  {
    name: 'Step 2 record-payment — cash on a held booking: captured intent with recorder, time and method; booking CONFIRMED; retry is idempotent',
    async run(ctx) {
      POOL_ID = ctx.pool.id;
      const id = await heldBooking(300);
      const res = await inspect(await record(id, { paymentMethod: 'cash', amount: 300 }, 'rp-cash-1'));
      expect(res.status === 200, `expected 200, got ${res.status}`);
      const booking = await db.booking.findUnique({ where: { id } });
      expect(booking?.status === 'CONFIRMED', `booking status ${booking?.status}`);
      const intents = await db.paymentIntent.findMany({ where: { referenceId: id } });
      expect(intents.length === 1, `expected 1 intent, got ${intents.length}`);
      const i = intents[0];
      expect(i.status === 'captured' && i.amount === 30000, `intent ${i.status}/${i.amount}`);
      expect(i.gatewayRef.startsWith('cash_'), `gatewayRef ${i.gatewayRef}`);
      expect(i.recordedByUserId === 'rp-owner', `recordedByUserId ${i.recordedByUserId}`);
      expect(i.method === 'cash', `method ${i.method}`);
      expect(i.recordedAt instanceof Date && Math.abs(Date.now() - i.recordedAt.getTime()) < 60_000, 'recordedAt not set to now');
      const retry = await record(id, { paymentMethod: 'cash', amount: 300 }, 'rp-cash-1');
      expect(retry.status === 200, `retry expected 200, got ${retry.status}`);
      expect((await db.paymentIntent.count({ where: { referenceId: id } })) === 1, 'retry created a second intent');
    },
  },
  {
    name: 'Step 2 record-payment — UPI: needs a transaction id; same id on another booking is 409 and that booking stays HELD; same booking retry is fine',
    async run() {
      const a = await heldBooking(200);
      const b = await heldBooking(200);
      const missing = await record(a, { paymentMethod: 'upi_qr' }, 'rp-upi-0');
      expect(missing.status === 400, `missing txn id: expected 400, got ${missing.status}`);
      const ok = await inspect(await record(a, { paymentMethod: 'upi_qr', upiTransactionId: 'RP-TXN-1' }, 'rp-upi-1'));
      expect(ok.status === 200, `expected 200, got ${ok.status}`);
      const i = await db.paymentIntent.findFirst({ where: { referenceId: a } });
      expect(i?.gatewayRef === 'upi_RP-TXN-1' && i.method === 'upi_qr', `intent ${i?.gatewayRef}/${i?.method}`);
      const dup = await record(b, { paymentMethod: 'upi_qr', upiTransactionId: 'RP-TXN-1' }, 'rp-upi-2');
      const dupBody = (await dup.json()) as any;
      expect(dup.status === 409 && (dupBody.code ?? dupBody.error?.code) === 'UPI_TRANSACTION_ID_ALREADY_USED', `dup: ${dup.status} ${JSON.stringify(dupBody)}`);
      expect((await db.booking.findUnique({ where: { id: b } }))?.status === 'HELD', 'second booking was confirmed against another booking\'s payment');
      const again = await record(a, { paymentMethod: 'upi_qr', upiTransactionId: 'RP-TXN-1' }, 'rp-upi-1');
      expect(again.status === 200, `same-booking retry expected 200, got ${again.status}`);
    },
  },
  {
    name: 'Step 2 record-payment — rejects a wrong amount (400), another branch\'s manager and a non-admin (403), a cancelled booking (409) and an expired hold (409); the confirm guard still holds without payment',
    async run() {
      const id = await heldBooking(300);
      const part = await record(id, { paymentMethod: 'cash', amount: 100 }, 'rp-amt');
      expect(part.status === 400, `part payment: expected 400, got ${part.status}`);
      const wrong = await record(id, { paymentMethod: 'cash' }, 'rp-wb', wrongBranchJwt);
      expect(wrong.status === 403, `wrong-branch: expected 403, got ${wrong.status}`);
      const member = await record(id, { paymentMethod: 'cash' }, 'rp-na', nonAdminJwt);
      expect(member.status === 403, `non-admin: expected 403, got ${member.status}`);
      expect((await db.paymentIntent.count({ where: { referenceId: id } })) === 0, 'a rejected call left an intent behind');
      const noPay = await fetch(`${slotEngineUrl}/bookings/${id}/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${internalKey}` }, body: '{}' });
      expect(noPay.status === 409, `confirm without payment: expected 409, got ${noPay.status}`);

      await db.booking.update({ where: { id }, data: { heldUntil: new Date(Date.now() - 60_000) } });
      const expired = await record(id, { paymentMethod: 'cash' }, 'rp-exp');
      expect(expired.status === 409, `expired hold: expected 409, got ${expired.status}`);

      const c = await heldBooking(300);
      await db.booking.update({ where: { id: c }, data: { status: 'CANCELLED' } });
      const cancelled = await record(c, { paymentMethod: 'cash' }, 'rp-can');
      expect(cancelled.status === 409, `cancelled: expected 409, got ${cancelled.status}`);
    },
  },
  {
    name: 'Step 2 guest-ledger — a HELD row carries heldUntil (the pay-by deadline) and no payment; after recording it is CONFIRMED with the cash method',
    async run() {
      const id = await heldBooking(250);
      const rows = async () => {
        const r = await inspect(await fetch(`${slotEngineUrl}/resource-pools/${POOL_ID}/guest-ledger?status=HELD`, { headers: { Authorization: `Bearer ${internalKey}` } }));
        return (r.json.data ?? r.json) as any[];
      };
      const held = (await rows()).find((r) => r.bookingId === id);
      expect(!!held && held.status === 'HELD' && !!held.heldUntil && held.payment === null, `held row: ${JSON.stringify(held)}`);
      expect(new Date(held.heldUntil).getTime() > Date.now(), 'heldUntil is not in the future');
      await record(id, { paymentMethod: 'cash' }, 'rp-ledger');
      expect(!(await rows()).some((r) => r.bookingId === id), 'recorded booking still listed as awaiting payment');
    },
  },
];
