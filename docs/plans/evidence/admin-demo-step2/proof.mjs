// Live proof of Step 2 (pay-at-venue): guest PWA hold/cancel + admin Awaiting payment/Record payment. Local scratch DB (port 5433) + locally started services + Vite. No server touched.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import { writeFileSync, mkdirSync } from 'fs';
const REPO = process.env.REPO || '/home/user/platform';
const OUT = process.env.OUT_DIR || './out';
mkdirSync(OUT, { recursive: true });
const R = createRequire(`${REPO}/apps/admin-v2/package.json`);
const { chromium } = R('@playwright/test');
const D = createRequire(`${REPO}/services/slot-engine/package.json`);
const { PrismaClient } = D('@badminton/database');
const H = D('@badminton/test-harness');
const KEY = process.env.INTERNAL_SERVICE_KEY;
const db = new PrismaClient();
const res = { steps: [] };
const log = (k, v) => { res.steps.push({ k, v }); console.log('PROOF', k, JSON.stringify(v)); };
const ih = { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const services = await H.startServices([
  { name: 'tenant-management', entry: `${REPO}/services/tenant-management/dist/index.js`, port: 3003 },
  { name: 'payment', entry: `${REPO}/services/payment/dist/index.js`, port: 3004 },
  { name: 'slot-engine', entry: `${REPO}/services/slot-engine/dist/index.js`, port: 3001 },
  { name: 'identity-auth', entry: `${REPO}/services/identity-auth/dist/index.js`, port: 3002, env: { TENANT_SERVICE_URL: 'http://localhost:3003', ADMIN_DEV_LOGIN: 'true', WEBAUTHN_RP_ID: 'localhost', WEBAUTHN_RP_ORIGIN: 'http://localhost:5175' } },
]);
const vite = spawn(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['exec', 'vite', '--host', 'localhost', '--port', '5175', '--strictPort'], { cwd: `${REPO}/apps/admin-v2`, stdio: 'ignore' });
const pwa = spawn(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['exec', 'vite', '--host', 'localhost', '--port', '5173', '--strictPort'], { cwd: `${REPO}/apps/guest-member-pwa`, stdio: 'ignore' });
let browser, page, gp;
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch('http://localhost:5175')).ok) break; } catch {} await wait(500); }
  for (let i = 0; i < 60; i++) { try { if ((await fetch('http://localhost:5173')).ok) break; } catch {} await wait(500); }
  // ---- seed: new demo-style tenant, defaults (OFFLINE, MINUTES_30) ----
  const sub = `step2-${Date.now()}`;
  const tenant = await db.tenant.create({ data: { name: 'Step2 Proof', subdomain: sub, appName: 'Step2 Proof', themeColor: '#059669' } });
  log('tenant_defaults', { paymentMode: tenant.paymentMode, holdPolicy: tenant.holdPolicy });
  const email = `step2-owner-${Date.now()}@step2.test`;
  const owner = await db.user.create({ data: { tenantId: tenant.id, email, userType: 'STAFF', isEmailVerified: true } });
  await db.roleAssignment.create({ data: { userId: owner.id, tenantId: tenant.id, branchId: null, role: 'OWNER' } });
  await db.moduleEntitlement.create({ data: { tenantId: tenant.id, module: 'GUEST_BOOKING', startDate: new Date('2020-01-01'), endDate: new Date('2099-01-01') } }).catch(async () => db.moduleEntitlement.create({ data: { tenantId: tenant.id, module: 'GUEST_BOOKING', startDate: new Date('2020-01-01') } }));
  const branch = await db.branch.create({ data: { tenantId: tenant.id, name: 'Proof Branch', status: 'ACTIVE', timezone: 'UTC' } });
  const call = async (m, p, b, h = ih) => { const r = await fetch(`http://localhost:3001${p}`, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const pool = (await call('POST', '/resource-pools', { tenantId: tenant.id, branchId: branch.id, name: 'Court A', allocationMode: 'POOLED', capacity: 3, basePrice: 300, defaultRate: 300 })).j.data;
  await call('POST', '/booking-rules', { resourcePoolId: pool.id, cancellationPolicyJson: { type: 'tiered', tiers: [{ min_hours_before_slot: 0, refund_percent: 100 }] } });
  const guest = await db.user.create({ data: { tenantId: tenant.id, phone: '+919000022233', name: 'Venue Guest', userType: 'GUEST', isPhoneVerified: true } });
  const gtoken = H.signJwt({ userId: guest.id, tenantId: tenant.id, phone: guest.phone, roles: [], userType: 'GUEST' });
  const gh = { 'Content-Type': 'application/json', Authorization: `Bearer ${gtoken}` };
  const base = new Date(); base.setUTCDate(base.getUTCDate() + 2); base.setUTCHours(10, 0, 0, 0);
  const mkHeld = async (hourOffset) => {
    const st = new Date(base.getTime() + hourOffset * 3600000);
    const wr = await call('POST', `/resource-pools/${pool.id}/availability-windows`, { startTime: st.toISOString(), endTime: new Date(st.getTime() + 3600000).toISOString(), capacity: 3 });
    if (!wr.j.data) log('window_failed', { s: wr.s, j: wr.j, pool });
    const w = wr.j.data;
    const b = await call('POST', '/bookings', { branchId: branch.id, resourcePoolId: pool.id, windowId: w.id }, { ...gh, 'Idempotency-Key': `s2-${hourOffset}-${Date.now()}` });
    if (!b.j.data) log('hold_failed', { s: b.s, j: b.j, w });
    return b.j.data;
  };
  const b1 = await mkHeld(0), b2 = await mkHeld(2), b3 = await mkHeld(4), b4 = await mkHeld(30);
  log('held_bookings', [b1, b2, b3, b4].map((b) => ({ status: b.status, minutes: Math.round((new Date(b.heldUntil) - Date.now()) / 60000) })));

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  // ================= GUEST PWA =================
  const gctx = await browser.newContext({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  gp = await gctx.newPage(); gp.on("console", (m) => { if (m.type() === "error") console.log("PWA_CONSOLE", m.text().slice(0, 200)); });
  const ports = { 'slot-engine': 3001, identity: 3002, tenant: 3003, payment: 3004 };
  await gp.route(/\/api\/(slot-engine|identity|tenant|payment)\//, async (route) => {
    const u = new URL(route.request().url());
    const m = u.pathname.match(/^\/api\/(slot-engine|identity|tenant|payment)(\/.*)$/);
    if (!m) return route.continue();
    if (u.pathname === '/api/identity/auth/refresh') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: gtoken }) });
    const target = `http://localhost:${ports[m[1]]}${m[2]}${u.search}`;
    const r = await fetch(target, { method: route.request().method(), headers: route.request().headers(), body: route.request().postData() ?? undefined });
    if (r.status >= 400 || m[1] === 'tenant') console.log('ROUTE', m[1], m[2], r.status);
    return route.fulfill({ status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json' }, body: await r.text() });
  });
  await gp.goto(`http://localhost:5173/bookings/${b1.id}/pay?tenant=${sub}`);
  await gp.locator('#pay-at-venue-panel').waitFor({ timeout: 20000 });
  log('guest_panel', { text: (await gp.locator('#pay-at-venue-panel').innerText()).replace(/\s+/g, ' '), onlinePayButtonPresent: await gp.locator('#real-razorpay-btn').count(), simulateButtonPresent: await gp.locator('#simulate-success-pay-btn').count() });
  await gp.screenshot({ path: `${OUT}/1-guest-pay-at-venue.png` });
  await gp.locator('#venue-hold-btn').click();
  await gp.getByText('Your slot is held').waitFor({ timeout: 15000 });
  const after = await db.booking.findUnique({ where: { id: b1.id } });
  log('guest_hold_pressed', { status: after.status, termsAcceptedAt: !!after.termsAcceptedAt, paymentIntents: await db.paymentIntent.count({ where: { referenceId: b1.id } }) });
  await gp.screenshot({ path: `${OUT}/2-guest-slot-held.png` });
  // guest cancels b4 from the same screen
  await gp.goto(`http://localhost:5173/bookings/${b4.id}/pay?tenant=${sub}`);
  await gp.locator('#venue-cancel-btn').click();
  await gp.getByText('Confirm Cancel').click();
  for (let i = 0; i < 30; i++) { if ((await db.booking.findUnique({ where: { id: b4.id } })).status === 'CANCELLED') break; await wait(300); }
  log('guest_cancel', { status: (await db.booking.findUnique({ where: { id: b4.id } })).status });
  await gp.screenshot({ path: `${OUT}/3-guest-cancelled.png` });

  // ================= ADMIN =================
  page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto('http://localhost:5175/');
  await page.getByLabel('Seeded admin email').fill(email);
  await page.getByRole('button', { name: 'Dev sign-in' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ state: 'visible', timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await page.getByRole('navigation', { name: 'Primary' }).first().waitFor({ state: 'attached', timeout: 20000 });
  await page.goto('http://localhost:5175/ledger');
  await page.getByRole('button', { name: /Awaiting payment/ }).waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: /Awaiting payment/ }).click();
  await page.getByText('Pay by').waitFor({ timeout: 10000 });
  log('awaiting_rows', { buttons: await page.getByRole('button', { name: 'Record payment' }).count(), hasDeadline: await page.getByText(/min left|h \d+ min left/).count() });
  await page.screenshot({ path: `${OUT}/4-admin-awaiting-payment.png`, fullPage: true });
  // cash
  await page.getByRole('button', { name: 'Record payment' }).first().click();
  await page.screenshot({ path: `${OUT}/5-admin-record-dialog.png` });
  await page.getByRole('button', { name: /Record ₹300 and confirm/ }).click();
  for (let i = 0; i < 30; i++) { if ((await db.booking.findUnique({ where: { id: b1.id } })).status === 'CONFIRMED') break; await wait(300); }
  const pi1 = await db.paymentIntent.findFirst({ where: { referenceId: b1.id } });
  log('cash_recorded', { booking: (await db.booking.findUnique({ where: { id: b1.id } })).status, intent: { status: pi1.status, amount: pi1.amount, method: pi1.method, recordedByIsOwner: pi1.recordedByUserId === owner.id, recordedAtSet: !!pi1.recordedAt, gatewayRefPrefix: pi1.gatewayRef.slice(0, 5) } });
  // UPI on b2, then the same txn id on b3 -> refused
  const upi = async (txn) => {
    await page.getByRole('button', { name: 'Record payment' }).first().click();
    await page.getByLabel('Method').selectOption('upi_qr');
    await page.getByLabel('UPI transaction ID').fill(txn);
  };
  await upi('PROOF-TXN-1');
  await page.getByRole('button', { name: /Record ₹300 and confirm/ }).click();
  for (let i = 0; i < 30; i++) { if ((await db.booking.findUnique({ where: { id: b2.id } })).status === 'CONFIRMED') break; await wait(300); }
  const pi2 = await db.paymentIntent.findFirst({ where: { referenceId: b2.id } });
  log('upi_recorded', { booking: (await db.booking.findUnique({ where: { id: b2.id } })).status, method: pi2.method, gatewayRef: pi2.gatewayRef });
  await upi('PROOF-TXN-1');
  await page.getByRole('button', { name: /Record ₹300 and confirm/ }).click();
  await wait(1500);
  await page.screenshot({ path: `${OUT}/6-admin-duplicate-upi-refused.png` });
  log('duplicate_upi', { booking: (await db.booking.findUnique({ where: { id: b3.id } })).status, intents: await db.paymentIntent.count({ where: { referenceId: b3.id } }), dialogStillOpen: await page.getByText('Record payment').first().isVisible() });
} catch (e) {
  await (page ?? gp)?.screenshot({ path: `${OUT}/error.png`, fullPage: true }).catch(() => {}); res.url = (page ?? gp)?.url(); res.bodyText = (await (page ?? gp)?.locator('body').innerText().catch(() => '') || '').slice(0, 600); res.error = String(e?.stack || e).slice(0, 1500); console.log('PROOF ERROR', res.error);
} finally {
  await browser?.close(); vite.kill(); pwa.kill(); H.stopServices(services); await db.$disconnect();
  writeFileSync(`${OUT}/step2-proof-results.json`, JSON.stringify(res, null, 2));
  process.exit(0);
}
