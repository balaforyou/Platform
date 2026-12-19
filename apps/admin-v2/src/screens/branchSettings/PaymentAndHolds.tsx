import { useState } from 'react';
import { Badge, Banner, Card } from '../../components';
import { errorMessage } from '../../lib/errorMessage';
import { useSaveHoldPolicy, useTenantPaymentSettings } from './queries';

type HoldPolicy = 'MINUTES_30' | 'UNTIL_SLOT_START';

const HOLD_OPTIONS: { value: HoldPolicy; label: string; hint: string }[] = [
  { value: 'MINUTES_30', label: '30 minutes', hint: 'An unpaid booking is released 30 minutes after it is made.' },
  { value: 'UNTIL_SLOT_START', label: 'Until the slot starts', hint: 'An unpaid booking is held until the slot begins.' },
];

/**
 * Demo pivot Step 1 (R1/R2) — tenant-wide payment mode and hold policy.
 * Payment mode: "Pay at venue" (offline) is the only selectable mode; "Online payments" is shown as
 * coming soon and cannot be chosen (the API also refuses ONLINE). Owner-only edit.
 */
export function PaymentAndHolds({ isOwner }: { isOwner: boolean }) {
  const settings = useTenantPaymentSettings();
  const save = useSaveHoldPolicy();
  const [error, setError] = useState<string | null>(null);
  const current: HoldPolicy = settings.data?.holdPolicy ?? 'MINUTES_30';
  // Show the choice immediately while the save is in flight; it reverts if the save fails.
  const shown: HoldPolicy = save.isPending && save.variables ? save.variables : current;

  const choose = (value: HoldPolicy) => {
    if (!isOwner || value === current) return;
    setError(null);
    save.mutate(value, { onError: (e) => setError(errorMessage(e)) });
  };

  return (
    <Card as="section" style={{ padding: 'var(--av2-space-4)', display: 'grid', gap: 'var(--av2-space-3)' }}>
      <div>
        <h3 style={{ margin: 0, fontSize: 'var(--av2-text-md, 16px)' }}>Payments and holds</h3>
        <p style={{ margin: '4px 0 0', fontSize: 'var(--av2-text-sm)', color: 'var(--av2-muted)' }}>
          Applies to every branch of this account.
        </p>
      </div>

      <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--av2-space-2)' }}>
        <legend style={{ fontSize: 'var(--av2-text-xs)', color: 'var(--av2-muted)', fontWeight: 600, marginBottom: 4 }}>Payment mode</legend>
        <label style={{ display: 'flex', gap: 'var(--av2-space-2)', alignItems: 'flex-start' }}>
          <input type="radio" name="paymentMode" checked readOnly aria-label="Pay at venue" />
          <span>
            <strong>Pay at venue</strong>
            <span style={{ display: 'block', fontSize: 'var(--av2-text-xs)', color: 'var(--av2-muted)' }}>
              Staff record cash, UPI or a payment link. A booking is confirmed once a payment is recorded.
            </span>
          </span>
        </label>
        <label style={{ display: 'flex', gap: 'var(--av2-space-2)', alignItems: 'flex-start', opacity: 0.6 }}>
          <input type="radio" name="paymentMode" disabled aria-label="Online payments (coming soon)" />
          <span>
            <strong>Online payments</strong> <Badge tone="neutral">Coming soon</Badge>
            <span style={{ display: 'block', fontSize: 'var(--av2-text-xs)', color: 'var(--av2-muted)' }}>Not available yet.</span>
          </span>
        </label>
      </fieldset>

      <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--av2-space-2)' }}>
        <legend style={{ fontSize: 'var(--av2-text-xs)', color: 'var(--av2-muted)', fontWeight: 600, marginBottom: 4 }}>How long an unpaid booking is held</legend>
        {HOLD_OPTIONS.map((o) => (
          <label key={o.value} style={{ display: 'flex', gap: 'var(--av2-space-2)', alignItems: 'flex-start' }}>
            <input
              type="radio"
              name="holdPolicy"
              checked={shown === o.value}
              disabled={!isOwner || settings.isLoading || save.isPending}
              onChange={() => choose(o.value)}
              aria-label={o.label}
            />
            <span>
              <strong>{o.label}</strong>
              <span style={{ display: 'block', fontSize: 'var(--av2-text-xs)', color: 'var(--av2-muted)' }}>{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {settings.isError ? <Banner tone="error">{errorMessage(settings.error)}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!isOwner ? <Banner tone="info">Only the account owner can change these settings.</Banner> : null}
    </Card>
  );
}
