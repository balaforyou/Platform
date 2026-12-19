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

/**
 * Step 3: PATCH /tenants/:id validates Tenant.logo (https URL or a site path), clears on null/''.
 */
export const tenantLogoSections: Section<TenantContext>[] = [
  {
    name: 'Step 3: PATCH /tenants/:id logo — https URL and site path accepted, javascript:/data:/http:/protocol-relative/oversized refused, null clears',
    async run() {
      const tRes = await fetch(`${tenantUrl}/tenants`, {
        method: 'POST',
        headers: internalHeaders,
        body: JSON.stringify({ name: 'Step3 Logo Tenant', subdomain: `step3logo${Date.now()}`, appName: 'Step3', themeColor: '#224466' }),
      });
      const tenant = ((await tRes.json()) as any).data;
      const owner = ownerToken('00000000-0000-4000-8000-0000000000dd', tenant.id);
      const patch = (body: unknown) =>
        fetch(`${tenantUrl}/tenants/${tenant.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner}` },
          body: JSON.stringify(body),
        });
      const logoNow = async () => (await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).logo;

      for (const good of ['/tenants/csc/logo-1.png', 'https://cdn.example.com/a/logo.png']) {
        const res = await patch({ logo: good });
        if (res.status !== 200 || (await logoNow()) !== good) throw new Error(`Expected ${good} accepted, got ${res.status}`);
      }
      const keep = await logoNow();
      const bad = [
        'javascript:alert(1)',
        'data:image/png;base64,AAAA',
        'http://example.com/logo.png',
        '//evil.example.com/logo.png',
        'logo.png',
        'https://',
        '/ok.png with space',
        `/${'a'.repeat(500)}`,
        42,
      ];
      for (const value of bad) {
        const res = await patch({ logo: value });
        const body: any = await res.json();
        console.log('STEP3_EVIDENCE logo_refused', JSON.stringify({ value: String(value).slice(0, 30), status: res.status, code: body?.error?.code }));
        if (res.status !== 400 || body?.error?.code !== 'INVALID_LOGO') {
          throw new Error(`Expected 400 INVALID_LOGO for ${String(value).slice(0, 40)}, got ${res.status}: ${JSON.stringify(body)}`);
        }
      }
      if ((await logoNow()) !== keep) throw new Error('A refused logo PATCH changed the stored logo');

      // A PATCH that does not mention logo leaves it alone; null and '' clear it.
      await patch({ appName: 'Step3 renamed' });
      if ((await logoNow()) !== keep) throw new Error('A PATCH without logo must not touch it');
      for (const clear of [null, '']) {
        await patch({ logo: keep });
        const res = await patch({ logo: clear });
        if (res.status !== 200 || (await logoNow()) !== null) throw new Error(`Expected logo cleared by ${JSON.stringify(clear)}`);
      }
    },
  },
];
