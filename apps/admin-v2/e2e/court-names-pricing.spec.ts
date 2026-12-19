import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaClient } from '../../../packages/database/dist/index.js';
import { TEST_ADMIN_EMAIL, TEST_TENANT_SUBDOMAIN } from './global-setup';

// Step 3 PR A — real Chromium, real identity-auth + tenant-management + slot-engine against the
// disposable e2e DB: rename a court from Branch Settings, and "Apply to all branches" pricing.
// Slot-engine is not part of the shared global-setup, so this spec starts (and stops) its own.

const KEY = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
const internal = { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` };
let slot: ChildProcess | undefined;
let branchOne = '';
let branchTwo = '';
let poolId = '';

async function signIn(page: Page, email: string) {
  await page.goto('/');
  await page.getByLabel('Seeded admin email').fill(email);
  await page.getByRole('button', { name: 'Dev sign-in' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ state: 'visible', timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await expect(page.getByRole('navigation', { name: 'Primary' }).first()).toBeAttached({ timeout: 15000 });
}

test.beforeAll(async () => {
  const root = resolve(process.cwd(), '../..');
  slot = spawn(process.execPath, [resolve(root, 'services/slot-engine/dist/index.js')], {
    env: { ...process.env, PORT: '3001', NODE_ENV: 'development', INTERNAL_SERVICE_KEY: KEY },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch('http://localhost:3001/health')).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const prisma = new PrismaClient();
  const tenant = await prisma.tenant.findFirstOrThrow({ where: { subdomain: TEST_TENANT_SUBDOMAIN } });
  const branches = await prisma.branch.findMany({ where: { tenantId: tenant.id }, orderBy: { name: 'asc' } });
  branchOne = branches.find((b) => b.name === 'E2E Branch')!.id;
  branchTwo = branches.find((b) => b.name === 'E2E Branch Two')!.id;
  await prisma.$disconnect();
  const pool = await (await fetch('http://localhost:3001/resource-pools', {
    method: 'POST',
    headers: internal,
    body: JSON.stringify({ tenantId: tenant.id, branchId: branchOne, name: 'Courts', allocationMode: 'POOLED', capacity: 2 }),
  })).json() as any;
  poolId = pool.data.id;
  for (const name of ['Court 1', 'Court 2']) {
    await fetch(`http://localhost:3001/resource-pools/${poolId}/resources`, { method: 'POST', headers: internal, body: JSON.stringify({ name }) });
  }
  await fetch(`http://localhost:3003/branches/${branchOne}/guest-pricing`, {
    method: 'PATCH',
    headers: internal,
    body: JSON.stringify({ guestStandardRate: 400, guestPeakRate: 600, guestPeakWindows: [{ start: '06:00', end: '10:00' }] }),
  });
});

test.afterAll(() => {
  slot?.kill();
});

test.use({ viewport: { width: 1280, height: 900 } });

test('owner renames a court; a duplicate name is refused inline; the new name persists', async ({ page }) => {
  await signIn(page, TEST_ADMIN_EMAIL);
  await page.goto('/branch-settings');
  await page.getByRole('button', { name: 'E2E Branch', exact: true }).first().click().catch(() => {});
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Court names' }) });
  await expect(card.getByLabel('Court 1')).toBeVisible({ timeout: 15000 });

  // Duplicate (case-insensitive) is caught inline and Save stays disabled.
  await card.getByLabel('Court 1').fill('court 2');
  await expect(card.getByText('already has that name')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Save' }).first()).toBeDisabled();

  await card.getByLabel('Court 1').fill('Center Court');
  await card.getByRole('button', { name: 'Save' }).first().click();
  await expect(card.getByLabel('Center Court')).toBeVisible();
  await page.screenshot({ path: 'test-results/court-rename.png' });

  const pools = (await (await fetch(`http://localhost:3001/branches/${branchOne}/resource-pools`, { headers: internal })).json()) as any;
  const names = (pools.data ?? pools)[0].resources.map((r: any) => r.name).sort();
  expect(names).toEqual(['Center Court', 'Court 2']);
});

test('owner applies one branch\'s saved pricing to all other branches, with the exact values shown first', async ({ page }) => {
  await signIn(page, TEST_ADMIN_EMAIL);
  await page.goto('/guests');
  await page.getByRole('tab', { name: 'Setup Rules' }).click().catch(async () => {
    await page.getByText('Setup Rules', { exact: true }).click();
  });
  await page.getByRole('button', { name: 'Apply to all branches' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('E2E Branch Two');
  await expect(dialog).toContainText('Standard rate: ₹400 per hour');
  await expect(dialog).toContainText('Peak rate: ₹600 per hour');
  await expect(dialog).toContainText('Peak hours: 06:00 to 10:00');
  await page.screenshot({ path: 'test-results/apply-to-all-dialog.png' });
  await dialog.getByRole('button', { name: /Apply to 1 branch/ }).click();
  await expect(dialog.getByText('E2E Branch Two: updated')).toBeVisible({ timeout: 15000 });

  const prisma = new PrismaClient();
  const data = await prisma.branch.findUniqueOrThrow({ where: { id: branchTwo } });
  await prisma.$disconnect();
  expect(Number(data.guestStandardRate)).toBe(400);
  expect(Number(data.guestPeakRate)).toBe(600);
  expect(data.guestPeakWindows).toEqual([{ start: '06:00', end: '10:00' }]);
});
