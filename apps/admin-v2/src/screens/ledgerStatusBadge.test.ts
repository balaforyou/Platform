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

import { deadlineLabel } from './LedgerScreen';

describe('deadlineLabel (Step 2 pay-at-venue)', () => {
  const now = Date.parse('2026-12-20T10:00:00Z');
  it('shows minutes left, then hours, then Overdue', () => {
    expect(deadlineLabel('2026-12-20T10:12:00Z', now)).toEqual({ label: '12 min left', overdue: false });
    expect(deadlineLabel('2026-12-20T12:30:00Z', now)).toEqual({ label: '2 h 30 min left', overdue: false });
    expect(deadlineLabel('2026-12-20T09:59:00Z', now)).toEqual({ label: 'Overdue', overdue: true });
    expect(deadlineLabel(null, now)).toEqual({ label: '—', overdue: false });
  });
});
