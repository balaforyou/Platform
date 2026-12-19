import { Section, ownerToken } from '@badminton/test-harness';
import { db, tenantUrl, internalHeaders, TenantContext } from './_fixtures';

/**
 * Demo pivot Step 1 (R1/R2): PATCH /tenants/:id accepts Tenant.paymentMode (OFFLINE only: ONLINE is
 * shown as "coming soon" and refused) and Tenant.holdPolicy (MINUTES_30 | UNTIL_SLOT_START).
 * New tenants default to OFFLINE / MINUTES_30.
 */
export const paymentModeHoldPolicySections: Section<TenantContext>[] = [
  {
    name: 'Step 1: tenant defaults OFFLINE / MINUTES_30; owner can set holdPolicy; ONLINE and junk values are refused; other tenants cannot patch',
    async run() {
      const tRes = await fetch(`${tenantUrl}/tenants`, {
        method: 'POST',
        headers: internalHeaders,
        body: JSON.stringify({ name: 'Step1 Pay Tenant', subdomain: `step1pay${Date.now()}`, appName: 'Step1', themeColor: '#224466' }),
      });
      const tenant = ((await tRes.json()) as any).data;
      if (tenant.paymentMode !== 'OFFLINE' || tenant.holdPolicy !== 'MINUTES_30') {
        throw new Error(`Expected defaults OFFLINE / MINUTES_30, got ${tenant.paymentMode} / ${tenant.holdPolicy}`);
      }
      const owner = ownerToken('00000000-0000-4000-8000-0000000000bb', tenant.id);
      const patch = (body: unknown, token = owner) =>
        fetch(`${tenantUrl}/tenants/${tenant.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        });

      const ok = await patch({ holdPolicy: 'UNTIL_SLOT_START', paymentMode: 'OFFLINE' });
      if (ok.status !== 200) throw new Error(`Expected 200 setting holdPolicy, got ${ok.status}: ${await ok.text()}`);
      let row = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
      if (row.holdPolicy !== 'UNTIL_SLOT_START') throw new Error(`holdPolicy not persisted: ${row.holdPolicy}`);

      const online = await patch({ paymentMode: 'ONLINE' });
      const onlineBody: any = await online.json();
      console.log('STEP1_EVIDENCE paymentMode_online', JSON.stringify({ status: online.status, code: onlineBody?.error?.code }));
      if (online.status !== 400 || onlineBody?.error?.code !== 'PAYMENT_MODE_NOT_AVAILABLE') {
        throw new Error(`Expected 400 PAYMENT_MODE_NOT_AVAILABLE for ONLINE, got ${online.status}: ${JSON.stringify(onlineBody)}`);
      }
      for (const bad of [{ paymentMode: 'CASH' }, { holdPolicy: 'FOREVER' }, { holdPolicy: 5 }]) {
        const res = await patch(bad);
        if (res.status !== 400) throw new Error(`Expected 400 for ${JSON.stringify(bad)}, got ${res.status}`);
      }
      row = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
      if (row.paymentMode !== 'OFFLINE' || row.holdPolicy !== 'UNTIL_SLOT_START') {
        throw new Error(`Refused PATCHes must change nothing, got ${row.paymentMode} / ${row.holdPolicy}`);
      }

      const stranger = ownerToken('00000000-0000-4000-8000-0000000000cc', '99999999-9999-4999-8999-999999999999');
      const foreign = await patch({ holdPolicy: 'MINUTES_30' }, stranger);
      if (foreign.status !== 403) throw new Error(`Expected 403 for another tenant's owner, got ${foreign.status}`);
    },
  },
];
