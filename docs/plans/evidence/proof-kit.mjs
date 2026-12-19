// Shared scaffolding for the live Chromium proofs in this folder: module loading from the repo,
// result logging, local service start-up, Vite launch and the admin dev sign-in. Local only.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';

export const REPO = process.env.REPO || '/home/user/platform';
export const OUT = process.env.OUT_DIR || './out';
mkdirSync(OUT, { recursive: true });
export const need = (pkgDir, name) => createRequire(`${REPO}/${pkgDir}/package.json`)(name);
export const { chromium } = need('apps/admin-v2', '@playwright/test');
export const { PrismaClient } = need('services/slot-engine', '@badminton/database');
export const H = need('services/slot-engine', '@badminton/test-harness');
export const ih = { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.INTERNAL_SERVICE_KEY}` };
export const res = { steps: [] };
export const log = (k, v) => { res.steps.push({ k, v }); console.log('PROOF', k, JSON.stringify(v)); };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const untilUp = async (url) => { for (let i = 0; i < 60; i++) { try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ } await wait(500); } };
export const startVite = (dir, port) => spawn(process.execPath, [createRequire(`${REPO}/${dir}/package.json`).resolve('vite/package.json').replace('package.json', 'bin/vite.js'), '--host', 'localhost', '--port', String(port), '--strictPort'], { cwd: `${REPO}/${dir}`, stdio: 'ignore' });
const svc = (name, port, env) => ({ name, entry: `${REPO}/services/${name}/dist/index.js`, port, env });
export const startAllServices = () => H.startServices([
  svc('tenant-management', 3003),
  svc('payment', 3004),
  svc('slot-engine', 3001),
  svc('identity-auth', 3002, { TENANT_SERVICE_URL: 'http://localhost:3003', ADMIN_DEV_LOGIN: 'true', WEBAUTHN_RP_ID: 'localhost', WEBAUTHN_RP_ORIGIN: 'http://localhost:5175' }),
]);
export const adminSignIn = async (pg, adminEmail) => {
  await pg.goto('http://localhost:5175/');
  await pg.getByLabel('Seeded admin email').fill(adminEmail);
  await pg.getByRole('button', { name: 'Dev sign-in' }).click();
  await pg.getByRole('button', { name: 'Skip for now' }).click({ timeout: 8000 }).catch(() => {});
  await pg.getByRole('navigation', { name: 'Primary' }).first().waitFor({ state: 'attached', timeout: 20000 });
};
