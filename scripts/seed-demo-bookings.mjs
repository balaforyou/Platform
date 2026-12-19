#!/usr/bin/env node
/**
 * Seeds a demo tenant (default: csc, Coimbatore Sports Club) with realistic sample bookings, so the
 * admin dashboard, ledger, "Awaiting payment" view and inventory grid are not empty in a demo.
 *
 *   node scripts/provision-tenant.mjs --config scripts/tenants/csc.json   # once, creates the tenant
 *   node scripts/seed-demo-bookings.mjs --subdomain csc                    # then this, any number of times
 *   node scripts/seed-demo-bookings.mjs --subdomain csc --dry-run          # print the plan only
 *
 * WHAT IT WRITES
 *   - 8 clearly fictional guests (phones +91 90000 000NN) through POST /users/walk-in.
 *   - NEXT 7 DAYS, through the real services with the internal key: a hold via POST
 *     /bookings/negotiated (the tenant's own hold policy applies), then POST /bookings/:id/record-payment
 *     for cash / UPI so the recorder fields and the capture are real. A mix of CONFIRMED (cash and UPI),
 *     HELD ("Awaiting payment") and CANCELLED (POST /bookings/:id/cancel).
 *   - LAST 4 DAYS and one EXPIRED HOLD, written straight through Prisma: the API refuses a slot that has
 *     already started, so past history cannot be made any other way. CONFIRMED / CHECKED_IN rows with
 *     captured payment intents, and one RELEASED_NO_SHOW with releaseReason HOLD_EXPIRED.
 *
 * IDEMPOTENT AND RE-RUNNABLE. Every booking it creates carries the idempotency key prefix `csc-demo-`
 * (the prefix is fixed, whatever the tenant). A re-run deletes ONLY this tenant's bookings with that
 * prefix (and the payment intents pointing at them), then recreates everything relative to today, so
 * the dates roll forward and the counts are identical run after run. It never touches another tenant
 * and never touches a booking without the prefix.
 *
 * SAFETY. It writes through Prisma, so it refuses to run unless DATABASE_URL names a disposable or demo
 * database (name ends in _test, _e2e or _demo) or --i-know is passed. Never point it at a real
 * customer's database: the past-row writer fabricates payment history.
 *
 * Env: DATABASE_URL, INTERNAL_SERVICE_KEY, and optionally TENANT_SERVICE_URL / SLOT_ENGINE_URL /
 * PAYMENT_SERVICE_URL / IDENTITY_AUTH_URL (defaults: localhost 3003 / 3001 / 3004 / 3002).
 */
import { argv, env } from 'node:process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (n, d) => { const i = argv.indexOf(n); return i > -1 && argv[i + 1] ? argv[i + 1] : d; };
const DRY = argv.includes('--dry-run');
const SUBDOMAIN = arg('--subdomain', 'csc');
const PREFIX = 'csc-demo-';

const SLOT = env.SLOT_ENGINE_URL || 'http://localhost:3001';
const PAY = env.PAYMENT_SERVICE_URL || 'http://localhost:3004';
const IDENT = env.IDENTITY_AUTH_URL || 'http://localhost:3002';
const KEY = env.INTERNAL_SERVICE_KEY || 'test-service-key';

