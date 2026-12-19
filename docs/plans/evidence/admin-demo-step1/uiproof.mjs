// Live proof of the Step 1 admin screens. Local scratch DB (port 5433) + locally started services + Vite. No server touched.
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
  { name: 'slot-engine', entry: `${REPO}/services/slot-engine/dist/index.js`, port: 3001 },
  { name: 'identity-auth', entry: `${REPO}/services/identity-auth/dist/index.js`, port: 3002, env: { TENANT_SERVICE_URL: 'http://localhost:3003', ADMIN_DEV_LOGIN: 'true', WEBAUTHN_RP_ID: 'localhost', WEBAUTHN_RP_ORIGIN: 'http://localhost:5175' } },
]);
const vite = spawn(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['exec', 'vite', '--host', 'localhost', '--port', '5175', '--strictPort'], { cwd: `${REPO}/apps/admin-v2`, stdio: 'ignore' });
let browser, page;
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch('http://localhost:5175')).ok) break; } catch {} await wait(500); }
  // ---- seed ----
  const tenant = await db.tenant.create({ data: { name: 'Step1 UI Proof', subdomain: `uiproof-${Date.now()}`, appName: 'UI Proof', themeColor: '#059669' } });
  const email = `uiproof-owner-${Date.now()}@step1.test`;
  const owner = await db.user.create({ data: { tenantId: tenant.id, email, userType: 'STAFF', isEmailVerified: true } });
  await db.roleAssignment.create({ data: { userId: owner.id, tenantId: tenant.id, branchId: null, role: 'OWNER' } });
  for (const module of ['GUEST_BOOKING', 'MEMBER_MANAGEMENT']) await db.moduleEntitlement.create({ data: { tenantId: tenant.id, module, startDate: new Date('2020-01-01'), endDate: new Date('2100-01-01') } });
  const branch = await db.branch.create({ data: { tenantId: tenant.id, name: 'Proof Branch', status: 'ACTIVE', timezone: 'UTC' } });
  const call = async (m, p, b, h = ih) => { const r = await fetch(`http://localhost:3001${p}`, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const pool = (await call('POST', '/resource-pools', { tenantId: tenant.id, branchId: branch.id, name: 'Court A', allocationMode: 'POOLED', capacity: 2 })).j.data;
  await call('POST', '/booking-rules', { resourcePoolId: pool.id, cancellationPolicyJson: { type: 'tiered', tiers: [{ min_hours_before_slot: 0, refund_percent: 0 }] } });
  const start = new Date(); start.setUTCDate(start.getUTCDate() + 2); start.setUTCHours(10, 0, 0, 0);
  const win = (await call('POST', `/resource-pools/${pool.id}/availability-windows`, { startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600000).toISOString() })).j.data;
  const guest = await db.user.create({ data: { tenantId: tenant.id, phone: '+919000011122', name: 'Proof Guest', userType: 'GUEST', isPhoneVerified: true } });
  const gh = { 'Content-Type': 'application/json', Authorization: `Bearer ${H.signJwt({ userId: guest.id, tenantId: tenant.id, phone: guest.phone, roles: [], userType: 'GUEST' })}`, 'Idempotency-Key': `uiproof-${Date.now()}` };
  const held = await call('POST', '/bookings', { branchId: branch.id, resourcePoolId: pool.id, windowId: win.id }, gh);
  const bid = held.j.data.id;
  log('hold_created', { status: held.s, ttlMinutes: (new Date(held.j.data.heldUntil) - new Date(held.j.data.heldAt)) / 60000 });
  // release it with the REAL expiry job
  await db.booking.update({ where: { id: bid }, data: { heldUntil: new Date(Date.now() - 1000) } });
  await db.scheduledJob.updateMany({ where: { name: 'held_booking_expiry' }, data: { nextRunAt: new Date(0) } });
  await call('POST', '/bookings/sweep/tick', undefined, { Authorization: `Bearer ${KEY}` });
  const rel = await db.booking.findUnique({ where: { id: bid } });
  log('released_by_expiry_job', { status: rel.status, releaseReason: rel.releaseReason });

  // ---- UI ----
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto('http://localhost:5175/');
  await page.getByLabel('Seeded admin email').fill(email);
  await page.getByRole('button', { name: 'Dev sign-in' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ state: 'visible', timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await page.getByRole('navigation', { name: 'Primary' }).first().waitFor({ state: 'attached', timeout: 20000 });

  await page.goto('http://localhost:5175/branch-settings');
  await page.getByText('Payments and holds').waitFor({ timeout: 15000 });
  const online = page.getByLabel('Online payments (coming soon)');
  log('online_radio_disabled', { disabled: await online.isDisabled(), checked: await online.isChecked() });
  log('coming_soon_badge_visible', { visible: await page.getByText('Coming soon').isVisible() });
  const m30 = page.getByLabel('30 minutes'); const until = page.getByLabel('Until the slot starts');
  log('hold_policy_before', { m30: await m30.isChecked(), until: await until.isChecked() });
  await page.screenshot({ path: `${OUT}/1-branch-settings-before.png`, fullPage: true });
  await until.click(); await wait(1500);
  for (let i = 0; i < 20; i++) { if ((await db.tenant.findUnique({ where: { id: tenant.id } })).holdPolicy === 'UNTIL_SLOT_START') break; await wait(300); }
  log('db_after_save', await db.tenant.findUnique({ where: { id: tenant.id }, select: { holdPolicy: true, paymentMode: true } }));
  await page.reload();
  await page.getByText('Payments and holds').waitFor({ timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('input[aria-label="Until the slot starts"]')?.checked === true, null, { timeout: 10000 }).catch(() => {});
  log('hold_policy_after_reload', { m30: await page.getByLabel('30 minutes').isChecked(), until: await page.getByLabel('Until the slot starts').isChecked() });
  await page.screenshot({ path: `${OUT}/2-branch-settings-after-save.png`, fullPage: true });

  await page.goto('http://localhost:5175/ledger');
  await page.getByText('Hold expired').first().waitFor({ timeout: 20000 }).catch(() => {});
  log('ledger_hold_expired_visible', { visible: await page.getByText('Hold expired').first().isVisible().catch(() => false) });
  await page.screenshot({ path: `${OUT}/3-ledger-hold-expired.png`, fullPage: true });
} catch (e) {
  await page?.screenshot({ path: `${OUT}/error.png`, fullPage: true }).catch(() => {}); res.url = page?.url(); res.bodyText = (await page?.locator('body').innerText().catch(() => '') || '').slice(0, 600); res.error = String(e?.stack || e).slice(0, 1500); console.log('PROOF ERROR', res.error);
} finally {
  await browser?.close(); vite.kill(); H.stopServices(services); await db.$disconnect();
  writeFileSync(`${OUT}/uiproof-results.json`, JSON.stringify(res, null, 2));
  process.exit(0);
}
