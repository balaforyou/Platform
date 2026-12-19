import { describe, expect, it } from 'vitest';
import { buildRazorpayPrefill, resolveConfirmedRedirect } from './bookingPayLogic';

describe('buildRazorpayPrefill', () => {
  it('prefills the verified phone read-only, with no name when none is set', () => {
    const result = buildRazorpayPrefill({ phone: '+919812399099' });
    expect(result.prefill.contact).toBe('+919812399099');
    expect(result.readonly.contact).toBe(true);
    expect(result.prefill.name).toBeUndefined();
  });

  it('falls back through displayName || name || email for the prefill name', () => {
    const result = buildRazorpayPrefill({ phone: '+919812399099', displayName: 'Priya' });
    expect(result.prefill.name).toBe('Priya');
  });
});

describe('resolveConfirmedRedirect', () => {
  it('redirects to confirmation with a history-replace when the booking is CONFIRMED', () => {
    expect(resolveConfirmedRedirect('abc123', 'CONFIRMED')).toEqual({
      to: '/bookings/abc123/confirmation',
      options: { replace: true },
    });
  });

  it('does nothing for a non-CONFIRMED status', () => {
    expect(resolveConfirmedRedirect('abc123', 'PENDING')).toBeNull();
  });
});

import { describeHold } from './bookingPayLogic';
describe('describeHold (Step 2)', () => {
  const now = Date.parse('2026-12-20T10:00:00Z');
  it('reads "until start" when the hold reaches the slot start, else minutes left', () => {
    expect(describeHold('2026-12-20T18:00:00Z', '2026-12-20T18:00:00Z', now)).toEqual({ kind: 'until_start' });
    expect(describeHold('2026-12-20T10:30:00Z', '2026-12-20T18:00:00Z', now)).toEqual({ kind: 'minutes', minutes: 30 });
    expect(describeHold(null, null, now)).toEqual({ kind: 'unknown' });
  });
});
