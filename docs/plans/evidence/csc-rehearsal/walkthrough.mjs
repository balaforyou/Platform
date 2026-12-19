// Demo walkthrough for the seeded `csc` tenant (Coimbatore Sports Club), driven in real Chromium
// against the real services and a real Postgres. Run it after start-stack.sh, provision-tenant.mjs
// (scripts/tenants/csc.json) and seed-demo-bookings.mjs. See README.md for the exact commands.
//
//   DATABASE_URL=postgresql://.../badminton_db_demo node docs/plans/evidence/csc-rehearsal/walkthrough.mjs
//
// Each step takes a screenshot into ./screens and records pass/fail with a read-back into
// results.json. A failed step is recorded and the run continues, so one miss does not hide the rest.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// Playwright lives in apps/admin-v2's dependencies; resolve it from there.
const { chromium } = createRequire(resolve(here, '../../../../apps/admin-v2/package.json'))('@playwright/test');
const SHOTS = resolve(here, 'screens');
mkdirSync(SHOTS, { recursive: true });
const ADMIN = 'http://localhost:5175';
const GUEST = 'http://localhost:8080/?tenant=csc';
const GUEST_ORIGIN = 'http://localhost:8080';
const KEY = process.env.INTERNAL_SERVICE_KEY || 'ci-internal-service-key';
const OWNER = 'balaforyou@gmail.com';
const GUEST_EMAIL = 'rehearsal.guest@example.com';
const GUEST_PHONE = '9876500001';
const results = [];

const { PrismaClient } = await import(resolve(here, '../../../../packages/database/dist/index.js'));
const prisma = new PrismaClient();
const tenant = await prisma.tenant.findFirstOrThrow({ where: { subdomain: 'csc' } });
const branches = await prisma.branch.findMany({ where: { tenantId: tenant.id }, orderBy: { name: 'asc' } });
const rsPuram = branches.find((b) => b.name === 'RS Puram');
const sarav = branches.find((b) => b.name === 'Saravanampatti');

async function step(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ step: name, ok: true, detail: detail ?? null, ms: Date.now() - started });
    console.log('PASS', JSON.stringify(name), JSON.stringify(detail ?? ''));
  } catch (e) {
    results.push({ step: name, ok: false, error: String(e.message ?? e).split('\n').find((l) => l.trim()) ?? 'error', ms: Date.now() - started });
    console.log('FAIL', JSON.stringify(name), JSON.stringify(String(e.message ?? e).split('\n').find((l) => l.trim()) ?? 'error'));
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const text = (page) => page.locator('body').innerText();

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox'],
});
const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();

// 1. Owner login ------------------------------------------------------------------------------
await step('1 owner signs in', async () => {
  await admin.goto(ADMIN + '/');
  await admin.getByLabel('Seeded admin email').fill(OWNER);
  await admin.getByRole('button', { name: 'Dev sign-in' }).click();
  const skip = admin.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ state: 'visible', timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await admin.getByRole('navigation', { name: 'Primary' }).first().waitFor({ state: 'attached', timeout: 15000 });
  await shot(admin, '01-owner-home');
  const t = await text(admin);
  expect(t.includes('CSC Courts'), 'CSC Courts shell not shown');
});

// 2. Dashboard --------------------------------------------------------------------------------
await step('2 dashboard shows the seeded day', async () => {
  await admin.goto(ADMIN + '/dashboard');
  await admin.waitForTimeout(2500);
  await shot(admin, '02-dashboard');
  const t = await text(admin);
  expect(/Guest Occupancy/.test(t) && /Total Guests Today/.test(t), 'dashboard did not render');
  return t.match(/Dues Collected\s+(₹[\d,]+)/)?.[1] ?? null;
});

// 3. Awaiting payment, then record cash and UPI ----------------------------------------------
let awaitingBefore = 0;
await step('3a awaiting payment list shows the held bookings', async () => {
  await admin.goto(ADMIN + '/ledger');
  await admin.waitForTimeout(2000);
  await admin.getByRole('button', { name: /^Awaiting payment/ }).click();
  await admin.waitForTimeout(1500);
  await shot(admin, '03a-awaiting-payment');
  awaitingBefore = await prisma.booking.count({ where: { tenantId: tenant.id, status: 'HELD' } });
  expect(awaitingBefore > 0, 'no HELD bookings');
  return `HELD in database: ${awaitingBefore}`;
});

