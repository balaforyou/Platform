import { describe, expect, it } from 'vitest';
import { applyPricingToBranches, describePricing, savedPricingBody } from './applyPricingToAll';
import type { Branch } from './types';

const branch = (over: Partial<Branch>): Branch => ({ id: 'b1', name: 'RS Puram', status: 'ACTIVE', ...over });

describe('savedPricingBody', () => {
  it('copies the saved standard, peak and windows as numbers', () => {
    const body = savedPricingBody(
      branch({ guestStandardRate: '400.00', guestPeakRate: '600.00', guestPeakWindows: [{ start: '06:00', end: '10:00' }] }),
    );
    expect(body).toEqual({ guestStandardRate: 400, guestPeakRate: 600, guestPeakWindows: [{ start: '06:00', end: '10:00' }] });
  });
  it('is null when no standard rate is saved, and peak is null when unset', () => {
    expect(savedPricingBody(branch({}))).toBeNull();
    expect(savedPricingBody(branch({ guestStandardRate: '350' }))?.guestPeakRate).toBeNull();
  });
});

describe('describePricing', () => {
  it('lists exactly what will be copied', () => {
    expect(describePricing({ guestStandardRate: 400, guestPeakRate: 600, guestPeakWindows: [{ start: '06:00', end: '10:00' }] })).toEqual([
      'Standard rate: ₹400 per hour',
      'Peak rate: ₹600 per hour',
      'Peak hours: 06:00 to 10:00',
    ]);
  });
});

describe('applyPricingToBranches', () => {
  const body = { guestStandardRate: 400, guestPeakRate: 600, guestPeakWindows: [] };
  it('sends one PATCH per branch in order, never in parallel', async () => {
    const log: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const patch = async (id: string) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      log.push(id);
      inFlight--;
    };
    const res = await applyPricingToBranches([{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], body, patch);
    expect(log).toEqual(['x', 'y']);
    expect(maxInFlight).toBe(1);
    expect(res.every((r) => r.ok)).toBe(true);
  });
  it('keeps going after a failure and reports it per branch', async () => {
    const patch = async (id: string) => {
      if (id === 'x') throw new Error('Forbidden');
    };
    const res = await applyPricingToBranches([{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], body, patch);
    expect(res).toEqual([
      { branchId: 'x', name: 'X', ok: false, error: 'Forbidden' },
      { branchId: 'y', name: 'Y', ok: true },
    ]);
  });
});
