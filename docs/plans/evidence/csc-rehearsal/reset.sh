#!/usr/bin/env bash
# Puts the csc demo tenant back to its seeded state so the walkthrough can be re-run: removes any
# holiday closures (which, correctly, make the seed refuse to book on that day), re-converges the
# tenant config (court names, pricing, logo) and re-seeds the sample bookings. Run from the repo root.
set -euo pipefail
node - <<'JS'
const { PrismaClient } = await import(process.cwd() + '/packages/database/dist/index.js');
const p = new PrismaClient();
const t = await p.tenant.findFirstOrThrow({ where: { subdomain: 'csc' } });
const pools = await p.resourcePool.findMany({ where: { tenantId: t.id }, select: { id: true } });
const r = await p.availabilityOverride.deleteMany({ where: { resourcePoolId: { in: pools.map((x) => x.id) } } });
// Court names: put back the seeded "Court N" names (provisioning only creates missing names).
await p.resource.updateMany({ where: { name: 'Show Court', resourcePool: { tenantId: t.id } }, data: { name: 'Court 4' } });
// provision-tenant.mjs sets the logo only when it creates the tenant, so put the seeded logo back here.
await p.tenant.update({ where: { id: t.id }, data: { logo: '/tenants/csc/logo-1.png' } });
// Bookings made by the walkthrough's own guest (the seed only cleans its csc-demo- rows).
const g = await p.user.findFirst({ where: { tenantId: t.id, email: 'rehearsal.guest@example.com' } });
if (g) {
  const ids = (await p.booking.findMany({ where: { userId: g.id }, select: { id: true } })).map((b) => b.id);
  await p.paymentIntent.deleteMany({ where: { bookingId: { in: ids } } }).catch(() => {});
  await p.booking.deleteMany({ where: { id: { in: ids } } });
}
const res = await p.resource.findMany({ where: { resourcePool: { tenantId: t.id } }, orderBy: { createdAt: 'asc' } });
console.log('removed closures:', r.count, '| courts:', res.map((c) => c.name).join(', '));
await p.$disconnect();
JS
node scripts/provision-tenant.mjs --config scripts/tenants/csc.json >/dev/null
node scripts/seed-demo-bookings.mjs | grep -E "totals|failed"