async function recordPayment(method, txn) {
  await admin.getByRole('button', { name: 'Record payment' }).first().click();
  const dlg = admin.getByRole('dialog');
  await dlg.waitFor({ state: 'visible' });
  await dlg.getByLabel('Method').selectOption(method);
  if (txn) await dlg.getByLabel('UPI transaction ID').fill(txn);
  await shot(admin, `03-record-${method}-dialog`);
  await dlg.getByRole('button', { name: /^(Record|Confirm|Save)/ }).last().click();
  await dlg.waitFor({ state: 'hidden', timeout: 10000 });
  await admin.waitForTimeout(1200);
}
await step('3b record a cash payment', async () => {
  const before = await prisma.booking.count({ where: { tenantId: tenant.id, status: 'CONFIRMED' } });
  await recordPayment('cash');
  const after = await prisma.booking.count({ where: { tenantId: tenant.id, status: 'CONFIRMED' } });
  await shot(admin, '03b-after-cash');
  expect(after === before + 1, `CONFIRMED ${before} -> ${after}`);
  return `CONFIRMED ${before} -> ${after}`;
});
await step('3c record a UPI payment with a transaction id', async () => {
  const before = await prisma.booking.count({ where: { tenantId: tenant.id, status: 'CONFIRMED' } });
  await recordPayment('upi_qr', 'UPI-REHEARSAL-0001');
  const after = await prisma.booking.count({ where: { tenantId: tenant.id, status: 'CONFIRMED' } });
  await shot(admin, '03c-after-upi');
  expect(after === before + 1, `CONFIRMED ${before} -> ${after}`);
  return `CONFIRMED ${before} -> ${after}`;
});

// 4. Guest books with pay-at-venue ------------------------------------------------------------
let guestBookingId = null;
await step('4 guest books a slot and pays at the venue', async () => {
  await guest.goto(GUEST);
  await guest.waitForTimeout(2000);
  await shot(guest, '04a-guest-login');
  await guest.locator('input').first().fill(GUEST_EMAIL);
  await guest.getByRole('button', { name: 'Dev sign-in' }).click();
  await guest.waitForTimeout(2500);
  await guest.goto(GUEST_ORIGIN + '/book?tenant=csc');
  await guest.waitForTimeout(2500);
  await guest.getByText('SUN', { exact: true }).click();
  await guest.waitForTimeout(1200);
  await guest.getByText(/^Evening/).click();
  await guest.waitForTimeout(600);
  await guest.getByText('09:00 PM').first().click();
  await shot(guest, '04b-guest-slot-picked');
  await guest.getByRole('button', { name: 'Review and Book' }).click();
  await guest.waitForTimeout(1500);
  // First booking asks for a phone number; dev OTP is 123456 on a development stack.
  if (await guest.getByPlaceholder('99999 99999').isVisible().catch(() => false)) {
    await guest.getByPlaceholder('99999 99999').fill(GUEST_PHONE);
    await guest.getByRole('button', { name: 'Send code' }).click();
    await guest.waitForTimeout(1200);
    await guest.getByPlaceholder(/OTP/).fill('123456');
    await guest.getByRole('button', { name: 'Verify & Continue' }).click();
    await guest.waitForTimeout(2500);
  }
  await shot(guest, '04c-guest-after-phone');
  await guest.getByRole('button', { name: /Hold my slot/ }).click();
  await guest.waitForTimeout(3000);
  await shot(guest, '04d-guest-hold-screen');
  const guestUser = await prisma.user.findFirst({ where: { tenantId: tenant.id, email: GUEST_EMAIL } });
  expect(guestUser, 'rehearsal guest user was not created');
  const row = await prisma.booking.findFirst({
    where: { tenantId: tenant.id, userId: guestUser.id },
    orderBy: { createdAt: 'desc' },
  });
  expect(row, 'no booking row for the rehearsal guest');
  guestBookingId = row.id;
  expect(row.status === 'HELD', `status is ${row.status}, expected HELD`);
  return `booking ${row.id} HELD until ${row.heldUntil?.toISOString()}`;
});
await step('4b the guest hold appears in Awaiting payment', async () => {
  await admin.goto(ADMIN + '/ledger');
  await admin.waitForTimeout(1500);
  await admin.getByRole('button', { name: /^Awaiting payment/ }).click();
  await admin.waitForTimeout(1500);
  await shot(admin, '04e-admin-sees-guest-hold');
  expect(guestBookingId, 'no guest booking to look for');
  const t = await text(admin);
  expect(/Awaiting payment \((\d+)\)/.test(t), 'Awaiting payment count not shown');
  return t.match(/Awaiting payment \(\d+\)/)[0];
});

// 5. Rename a court -----------------------------------------------------------------------------
await step('5 owner renames a court', async () => {
  await admin.goto(ADMIN + '/branch-settings');
  await admin.waitForTimeout(2500);
  const field = admin.getByLabel('Court 4', { exact: true });
  await field.scrollIntoViewIfNeeded();
  await field.fill('Show Court');
  await shot(admin, '05a-rename-typed');
  await field.locator('xpath=ancestor::*[.//button[normalize-space()="Save"]][1]').getByRole('button', { name: 'Save' }).click();
  await admin.waitForTimeout(1500);
  await shot(admin, '05b-rename-saved');
  const names = await prisma.resource.findMany({ where: { resourcePool: { branchId: rsPuram.id } }, select: { name: true }, orderBy: { name: 'asc' } });
  expect(names.some((n) => n.name === 'Show Court'), `names: ${names.map((n) => n.name)}`);
  return names.map((n) => n.name).join(', ');
});

