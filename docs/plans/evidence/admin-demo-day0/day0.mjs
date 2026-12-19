// Day 0 evidence script (scratch DB + locally started services only). Not part of the repo.
import { createRequire } from 'module';
import { writeFileSync, readFileSync } from 'fs';
import { spawnSync } from 'child_process';
import path from 'path';

const REPO = '/home/user/platform';
const R = createRequire(`${REPO}/services/slot-engine/package.json`);
const { PrismaClient } = R('@badminton/database');
const H = R('@badminton/test-harness');
const KEY = process.env.INTERNAL_SERVICE_KEY;
const SVC = { slot: 'http://localhost:3001', pay: 'http://localhost:3004', tenant: 'http://localhost:3003' };
const db = new PrismaClient();
const out = {};
const ih = { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` };
let n = 0;
const idem = () => `day0-${Date.now()}-${++n}`;

async function call(method, url, body, headers = ih) {
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let d; try { d = JSON.parse(t); } catch { d = t; }
  return { status: r.status, body: d };
}
const un = (r) => r.body?.data ?? r.body;
const short = (r) => ({ status: r.status, code: r.body?.code ?? r.body?.error?.code, msg: (r.body?.message ?? r.body?.error?.message ?? '').toString().slice(0, 120) });
const day = (offset) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + offset); return d; };
const dstr = (d) => d.toISOString().slice(0, 10);
const at = (offset, hour) => { const d = day(offset); d.setUTCHours(hour, 0, 0, 0); return d; };

const services = await H.startServices([
  { name: 'slot-engine', entry: `${REPO}/services/slot-engine/dist/index.js`, port: 3001 },
  { name: 'payment', entry: `${REPO}/services/payment/dist/index.js`, port: 3004 },
  { name: 'tenant-management', entry: `${REPO}/services/tenant-management/dist/index.js`, port: 3003 },
]);

try {
  // ---- fixtures -----------------------------------------------------------------------------
  const tenant = await db.tenant.create({ data: { name: 'Day0 Tenant', subdomain: `day0-${Date.now()}` } });
  const branch = await db.branch.create({ data: { tenantId: tenant.id, name: 'Day0 Branch', status: 'ACTIVE', timezone: 'UTC' } });
  await db.moduleEntitlement.create({ data: { tenantId: tenant.id, module: 'GUEST_BOOKING', startDate: new Date('2020-01-01'), endDate: new Date('2100-01-01') } });
  const g1 = await db.user.create({ data: { tenantId: tenant.id, phone: '+919000000001', userType: 'GUEST', isPhoneVerified: true } });
  const g2 = await db.user.create({ data: { tenantId: tenant.id, phone: '+919000000002', userType: 'GUEST', isPhoneVerified: true } });
  const guest = (u) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${H.signJwt({ userId: u.id, tenantId: tenant.id, phone: u.phone, roles: [], userType: 'GUEST' })}` });
  const owner = { 'Content-Type': 'application/json', Authorization: `Bearer ${H.ownerToken('00000000-0000-4000-8000-0000000000aa', tenant.id)}` };

  const mkPool = async (name) => un(await call('POST', `${SVC.slot}/resource-pools`, { tenantId: tenant.id, branchId: branch.id, name, allocationMode: 'POOLED', capacity: 3 }));
  const mkRule = (poolId) => call('POST', `${SVC.slot}/booking-rules`, { resourcePoolId: poolId, gracePeriodMinutes: 30, cancellationPolicyJson: { type: 'tiered', tiers: [{ min_hours_before_slot: 0, refund_percent: 0 }] } });
  const mkWin = async (poolId, start, end) => un(await call('POST', `${SVC.slot}/resource-pools/${poolId}/availability-windows`, { startTime: start.toISOString(), endTime: end.toISOString(), capacity: 3 }));
  const hold = (u, poolId, windowId) => call('POST', `${SVC.slot}/bookings`, { branchId: branch.id, resourcePoolId: poolId, windowId }, { ...guest(u), 'Idempotency-Key': idem() });
  const manualCash = (poolId, windowId, u) => call('POST', `${SVC.pay}/bookings/manual`, { tenantId: tenant.id, branchId: branch.id, resourcePoolId: poolId, windowId, userId: u.id, negotiatedPrice: 100, paymentMethod: 'cash' }, { ...owner, 'Idempotency-Key': idem() });

  const pool1 = await mkPool('Day0 Pool 1'); await mkRule(pool1.id);
  const w = [];
  for (let h = 10; h <= 15; h++) w.push(await mkWin(pool1.id, at(1, h), at(1, h + 1)));
  out.fixtures = { tenant: tenant.id, pool1: pool1.id, windows: w.map((x) => x.id) };

  // ---- T1 (F-350): guest confirms through simulate-capture, NODE_ENV=development ------------------
  const t1 = {};
  const b1 = await hold(g1, pool1.id, w[0].id); t1.hold = short(b1); const b1id = un(b1).id;
  await db.booking.update({ where: { id: b1id }, data: { termsAcceptedAt: new Date() } }); t1.termsAcceptedSetDirectlyInDb = true;
  const intent = await call('POST', `${SVC.pay}/payments/intents`, { bookingId: b1id }, guest(g1)); t1.createIntent = short(intent);
  t1.intentRowsBefore = await db.paymentIntent.count({ where: { referenceId: b1id } });
  const sim = await call('POST', `${SVC.pay}/payments/test/simulate-capture`, { bookingId: b1id }, guest(g1)); t1.simulateCaptureAsGuest = short(sim);
  const b1after = await db.booking.findUnique({ where: { id: b1id } });
  const i1 = await db.paymentIntent.findFirst({ where: { referenceId: b1id } });
  t1.bookingStatusAfter = b1after.status; t1.intent = i1 && { status: i1.status, gatewayRef: i1.gatewayRef?.slice(0, 18) };
  out.T1_simulate_capture = t1;

  // ---- T2 (F-351): confirm route with no PaymentIntent at all --------------------------------------
  const t2 = {};
  const b2 = await hold(g1, pool1.id, w[1].id); const b2id = un(b2).id;
  t2.intentRows = await db.paymentIntent.count({ where: { referenceId: b2id } });
  const conf = await call('POST', `${SVC.slot}/bookings/${b2id}/confirm`, {}, ih); t2.confirmWithInternalKey = short(conf);
  t2.bookingStatusAfter = (await db.booking.findUnique({ where: { id: b2id } })).status;
  const conf2 = await call('POST', `${SVC.slot}/bookings/${(un(await hold(g2, pool1.id, w[1].id))).id}/confirm`, {}, guest(g1)); t2.confirmWithGuestJwt = short(conf2);
  out.T2_confirm_no_payment = t2;

  // ---- T3 (R7): CLOSED override before vs after windows are generated -----------------------------
  const t3 = {};
  const pool2 = await mkPool('Day0 Pool 2 (pattern)'); await mkRule(pool2.id);
  const pat = await call('POST', `${SVC.slot}/resource-pools/${pool2.id}/availability-patterns`, { daysOfWeek: '1,2,3,4,5,6,7', startTime: '10:00', endTime: '14:00', slotDurationMinutes: 60, capacity: 3 }); t3.pattern = short(pat);
  const D1 = dstr(day(2)), D2 = dstr(day(3));
  const avail = (d) => call('GET', `${SVC.slot}/resource-pools/${pool2.id}/availability?date=${d}`, undefined, guest(g1));
  const a1 = await avail(D1); const list1 = un(a1); t3.D1_windows_before_closing = Array.isArray(list1) ? list1.length : short(a1);
  const closeD1 = await call('POST', `${SVC.slot}/resource-pools/${pool2.id}/availability-overrides`, { date: D1, type: 'CLOSED', reason: 'Holiday' }); t3.closeD1_after_generation = short(closeD1);
  const a1b = await avail(D1); const list1b = un(a1b); t3.D1_windows_after_closing = Array.isArray(list1b) ? list1b.length : short(a1b);
  const winsD1 = await db.availabilityWindow.findMany({ where: { resourcePoolId: pool2.id, startTime: { gte: new Date(`${D1}T00:00:00Z`), lt: new Date(`${D2}T00:00:00Z`) } }, orderBy: { startTime: 'asc' } });
  if (winsD1.length >= 2) {
    t3.guestBookingOnClosedDay = short(await hold(g1, pool2.id, winsD1[0].id));
    t3.adminCashBookingOnClosedDay = short(await manualCash(pool2.id, winsD1[1].id, g2));
  }
  const closeD2 = await call('POST', `${SVC.slot}/resource-pools/${pool2.id}/availability-overrides`, { date: D2, type: 'CLOSED', reason: 'Holiday' }); t3.closeD2_before_generation = short(closeD2);
  const a2 = await avail(D2); const list2 = un(a2); t3.D2_windows_generated_after_closing = Array.isArray(list2) ? list2.length : short(a2);
  out.T3_closed_override = t3;

  // ---- T4 (R7): BlockedWindow vs guest and admin booking -------------------------------------------
  const t4 = {};
  const bw = await call('POST', `${SVC.slot}/blocked-windows`, { resourcePoolId: pool1.id, startTime: w[3].startTime, endTime: w[3].endTime, reason: 'Shutdown' }); t4.createBlockedWindow = short(bw);
  t4.guestBookingOnBlocked = short(await hold(g1, pool1.id, w[3].id));
  t4.adminCashBookingOnBlocked = short(await manualCash(pool1.id, w[3].id, g2));
  t4.adminCashBookingOnAdjacentSlot_14to15 = short(await manualCash(pool1.id, w[4].id, g2));
  t4.adminCashBookingOnNonAdjacentSlot_15to16_control = short(await manualCash(pool1.id, w[5].id, g2));
  out.T4_blocked_window = t4;

  // ---- T5 (member routes without the MEMBER_MANAGEMENT entitlement) --------------------------------
  const t5 = {};
  const probes = [
    ['POST', '/groups', { tenantId: tenant.id, branchId: branch.id, name: 'x' }],
    ['GET', `/groups?branchId=${branch.id}`],
    ['POST', '/member-group-assignments', { resourcePoolId: pool1.id, userId: g1.id, daysOfWeek: '1', startTime: '10:00' }],
    ['GET', `/member-group-assignments?branchId=${branch.id}`],
    ['POST', '/member/today-assignment/confirm', {}],
  ];
  for (const [m, p, b] of probes) t5[`${m} ${p.split('?')[0]} (owner jwt)`] = short(await call(m, `${SVC.slot}${p}`, b, owner));
  t5['POST /member/today-assignment/confirm (member jwt)'] = short(await call('POST', `${SVC.slot}/member/today-assignment/confirm`, {}, guest(g1)));
  // static route table: every slot-engine route that mentions member/group, and whether its handler names an entitlement
  const src = readFileSync(`${REPO}/services/slot-engine/src/index.ts`, 'utf8');
  const parts = src.split(/\n(?=server\.(?:get|post|put|patch|delete)\(')/);
  const table = [];
  for (const blk of parts) {
    const m = blk.match(/^server\.(get|post|put|patch|delete)\('([^']+)'/); if (!m) continue;
    const memberish = /member|group|assignment|attendance/i.test(m[2]) || /memberGroupAssignment|isMemberBooking|prisma\.group\b/.test(blk);
    const gates = [...blk.matchAll(/requireModuleEntitlement\([^)]*TenantModule\.(\w+)/g)].map((x) => x[1]);
    if (memberish) table.push({ route: `${m[1].toUpperCase()} ${m[2]}`, gates: [...new Set(gates)].join(',') || 'NONE' });
  }
  t5.staticMemberishRoutes = table;
  out.T5_member_gating = t5;

  // ---- T6 (provisioning leaves what out for a working owner login) ----------------------------------
  const cfg = JSON.parse(readFileSync(`${REPO}/scripts/tenants/jbc.json`, 'utf8'));
  cfg.tenant.name = 'Day0 Provisioned'; cfg.tenant.subdomain = `day0prov-${Date.now()}`;
  const cfgPath = path.join(path.dirname(new URL(import.meta.url).pathname), 'prov.json');
  writeFileSync(cfgPath, JSON.stringify(cfg));
  const prov = spawnSync(process.execPath, [`${REPO}/scripts/provision-tenant.mjs`, '--config', cfgPath], { env: { ...process.env, TENANT_SERVICE_URL: SVC.tenant, SLOT_ENGINE_URL: SVC.slot, INTERNAL_SERVICE_KEY: KEY }, encoding: 'utf8' });
  const pt = await db.tenant.findUnique({ where: { subdomain: cfg.tenant.subdomain } });
  out.T6_provisioning = {
    exitStatus: prov.status, tail: (prov.stdout + prov.stderr).trim().split('\n').slice(-4),
    tenantCreated: !!pt,
    entitlementRows: pt ? await db.moduleEntitlement.count({ where: { tenantId: pt.id } }) : null,
    userRows: pt ? await db.user.count({ where: { tenantId: pt.id } }) : null,
    roleAssignmentRows: pt ? await db.roleAssignment.count({ where: { tenantId: pt.id } }) : null,
    bookings: pt ? await db.booking.count({ where: { tenantId: pt.id } }) : null,
    logoSet: pt?.logo ?? null,
  };
} catch (e) {
  out.ERROR = String(e?.stack || e).slice(0, 1500);
} finally {
  await db.$disconnect();
  H.stopServices?.(services);
}
writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'day0-results.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(0);
