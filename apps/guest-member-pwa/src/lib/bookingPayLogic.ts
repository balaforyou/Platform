// Extracted from BookingPay.tsx (F-308/F-309 evidence pass) so this logic can be exercised by a
// real unit test -- no behavior change, same values the component previously inlined.

export function buildRazorpayPrefill(
  user: { phone?: string; displayName?: string; name?: string; email?: string } | null | undefined,
) {
  return {
    prefill: {
      contact: user?.phone || '',
      name: user?.displayName || user?.name || user?.email || undefined,
    },
    readonly: { contact: true as const },
  };
}

export function resolveConfirmedRedirect(bookingId: string, status: string) {
  if (status !== 'CONFIRMED') return null;
  return { to: `/bookings/${bookingId}/confirmation`, options: { replace: true as const } };
}

/**
 * Step 2 (pay-at-venue): how to describe the hold deadline. A hold that lasts until the slot
 * starts (UNTIL_SLOT_START, or any hold that reaches the slot start) reads differently from a
 * short countdown hold. Pure so it can be unit-tested.
 */
export function describeHold(
  heldUntil: string | null | undefined,
  slotStart: string | null | undefined,
  now: number = Date.now(),
): { kind: 'until_start' | 'minutes' | 'unknown'; minutes?: number } {
  const held = heldUntil ? new Date(heldUntil).getTime() : Number.NaN;
  if (Number.isNaN(held)) return { kind: 'unknown' };
  const start = slotStart ? new Date(slotStart).getTime() : Number.NaN;
  if (!Number.isNaN(start) && held >= start) return { kind: 'until_start' };
  return { kind: 'minutes', minutes: Math.max(0, Math.ceil((held - now) / 60000)) };
}
