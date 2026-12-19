// Live proof of F-353 (closed date blocks booking): admin Special Hours warning counts a HELD booking; after closing, guest availability hides the day and booking is refused 409 DATE_CLOSED. Local scratch DB (port 5433) + locally started services + Vite. No server touched.
import { writeFileSync } from 'fs';
import { OUT, chromium, PrismaClient, H, ih, res, log, wait, untilUp, startVite, startAllServices, adminSignIn } from '../proof-kit.mjs';

const db = new PrismaClient();
const services = await startAllServices();
const vite = startVite('apps/admin-v2', 5175);
let browser, page;
try {
  await untilUp('http://localhost:5175');
  const sub = `f353-${Date.now()}`;
  const tenant = await db.tenant.create({ data: { name: 'F353 Proof', subdomain: sub, appName: 'F353 Proof', themeColor: '#059669' } });
  const email = `f353-owner-${Date.now()}@f353.test`;
  const owner = await db.user.create({ data: { tenantId: tenant.id, email, userType: 'STAFF', isEmailVerified: true } });
  await db.roleAssignment.create({ data: { userId: owner.id, tenantId: tenant.id, branchId: null, role: 'OWNER' } });
  await db.moduleEntitlement.create({ data: { tenantId: tenant.id, module: 'GUEST_BOOKING', startDate: new Date('2020-01-01'), endDate: new Date('2099-01-01') } });
  const branch = await db.branch.create({ data: { tenantId: tenant.id, name: 'Proof Branch', status: 'ACTIVE', timezone: 'Asia/Kolkata' } });
  const call = async (m, p, b, h = ih) => { const r = await fetch(`http://localhost:3001${p}`, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const pool = (await call('POST', '/resource-pools', { tenantId: tenant.id, branchId: branch.id, name: 'Court A', allocationMode: 'POOLED', capacity: 3, basePrice: 300, defaultRate: 300 })).j.data;
  await call('POST', '/booking-rules', { resourcePoolId: pool.id, cancellationPolicyJson: { type: 'tiered', tiers: [{ min_hours_before_slot: 0, refund_percent: 100 }] } });
  const guest = await db.user.create({ data: { tenantId: tenant.id, phone: '+919000033344', name: 'Closed Day Guest', userType: 'GUEST', isPhoneVerified: true } });
  const gtoken = H.signJwt({ userId: guest.id, tenantId: tenant.id, phone: guest.phone, roles: [], userType: 'GUEST' });
  const gh = { 'Content-Type': 'application/json', Authorization: `Bearer ${gtoken}` };
  // 2 days ahead at 04:30Z = 10:00 IST (same IST date as the UTC date)
  const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const mkWin = async (iso) => { const r = await call('POST', `/resource-pools/${pool.id}/availability-windows`, { startTime: iso, endTime: new Date(new Date(iso).getTime() + 3600000).toISOString(), capacity: 3 }); if (!r.j.data) console.log('WINDOW_FAIL', r.s, JSON.stringify(r.j)); return r.j.data; };
  const w1 = await mkWin(`${day}T04:30:00.000Z`);
  const w2 = await mkWin(`${day}T05:30:00.000Z`);
  const held = await call('POST', '/bookings', { branchId: branch.id, resourcePoolId: pool.id, windowId: w1.id }, { ...gh, 'Idempotency-Key': `f353-${Date.now()}` });
  log('held_before_close', { status: held.j.data?.status });
  const avail = async () => { const r = await call('GET', `/resource-pools/${pool.id}/availability?date=${day}`, undefined, {}); const l = Array.isArray(r.j.data ?? r.j) ? (r.j.data ?? r.j) : []; return l.map((s) => s.window?.id ?? s.windowId ?? s.id); };
  log('availability_before_close', { windowsShown: (await avail()).length });

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  await adminSignIn(page, email);
  await page.goto('http://localhost:5175/branch-settings');
  await page.getByRole('button', { name: 'Add special hours' }).waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'Add special hours' }).click();
  await page.getByLabel('Date').fill(day);
  await page.getByRole('button', { name: 'Closed all day' }).click();
  const banner = page.getByText(/existing or held booking/);
  await banner.waitFor({ timeout: 15000 });
  log('admin_warning', { text: (await banner.innerText()).replace(/\s+/g, ' ') });
  await page.getByLabel('Reason').fill('Tournament day');
  await page.screenshot({ path: `${OUT}/1-admin-special-hours-warning.png` });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).waitFor({ state: 'detached', timeout: 15000 });
  for (let i = 0; i < 30; i++) { if (await db.availabilityOverride.count({ where: { resourcePoolId: pool.id, type: 'CLOSED' } })) break; await wait(300); }
  await page.screenshot({ path: `${OUT}/2-admin-closed-date-saved.png` });
  log('override_rows', { closed: await db.availabilityOverride.count({ where: { resourcePoolId: pool.id, type: 'CLOSED' } }) });

  const shown = await avail();
  log('availability_after_close', { windowsShown: shown.length, closedWindowHidden: !shown.includes(w2.id) });
  const b2 = await call('POST', '/bookings', { branchId: branch.id, resourcePoolId: pool.id, windowId: w2.id }, { ...gh, 'Idempotency-Key': `f353b-${Date.now()}` });
  log('guest_booking_closed_day', { status: b2.s, code: b2.j?.error?.code });
  log('window_rows_still_exist', { count: await db.availabilityWindow.count({ where: { resourcePoolId: pool.id } }), existingHeldStillHeld: (await db.booking.findUnique({ where: { id: held.j.data.id } })).status });
  writeFileSync(`${OUT}/f353-proof-results.json`, JSON.stringify(res, null, 2));
} catch (e) {
  console.log('PROOF_ERROR', e.stack || e);
  try { await page?.screenshot({ path: `${OUT}/error.png` }); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  await browser?.close();
  vite.kill();
  H.stopServices(services);
  await db.$disconnect();
  process.exit(process.exitCode || 0);
}
