import type { PrismaClient } from '@badminton/database';

/**
 * Demo pivot Step 1 (F-351): `POST /bookings/:id/confirm` refuses a booking that has no
 * captured PaymentIntent. Regression suites that need a CONFIRMED booking therefore record a
 * captured payment first, the same shape every real caller leaves behind (webhook, verify-payment
 * and POST /bookings/manual all write a `guest_booking` intent with status `captured` before they
 * call confirm). Test code uses this one helper so no bypass flag exists in product code.
 *
 * Idempotent: a second call for the same booking returns the existing captured intent.
 */
export async function captureTestPayment(
  db: Pick<PrismaClient, 'paymentIntent' | 'booking'>,
  input: { bookingId: string; amount?: number },
) {
  const existing = await db.paymentIntent.findFirst({
    where: { referenceId: input.bookingId, status: 'captured' },
  });
  if (existing) return existing;
  const booking = await db.booking.findUnique({ where: { id: input.bookingId } });
  if (!booking) throw new Error(`captureTestPayment: booking ${input.bookingId} not found`);
  return db.paymentIntent.create({
    data: {
      tenantId: booking.tenantId,
      userId: booking.userId,
      amount: input.amount ?? 10000,
      purpose: 'guest_booking',
      referenceId: input.bookingId,
      status: 'captured',
      gatewayRef: `test_capture_${input.bookingId}`,
    },
  });
}
