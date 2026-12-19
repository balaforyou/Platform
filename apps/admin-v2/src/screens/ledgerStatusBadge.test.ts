import { describe, expect, it } from 'vitest';
import { statusBadge } from './LedgerScreen';

describe('statusBadge (demo pivot Step 1: expired holds)', () => {
  it('labels a hold released by the expiry job as "Hold expired"', () => {
    expect(statusBadge('RELEASED_NO_SHOW', 'HOLD_EXPIRED').label).toBe('Hold expired');
  });
  it('keeps "Released" for other released bookings and does not relabel other statuses', () => {
    expect(statusBadge('RELEASED_NO_SHOW', null).label).toBe('Released');
    expect(statusBadge('RELEASED_NO_SHOW').label).toBe('Released');
    expect(statusBadge('CONFIRMED', 'HOLD_EXPIRED').label).toBe('Confirmed');
  });
});