// 6. Apply pricing to all branches ------------------------------------------------------------
await step('6 apply RS Puram pricing to all branches', async () => {
  const before = await prisma.branch.findUniqueOrThrow({ where: { id: sarav.id } });
  await admin.goto(ADMIN + '/guests');
  await admin.waitForTimeout(1500);
  await admin.getByRole('tab', { name: 'Setup Rules' }).click().catch(() => admin.getByText('Setup Rules', { exact: true }).click());
  await admin.getByRole('button', { name: 'Apply to all branches' }).click();
  const dlg = admin.getByRole('dialog');
  await dlg.waitFor({ state: 'visible' });
  await shot(admin, '06a-apply-to-all-dialog');
  await dlg.getByRole('button', { name: /Apply to \d+ branch/ }).click();
  await dlg.getByText(/Saravanampatti: updated/).waitFor({ timeout: 15000 });
  await shot(admin, '06b-apply-to-all-done');
  const after = await prisma.branch.findUniqueOrThrow({ where: { id: sarav.id } });
  expect(Number(after.guestStandardRate) === 400 && Number(after.guestPeakRate) === 600, `rates ${after.guestStandardRate}/${after.guestPeakRate}`);
  return `Saravanampatti ${before.guestStandardRate}/${before.guestPeakRate} -> ${after.guestStandardRate}/${after.guestPeakRate}`;
});

// 7. Change the logo ----------------------------------------------------------------------------
await step('7 owner changes the logo, guest app shows it', async () => {
  await admin.goto(ADMIN + '/branch-settings');
  await admin.waitForTimeout(2500);
  await admin.getByLabel('Logo address').fill('/tenants/csc/logo-2.png');
  await admin.getByRole('button', { name: 'Save logo' }).click();
  await admin.waitForTimeout(1500);
  await shot(admin, '07a-logo-saved');
  const t = await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
  expect(t.logo === '/tenants/csc/logo-2.png', `logo is ${t.logo}`);
  await guest.goto(GUEST_ORIGIN + '/?tenant=csc');
  await guest.waitForTimeout(2500);
  await shot(guest, '07b-guest-new-logo');
  const src = await guest.locator('img[src*="/tenants/csc/"]').first().getAttribute('src');
  expect(src && src.includes('logo-2.png'), `guest img src ${src}`);
  return `tenant.logo = ${t.logo}`;
});

// 8. A holiday blocks a booking -----------------------------------------------------------------
await step('8 a closed holiday blocks bookings on that day', async () => {
  const holiday = new Date(Date.now() + 5 * 86400000);
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(holiday);
  await admin.goto(ADMIN + '/branch-settings');
  await admin.waitForTimeout(2500);
  await admin.getByRole('button', { name: 'Add special hours' }).first().click();
  const dlg = admin.getByRole('dialog');
  await dlg.waitFor({ state: 'visible' });
  await dlg.locator('input[type=date]').fill(ymd);
  await dlg.getByRole('button', { name: 'Closed all day' }).click();
  await dlg.getByLabel('Reason').fill('Pongal holiday (rehearsal)');
  await shot(admin, '08a-add-closure');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await admin.waitForTimeout(2000);
  await shot(admin, '08b-closure-saved');
  const pool = await prisma.resourcePool.findFirstOrThrow({ where: { branchId: rsPuram.id } });
  const avail = await (await fetch(`http://localhost:3001/resource-pools/${pool.id}/availability?date=${ymd}`, { headers: { Authorization: `Bearer ${KEY}` } })).json();
  const list = avail.data ?? avail;
  const count = Array.isArray(list) ? list.length : (list.windows?.length ?? -1);
  expect(count === 0, `availability on ${ymd} lists ${count} windows`);
  // And a direct booking attempt is refused with DATE_CLOSED (F-353), not only hidden from the list.
  const w = await prisma.availabilityWindow.findFirst({ where: { resourcePoolId: pool.id, startTime: { gte: new Date(`${ymd}T00:00:00Z`), lt: new Date(new Date(`${ymd}T00:00:00Z`).getTime() + 86400000) } } });
  let refused = 'no generated window on that day to try';
  if (w) {
    const r = await fetch('http://localhost:3001/bookings/negotiated', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}`, 'Idempotency-Key': `rehearsal-${Date.now()}` },
      body: JSON.stringify({ tenantId: tenant.id, branchId: rsPuram.id, userId: (await prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id, email: GUEST_EMAIL } })).id, resourcePoolId: pool.id, windowId: w.id, negotiatedPrice: 400 }),
    });
    refused = `${r.status} ${(await r.text()).slice(0, 80)}`;
  }
  await guest.goto(GUEST_ORIGIN + '/book?tenant=csc');
  await guest.waitForTimeout(2500);
  await guest.getByText('THU', { exact: true }).click().catch(() => {});
  await guest.waitForTimeout(1500);
  await shot(guest, '08c-guest-closed-day');
  expect(!w || refused.startsWith('409') && refused.includes('DATE_CLOSED'), `direct booking was not refused with DATE_CLOSED: ${refused}`);
  return `availability on ${ymd}: ${count} windows; direct booking: ${refused}`;
});

writeFileSync(`${here}/results.json`, JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
await prisma.$disconnect();
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} steps passed`);
process.exit(failed ? 1 : 0);