// --- safety guard -----------------------------------------------------------------------------
export function databaseNameAllowed(url) {
  const m = /\/([^/?]+)(\?|$)/.exec(url ?? '');
  return !!m && /_(test|e2e|demo)$/.test(m[1]);
}
// --- fixed-zone helpers (no DST in the zones this demo uses; computed from Intl, not hard-coded) ---
function offsetMinutes(utcInstant, tz) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(utcInstant).map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(utcInstant.getTime() / 1000) * 1000) / 60000);
}
/** The UTC instant of `YYYY-MM-DD` at `hour`:00 on the zone's wall clock. */
export function zonedInstant(dateStr, hour, tz) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hour, 0, 0));
  return new Date(guess.getTime() - offsetMinutes(guess, tz) * 60000);
}
function zonedToday(tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** Mirrors slot-engine's resolveGuestBlanketRate: peak when start minute is in [start, end). */
export function rateForHour(hour, branch) {
  const minute = hour * 60;
  const peak = (branch.guestPeakWindows ?? []).some((w) => {
    const [sh, sm] = w.start.split(':').map(Number);
    const [eh, em] = w.end.split(':').map(Number);
    return minute >= sh * 60 + sm && minute < eh * 60 + em;
  });
  return Number(peak && branch.guestPeakRate != null ? branch.guestPeakRate : branch.guestStandardRate);
}

// --- the plan ---------------------------------------------------------------------------------
const GUESTS = [
  ['Arjun Demo', '9000000001'], ['Meera Demo', '9000000002'], ['Karthik Demo', '9000000003'], ['Divya Demo', '9000000004'],
  ['Rahul Demo', '9000000005'], ['Anitha Demo', '9000000006'], ['Vignesh Demo', '9000000007'], ['Priya Demo', '9000000008'],
];
// branch index (config order: RS Puram, Saravanampatti), days ahead (0 = today, skipped when it
// starts within the hour), local hour, guest, outcome
const FUTURE = [
  [0, 0, 19, 2, 'cash'], [0, 0, 21, 3, 'upi'], [1, 0, 20, 4, 'held'],
  [0, 1, 7, 0, 'cash'], [0, 1, 18, 1, 'upi'], [0, 2, 6, 2, 'held'], [0, 2, 19, 3, 'held'], [0, 3, 8, 4, 'cash'],
  [0, 3, 20, 5, 'held'], [0, 4, 18, 6, 'cancelled'], [0, 5, 17, 7, 'upi'], [0, 6, 7, 0, 'held'],
  [1, 1, 6, 1, 'cash'], [1, 2, 18, 2, 'held'], [1, 3, 7, 3, 'upi'], [1, 4, 19, 4, 'held'], [1, 5, 10, 5, 'cash'], [1, 6, 18, 6, 'held'],
];
// branch index, days ago, local hour, guest, outcome
const PAST = [
  [0, 1, 7, 0, 'cash'], [0, 1, 18, 2, 'upi'], [0, 2, 6, 4, 'checkedin-cash'], [0, 2, 19, 6, 'upi'], [0, 3, 8, 1, 'cash'],
  [0, 3, 18, 3, 'checkedin-upi'], [0, 4, 17, 5, 'cash'],
  [1, 1, 19, 7, 'upi'], [1, 2, 7, 0, 'checkedin-cash'], [1, 3, 18, 2, 'cash'], [1, 4, 6, 4, 'upi'],
  [0, 1, 20, 7, 'expired-hold'],
];

async function api(base, method, path, body, extraHeaders = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}`, ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${base}${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json?.data ?? json;
}

async function main() {
  if (!databaseNameAllowed(env.DATABASE_URL) && !argv.includes('--i-know')) {
    console.error('Refusing to run: DATABASE_URL must name a database ending in _test, _e2e or _demo (or pass --i-know).');
    process.exit(2);
  }
  const { PrismaClient } = await import(pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../packages/database/dist/index.js')).href);
  const db = new PrismaClient();
  try {
    const tenant = await db.tenant.findUnique({ where: { subdomain: SUBDOMAIN } });
    if (!tenant) throw new Error(`Tenant "${SUBDOMAIN}" not found. Run scripts/provision-tenant.mjs first.`);
    const branches = await db.branch.findMany({ where: { tenantId: tenant.id }, orderBy: { name: 'asc' } });
    const order = ['RS Puram', 'Saravanampatti'];
    const ordered = order.map((n) => branches.find((b) => b.name === n)).filter(Boolean);
    if (ordered.length !== 2) throw new Error(`Expected branches ${order.join(' and ')} under "${SUBDOMAIN}", found ${branches.map((b) => b.name).join(', ')}`);
    const pools = [];
    for (const b of ordered) {
      const pool = await db.resourcePool.findFirst({ where: { branchId: b.id, name: 'Courts' }, include: { resources: true } });
      if (!pool) throw new Error(`Branch ${b.name} has no pool named "Courts"`);
      pools.push(pool);
    }
    console.log(`Seeding "${tenant.name}" (${SUBDOMAIN})${DRY ? " [DRY RUN]" : ""}: up to ${FUTURE.length} upcoming, ${PAST.length} past`);
    if (DRY) { console.log('Plan only; nothing written.'); return; }

    // 1. Remove only this tenant's earlier demo rows.
    const old = await db.booking.findMany({ where: { tenantId: tenant.id, idempotencyKey: { startsWith: PREFIX } }, select: { id: true } });
    const oldIds = old.map((b) => b.id);
    const intents = await db.paymentIntent.deleteMany({ where: { tenantId: tenant.id, referenceId: { in: oldIds } } });
    const gone = await db.booking.deleteMany({ where: { id: { in: oldIds } } });
    console.log(`cleanup      removed ${gone.count} bookings, ${intents.count} payment intents`);

    // 2. Fictional guests (find-or-create by phone).
    const guests = [];
    for (const [name, phone] of GUESTS) {
      const u = await api(IDENT, 'POST', '/users/walk-in', { tenantId: tenant.id, name, phone });
      guests.push(u.id);
    }
    console.log(`guests       ${guests.length}`);

    // 3. Upcoming: real services. Availability GET materialises the day's windows first.
    for (let bi = 0; bi < 2; bi++) {
      for (let d = 0; d <= 7; d++) await api(SLOT, 'GET', `/resource-pools/${pools[bi].id}/availability?date=${addDays(zonedToday(ordered[bi].timezone), d)}`).catch(() => null);
    }
    let n = 0;
    const tally = { CONFIRMED: 0, HELD: 0, CANCELLED: 0 };
    for (const [bi, ahead, hour, gi, outcome] of FUTURE) {
      n++;
      const branch = ordered[bi], pool = pools[bi];
      const start = zonedInstant(addDays(zonedToday(branch.timezone), ahead), hour, branch.timezone);
      if (start.getTime() <= Date.now() + 3600_000) { console.log(`skip         ${branch.name} ${start.toISOString()} starts within the hour`); continue; }
      const window = await db.availabilityWindow.findFirst({ where: { resourcePoolId: pool.id, startTime: start } });
      if (!window) throw new Error(`No window for ${branch.name} at ${start.toISOString()} (is the pattern in place?)`);
      const price = rateForHour(hour, branch);
      const held = await api(SLOT, 'POST', '/bookings/negotiated', {
        tenantId: tenant.id, branchId: branch.id, userId: guests[gi], resourcePoolId: pool.id, windowId: window.id, negotiatedPrice: price,
      }, { 'Idempotency-Key': `${PREFIX}f${n}` });
      if (outcome === 'cash' || outcome === 'upi') {
        await api(PAY, 'POST', `/bookings/${held.id}/record-payment`, outcome === 'cash'
          ? { paymentMethod: 'cash' }
          : { paymentMethod: 'upi_qr', upiTransactionId: `${PREFIX}upi-f${n}` }, { 'Idempotency-Key': `${PREFIX}pay-f${n}` });
        tally.CONFIRMED++;
      } else if (outcome === 'cancelled') {
        await api(SLOT, 'POST', `/bookings/${held.id}/cancel`, {});
        tally.CANCELLED++;
      } else tally.HELD++;
    }
    console.log(`upcoming     ${JSON.stringify(tally)}`);

    // 4. Past history: direct writes (the API refuses started slots). Windows are found or created.
    let p = 0;
    const past = { CONFIRMED: 0, CHECKED_IN: 0, RELEASED_NO_SHOW: 0 };
    for (const [bi, ago, hour, gi, outcome] of PAST) {
      p++;
      const branch = ordered[bi], pool = pools[bi];
      const start = zonedInstant(addDays(zonedToday(branch.timezone), -ago), hour, branch.timezone);
      const end = new Date(start.getTime() + 3600_000);
      let window = await db.availabilityWindow.findFirst({ where: { resourcePoolId: pool.id, startTime: start } });
      if (!window) window = await db.availabilityWindow.create({ data: { resourcePoolId: pool.id, startTime: start, endTime: end, capacity: pool.capacity } });
      const price = rateForHour(hour, branch);
      const expired = outcome === 'expired-hold';
      const checkedIn = outcome.startsWith('checkedin');
      const method = outcome.endsWith('upi') ? 'upi_qr' : 'cash';
      const heldAt = new Date(start.getTime() - 26 * 3600_000);
      const booking = await db.booking.create({
        data: {
          tenantId: tenant.id, branchId: branch.id, resourcePoolId: pool.id, windowId: window.id, userId: guests[gi],
          status: expired ? 'RELEASED_NO_SHOW' : checkedIn ? 'CHECKED_IN' : 'CONFIRMED',
          releaseReason: expired ? 'HOLD_EXPIRED' : null,
          heldAt, heldUntil: start, idempotencyKey: `${PREFIX}p${p}`, isMemberBooking: false,
          price, courtSlotIndex: ((p - 1) % pool.capacity) + 1,
          // A real court, so the ledger and grid show "Court N" for history instead of "General allocation".
          resourceId: [...pool.resources].sort((a, b) => a.name.localeCompare(b.name))[(p - 1) % pool.resources.length]?.id ?? null,
        },
      });
      past[booking.status]++;
      if (!expired) {
        await db.paymentIntent.create({
          data: {
            tenantId: tenant.id, userId: guests[gi], amount: Math.round(price * 100), purpose: 'guest_booking', referenceId: booking.id,
            status: 'captured', gatewayRef: method === 'cash' ? `cash_${PREFIX}p${p}` : `upi_${PREFIX}p${p}`,
            recordedAt: new Date(heldAt.getTime() + 600_000), method,
          },
        });
      }
    }
    console.log(`past         ${JSON.stringify(past)}`);

    const total = await db.booking.groupBy({ by: ['status'], where: { tenantId: tenant.id, idempotencyKey: { startsWith: PREFIX } }, _count: true });
    console.log(`totals       ${JSON.stringify(Object.fromEntries(total.map((t) => [t.status, t._count])))}`);
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`\nseed-demo-bookings failed: ${e.message}`); process.exitCode = 1; });
}
