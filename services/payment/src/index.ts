import 'dotenv/config';
import fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import crypto from 'crypto';
import { Readable } from 'stream';
import { responseEnvelopePlugin, assertInternalServiceKeyConfigured, requireInternalKey } from '@badminton/shared-middleware';
import { PrismaClient, Prisma } from '@badminton/database';
import Razorpay from 'razorpay';

const razorpayClient = new Razorpay({
  key_id: (process.env.RAZORPAY_KEY_ID || 'rzp_test_TJllXnaezST7MV').trim(),
  key_secret: (process.env.RAZORPAY_KEY_SECRET || '2rZ1iVD0uYAJ7bw0CAFKsPC6').trim(),
});

const server = fastify({ logger: true });

// WHY: Register the response envelope plugin globally so all success and error responses
// are automatically wrapped to follow the API standards.
server.register(responseEnvelopePlugin);

// Register JWT support for verifying admin tokens on POST /refunds/override.
server.register(fastifyJwt, {
  secret: process.env.JWT_SECRET || 'test-jwt-secret-key-123-abcdefg',
});

const prisma = new PrismaClient();

// WHY: Fastify preParsing hook captures the raw body string and attaches it to the request object.
// This is required to compute valid Razorpay webhook signatures without consuming/disrupting
// the payload stream before the default JSON content parser processes it.
server.addHook('preParsing', async (request, reply, payload) => {
  const chunks: Buffer[] = [];
  for await (const chunk of payload) {
    chunks.push(chunk as Buffer);
  }
  const buffer = Buffer.concat(chunks);
  (request as any).rawBody = buffer.toString('utf8');
  
  // Re-create the stream so the downstream JSON parser can parse request.body
  return Readable.from(buffer);
});

// Signature validation helper
const verifyRazorpaySignature = (rawBody: string, signature: string, secret: string): boolean => {
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(rawBody);
  const generatedSignature = hmac.digest('hex');
  return generatedSignature === signature;
};

// Connectivity health check endpoint
server.get('/health', async () => {
  // F-077: BUILD_GIT_SHA is baked in at image build; the deploy verifier compares it
    // against the SHA it intended to ship. 'unknown' locally, where there is no build step.
    return { status: 'ok', service: 'payment', version: process.env.BUILD_GIT_SHA ?? 'unknown' };
});

/**
 * Verifies the caller's JWT and returns its identity claims.
 *
 * Mirrors slot-engine's requireUserJwt and the rule already stated on
 * POST /refunds/override: identity is ALWAYS derived from the verified token,
 * never accepted from the request body (F-045).
 */
async function requireUserJwt(request: any, reply: any) {
  try {
    const decoded: any = await request.jwtVerify();
    const userId = decoded.userId || decoded.sub || decoded.id;
    if (!userId) {
      reply.status(401);
      const err = new Error('Unauthorized: no user identity in token');
      (err as any).statusCode = 401;
      (err as any).code = 'UNAUTHORIZED';
      throw err;
    }
    return { userId, tenantId: decoded.tenantId, roles: (decoded.roles ?? []) as string[] };
  } catch (err: any) {
    if (err.statusCode || err.code) throw err;
    reply.status(401);
    const authErr = new Error('Unauthorized: Invalid or missing token');
    (authErr as any).statusCode = 401;
    (authErr as any).code = 'UNAUTHORIZED';
    throw authErr;
  }
}

/**
 * F-045: a booking's payment flow may only be driven by the booking's owner.
 * Fails closed — a missing/null owner id is a rejection, never a match.
 */
function requireBookingOwnership(ownerId: string | null | undefined, callerId: string, reply: any) {
  if (!ownerId || ownerId !== callerId) {
    reply.status(403);
    const err = new Error('Forbidden: booking belongs to another user');
    (err as any).statusCode = 403;
    (err as any).code = 'FORBIDDEN';
    throw err;
  }
}

/**
 * F-294: dual-path guard for POST /payments/test/simulate-capture. A real internal caller
 * using INTERNAL_SERVICE_KEY is trusted outright (returns null -- no ownership check needed,
 * same "internal bypasses ownership" convention used elsewhere). Anything else must be a
 * real, valid user JWT -- verified via the existing requireUserJwt, whose claims the caller
 * then checks against the booking's real owner via requireBookingOwnership, same as every
 * other booking-scoped payment route (F-045's pattern, reused not reinvented).
 */
async function requireInternalOrOwnerJwt(request: any, reply: any): Promise<{ userId: string } | null> {
  const authHeader = request.headers['authorization'];
  if (authHeader === `Bearer ${process.env.INTERNAL_SERVICE_KEY}`) {
    return null;
  }
  return requireUserJwt(request, reply);
}

// Create Payment Intent (with duplicate prevention checks)
// WHY: Ensures only one intent is created per booking, returning the pending one if retried.
const createIntentHandler = async (request: any, reply: any) => {
  // F-045: this endpoint previously had NO auth at all — anyone who knew a
  // bookingId could create or read back a payment intent for someone else's
  // booking. Identity now comes from the verified token only.
  const claims = await requireUserJwt(request, reply);

  const { bookingId } = request.body as any;
  if (!bookingId) {
    reply.status(400);
    const err = new Error('bookingId is required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // 1. Prevent duplicate intent creation per booking
  const existingIntent = await prisma.paymentIntent.findFirst({
    where: { referenceId: bookingId },
  });

  if (existingIntent) {
    // WHY the ownership check sits ABOVE the early return: otherwise this
    // branch hands an existing intent (amount, gatewayRef, userId) to any
    // caller who guesses a bookingId, which is the same leak in a new shape.
    requireBookingOwnership(existingIntent.userId, claims.userId, reply);

    if (existingIntent.status === 'captured') {
      reply.status(400);
      const err = new Error('Payment has already been captured for this booking');
      (err as any).statusCode = 400;
      (err as any).code = 'PAYMENT_ALREADY_CAPTURED';
      throw err;
    }
    // Return existing pending payment intent
    return existingIntent;
  }

  // 2. Fetch booking details from Slot Engine (Secure cross-service lookup)
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
  const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';

  let booking: any = null;
  try {
    const res = await fetch(`${slotEngineUrl}/bookings/${bookingId}`, {
      headers: {
        'Authorization': `Bearer ${internalKey}`,
      },
    });
    if (!res.ok) {
      reply.status(400);
      const err = new Error('Failed to find booking in Slot Engine');
      (err as any).statusCode = 400;
      (err as any).code = 'BOOKING_NOT_FOUND';
      throw err;
    }
    const body = await res.json() as any;
    booking = body.data || body;
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(500);
    throw new Error('Slot Engine communication failure: ' + e.message);
  }

  // F-045: the caller must own the booking they are paying for. Checked before
  // any status/pricing work so a foreign booking never reveals its state either.
  requireBookingOwnership(booking?.userId, claims.userId, reply);

  if (!booking || booking.status !== 'HELD') {
    reply.status(400);
    const err = new Error('Only held bookings can have payment intents created');
    (err as any).statusCode = 400;
    (err as any).code = 'INVALID_BOOKING_STATUS';
    throw err;
  }

  // F-235 Slice B: server-side enforcement of T&C acceptance -- a client-only checkbox with
  // no backend check is bypassable by calling this endpoint directly. booking already carries
  // termsAcceptedAt for free (the GET /bookings/:id call above has no select clause).
  if (!booking.termsAcceptedAt) {
    reply.status(400);
    const err = new Error('Court terms must be accepted before payment');
    (err as any).statusCode = 400;
    (err as any).code = 'TERMS_NOT_ACCEPTED';
    throw err;
  }

  const amountPaise = Math.round(Number(booking.price) * 100);
  const gatewayRef = 'pay_mock_' + crypto.randomBytes(8).toString('hex');

  const intent = await prisma.paymentIntent.create({
    data: {
      tenantId: booking.tenantId,
      userId: booking.userId,
      amount: amountPaise,
      purpose: 'guest_booking',
      referenceId: bookingId,
      status: 'pending',
      gatewayRef,
    },
  });

  return intent;
};

server.post('/payments/intents', createIntentHandler);
server.post('/intents', createIntentHandler);

const createOrderHandler = async (request: any, reply: any) => {
  // F-045: this endpoint already verified that SOME valid token was presented,
  // but never checked that the token's owner is the booking's owner.
  const claims = await requireUserJwt(request, reply);

  const { amount, currency, receipt, bookingId } = request.body as any;

  // F-045: bookingId is now REQUIRED. It was optional, which meant "omit it"
  // was a way to skip the ownership check entirely. It is a resource selector,
  // not a claimed identity — without it the check cannot run at all.
  if (!bookingId) {
    reply.status(400);
    const err = new Error('bookingId is required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // The intent's userId was itself copied server-side from booking.userId when
  // the intent was created, so it is an authoritative owner record — and a
  // local read, with no extra cross-service hop.
  const owningIntent = await prisma.paymentIntent.findFirst({
    where: { referenceId: bookingId },
  });
  if (!owningIntent) {
    reply.status(404);
    const err = new Error('No payment intent exists for this booking');
    (err as any).statusCode = 404;
    (err as any).code = 'NOT_FOUND';
    throw err;
  }
  requireBookingOwnership(owningIntent.userId, claims.userId, reply);

  // F-049: the charge is ALWAYS the amount stored on the PaymentIntent, never
  // the one in the request body. That stored value was determined at an earlier,
  // properly-authorized step — server-side resolvePrice for standard bookings
  // (which already honours a window-level pricing override), or an admin's
  // negotiatedPrice for negotiated ones. The body's `amount` is ignored, not
  // rejected, matching how identity and price are handled elsewhere.
  const authoritativeAmount = owningIntent.amount;

  if (typeof authoritativeAmount !== 'number' || !Number.isFinite(authoritativeAmount)) {
    reply.status(409);
    const err = new Error('Stored payment amount for this booking is unusable');
    (err as any).statusCode = 409;
    (err as any).code = 'INVALID_STORED_AMOUNT';
    throw err;
  }

  // Validation applies to the amount actually charged, not to the discarded one.
  if (authoritativeAmount < 100) {
    reply.status(400);
    const err = new Error('Amount must be at least 100 paise');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // Traceable to a specific booking if this is ever reviewed later.
  if (amount !== undefined && amount !== null && Number(amount) !== authoritativeAmount) {
    console.log(
      'PAYMENT_AMOUNT_EVIDENCE client_amount_overridden',
      JSON.stringify({
        bookingId,
        intentId: owningIntent.id,
        clientSuppliedAmount: amount,
        authoritativeAmount,
        callerUserId: claims.userId,
      }),
    );
  }

  try {
    const order = await razorpayClient.orders.create({
      amount: authoritativeAmount,
      currency: currency || 'INR',
      receipt: receipt ? receipt.slice(0, 40) : `receipt_${Date.now()}`,
    });

    // Point the (already resolved and ownership-checked) intent at this order.
    await prisma.paymentIntent.update({
      where: { id: owningIntent.id },
      data: { gatewayRef: order.id },
    });

    return {
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
    };
  } catch (err: any) {
    console.error('Razorpay Order Creation Error details:', err);
    server.log.error(err, 'Razorpay Order Creation Error');
    reply.status(500);
    throw new Error('Razorpay API error: ' + (err.message || err.description || 'Internal server error'));
  }
};

const verifyPaymentHandler = async (request: any, reply: any) => {
  // Authentication verification
  try {
    await request.jwtVerify();
  } catch (err: any) {
    reply.status(401);
    const authErr = new Error('Unauthorized: Invalid or missing token');
    (authErr as any).statusCode = 401;
    (authErr as any).code = 'UNAUTHORIZED';
    throw authErr;
  }

  const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = request.body as any;

  if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
    reply.status(400);
    const err = new Error('Missing required fields: razorpay_payment_id, razorpay_order_id, and razorpay_signature are required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // Algorithm: HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET)
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '2rZ1iVD0uYAJ7bw0CAFKsPC6').trim();
  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (expectedSignature !== razorpay_signature) {
    reply.status(400);
    const err = new Error('Signature verification failed: Mismatched signature');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // Update intent status to captured and confirm booking in slot-engine
  const intent = await prisma.paymentIntent.findFirst({
    where: { gatewayRef: razorpay_order_id },
  });

  if (intent && intent.status === 'pending') {
    await prisma.paymentIntent.update({
      where: { id: intent.id },
      data: { status: 'captured' },
    });

    const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
    const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';
    
    const confirmRes = await fetch(`${slotEngineUrl}/bookings/${intent.referenceId}/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${internalKey}`,
      },
      body: JSON.stringify({}),
    });

    if (!confirmRes.ok) {
      const errText = await confirmRes.text();
      server.log.error(`Confirm booking error response: ${errText}`);
      reply.status(500);
      throw new Error(`Failed to confirm booking on Slot Engine: Status ${confirmRes.status}`);
    }
  }

  return { success: true };
};

server.post('/payments/create-order', createOrderHandler);
server.post('/create-order', createOrderHandler);

server.post('/payments/verify-payment', verifyPaymentHandler);
server.post('/verify-payment', verifyPaymentHandler);

// Create/Register subscription mandate (Bookkeeping only)
// WHY: Pure bookkeeping. Mandate creation is initiated and authorized client-side using Razorpay's SDK.
// F-293: was zero-auth. Confirmed via repo-wide grep -- no frontend implementation of the
// client-side Razorpay mandate flow this comment describes exists yet anywhere in apps/, and
// no backend caller either; only this route's own regression test. Internal-key guard closes
// the gap now regardless of whether/how a future frontend caller is built.
server.post('/subscriptions', async (request, reply) => {
  requireInternalKey(request, reply);
  const { tenantId, userId, mandateId, amount, frequency } = request.body as any;

  if (!tenantId || !userId || !mandateId || !amount) {
    reply.status(400);
    const err = new Error('tenantId, userId, mandateId, and amount are required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  const sub = await prisma.subscription.upsert({
    where: { mandateId },
    update: {},
    create: {
      tenantId,
      userId,
      mandateId,
      amount: Number(amount),
      frequency: frequency || 'monthly',
      status: 'active',
    },
  });

  return sub;
});

// Razorpay One-time Guest Webhook Receiver
// WHY: Verifies signatures and enforces atomic idempotency before triggering Slot Engine confirmations.
server.post('/webhooks/razorpay', async (request, reply) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || 'test-webhook-secret';
  const signature = request.headers['x-razorpay-signature'] as string;
  const rawBody = (request as any).rawBody || '';

  if (!signature || !verifyRazorpaySignature(rawBody, signature, secret)) {
    reply.status(400);
    const err = new Error('Invalid signature');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_SIGNATURE';
    throw err;
  }

  const body = request.body as any;
  const eventId = body.id; // Razorpay event ID
  if (!eventId) {
    reply.status(400);
    throw new Error('Missing event id');
  }

  // 1. Atomic Idempotency Gate (Insert First)
  // WHY: Protects against concurrent replayed webhook races.
  try {
    await prisma.webhookEvent.create({
      data: { gatewayEventId: eventId },
    });
  } catch (err: any) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      // Duplicate event. Skip processing and return 200 OK.
      return { success: true, duplicated: true };
    }
    throw err;
  }

  // 2. Process event
  if (body.event === 'payment.captured') {
    const paymentEntity = body.payload?.payment?.entity;
    const gatewayRef = paymentEntity?.id;     // pay_XYZ (standard checkout or link payment)
    const linkRef = paymentEntity?.payment_link_id ?? null; // plink_ABC, present for Payment Link flows

    // WHY: Match by direct pay_ ref first; fall back to the payment_link_id that was stored
    // as gatewayRef when the Payment Link intent was created. This is additive — existing
    // self-service Checkout flows are unaffected (they never have payment_link_id in their payload).
    const intent = await prisma.paymentIntent.findFirst({
      where: {
        OR: [
          { gatewayRef },
          ...(linkRef ? [{ gatewayRef: linkRef }] : []),
        ],
      },
    });

    if (intent && intent.status === 'pending') {
      // Update intent status to captured
      await prisma.paymentIntent.update({
        where: { id: intent.id },
        data: { status: 'captured' },
      });

      // Call Slot Engine to confirm the booking (Requires INTERNAL_SERVICE_KEY)
      const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
      const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';
      
      const confirmRes = await fetch(`${slotEngineUrl}/bookings/${intent.referenceId}/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${internalKey}`,
        },
        body: JSON.stringify({}),
      });

      if (!confirmRes.ok) {
        const errText = await confirmRes.text();
        server.log.error(`Confirm booking error response: ${errText}`);
        throw new Error(`Failed to confirm booking on Slot Engine: Status ${confirmRes.status}, Body: ${errText}`);
      }
    }
  }

  return { success: true };
});

// Razorpay AutoPay Webhook Receiver
// WHY: Manages member subscription recurring charges, suspension alerts, and self-healing recovery.
server.post('/webhooks/razorpay/autopay', async (request, reply) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || 'test-webhook-secret';
  const signature = request.headers['x-razorpay-signature'] as string;
  const rawBody = (request as any).rawBody || '';

  if (!signature || !verifyRazorpaySignature(rawBody, signature, secret)) {
    reply.status(400);
    const err = new Error('Invalid signature');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_SIGNATURE';
    throw err;
  }

  const body = request.body as any;
  const eventId = body.id;
  if (!eventId) {
    reply.status(400);
    throw new Error('Missing event id');
  }

  // Atomic Idempotency Gate
  try {
    await prisma.webhookEvent.create({
      data: { gatewayEventId: eventId },
    });
  } catch (err: any) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { success: true, duplicated: true };
    }
    throw err;
  }

  // Process recurring AutoPay charge
  const mandateId = body.payload?.subscription?.entity?.id || body.payload?.payment?.entity?.subscription_id;

  if (body.event === 'subscription.charged') {
    const sub = await prisma.subscription.findUnique({
      where: { mandateId },
    });

    if (sub) {
      // 1. Update subscription status to active (self-healing recovery)
      await prisma.subscription.update({
        where: { id: sub.id },
        data: { status: 'active' },
      });

      // 2. Create captured PaymentIntent record for billing history auditing
      await prisma.paymentIntent.create({
        data: {
          tenantId: sub.tenantId,
          userId: sub.userId,
          amount: sub.amount,
          purpose: 'subscription_billing',
          referenceId: sub.id,
          status: 'captured',
          gatewayRef: `mock-razorpay-autopay-${eventId}`,
        },
      });
    }
  } else if (body.event === 'subscription.charge_failed') {
    const sub = await prisma.subscription.findUnique({
      where: { mandateId },
    });

    if (sub) {
      // 1. Update status to suspended
      await prisma.subscription.update({
        where: { id: sub.id },
        data: { status: 'suspended' },
      });

      // 2. Dispatch call to Notification service (using INTERNAL_SERVICE_KEY)
      const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
      const notificationUrl = process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3005';
      try {
        await fetch(`${notificationUrl}/notifications/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${internalKey}`,
          },
          body: JSON.stringify({
            tenantId: sub.tenantId,
            recipient: sub.userId,
            event_type: 'subscription_charge_failed',
            variables: {
              subscriptionId: sub.id,
              amount: sub.amount,
            },
          }),
        });
      } catch (e) {
        // Log warning but don't block in dev if Notification service isn't built yet
        server.log.warn('Could not trigger notification for AutoPay failure: ' + String(e));
      }
    }
  }

  return { success: true };
});

// Issue direct refund based on Slot-Engine calculation
// WHY: Decoupled design. Reads booking.refundAmount from Slot Engine and triggers direct monetary refund.
// WHY (F-097): this route had no caller authentication at all, while its sibling
// POST /refunds/override below authenticates and role-checks. Anyone who knew a booking id
// could force-create the local Refund row ahead of the intended approval flow, pre-empting
// the override path — once a Refund row exists, the override handler's behaviour changes.
//
// It uses requirePaymentLinkAdmin (internal key OR owner/branch_manager JWT) rather than
// the override route's JWT-only guard, because the two routes need different things. The
// override records an accountable adminId taken from the token; this route records no
// adminId and makes no discretionary decision — it hardcodes reason 'customer_cancellation'
// and reads the amount from the booking — so the platform/internal path must stay open for
// an automated cancellation-to-refund continuation. RE-003 lists both Admin and Platform as
// initiators, which is exactly what the dual-path guard expresses.
//
// The helper is declared further down the module; that is fine at request time, since module
// evaluation has completed long before any handler runs.
server.post('/refunds', async (request, reply) => {
  const decoded = await requirePaymentLinkAdmin(request, reply);

  const { bookingId } = request.body as any;
  if (!bookingId) {
    reply.status(400);
    const err = new Error('bookingId is required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // 1. Fetch booking details from Slot Engine (with internal key authentication)
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
  const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';

  let booking: any = null;
  try {
    const res = await fetch(`${slotEngineUrl}/bookings/${bookingId}`, {
      headers: {
        'Authorization': `Bearer ${internalKey}`,
      },
    });
    if (!res.ok) {
      reply.status(400);
      const err = new Error('Failed to find booking in Slot Engine');
      (err as any).statusCode = 400;
      (err as any).code = 'BOOKING_NOT_FOUND';
      throw err;
    }
    const body = await res.json() as any;
    booking = body.data;
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(500);
    throw new Error('Slot Engine communication failure: ' + e.message);
  }

  // F-274: requirePaymentLinkAdmin's own role check has the same branch-scoping gap
  // POST /refunds/override had — any owner/branch_manager claim passes with no comparison
  // against this booking's real branch. decoded === null is the internal-key/platform caller
  // (requirePaymentLinkAdmin's own bypass, unaffected); a JWT caller is checked against
  // booking.branchId, same shape as the override route's fix above.
  if (decoded) {
    const roles: string[] = decoded.roles ?? [];
    const isOwner = roles.includes('owner');
    if (!(isOwner || roles.includes(`branch_manager:${booking.branchId}`))) {
      reply.status(403);
      const err = new Error('Forbidden: Not authorized for this branch');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }
  }

  if (booking.status !== 'CANCELLED') {
    reply.status(400);
    const err = new Error('Only cancelled bookings can be refunded');
    (err as any).statusCode = 400;
    (err as any).code = 'INVALID_BOOKING_STATUS';
    throw err;
  }

  const refundAmt = Number(booking.refundAmount);
  if (isNaN(refundAmt) || refundAmt <= 0) {
    // If calculated refund is 0 (flat no-refund zone), skip gateway refund processing
    return { success: true, message: 'Refund amount is 0, skipping gateway transaction' };
  }

  // Verify that a captured payment intent exists
  const intent = await prisma.paymentIntent.findFirst({
    where: { referenceId: bookingId, status: 'captured' },
  });
  if (!intent) {
    reply.status(400);
    const err = new Error('No captured payment found for this booking');
    (err as any).statusCode = 400;
    (err as any).code = 'PAYMENT_INTENT_NOT_FOUND';
    throw err;
  }

  // Check if a Refund already exists (idempotency check)
  const existingRefund = await prisma.refund.findFirst({
    where: { paymentIntentId: intent.id },
  });
  if (existingRefund) {
    return existingRefund;
  }

  // Convert refundAmount from rupees to paise
  const refundAmountPaise = Math.round(refundAmt * 100);

  // Record Refund in database
  const refund = await prisma.refund.create({
    data: {
      paymentIntentId: intent.id,
      amount: refundAmountPaise,
      reason: 'customer_cancellation',
      status: 'processed',
    },
  });

  return refund;
});

// ---------------------------------------------------------------------------
// POST /payment-links — create a Razorpay Payment Link for negotiated bookings
// WHY: Payment Links are used for admin-negotiated bookings (e.g. sent via WhatsApp).
// Auth: INTERNAL_SERVICE_KEY OR JWT with OWNER/BRANCH_MANAGER role (explicit dual-path per plan).
// The gatewayRef stored is the plink_ ID so the webhook matcher can resolve it when
// payment.captured fires with payment_link_id in the payload.
// ---------------------------------------------------------------------------
const requirePaymentLinkAdmin = async (request: any, reply: any): Promise<any | null> => {
  const authHeader = request.headers['authorization'];
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';

  if (authHeader === `Bearer ${internalKey}`) {
    return null;
  }
  if (!authHeader) {
    reply.status(401);
    const err = new Error('Missing authorization header');
    (err as any).statusCode = 401;
    (err as any).code = 'UNAUTHORIZED';
    throw err;
  }

  try {
    const decoded = await request.jwtVerify() as any;
    const roles: string[] = decoded.roles ?? [];
    const isAdmin = roles.some((r: string) =>
      r === 'owner' || r.startsWith('branch_manager:')
    );
    if (!isAdmin) {
      reply.status(403);
      const err = new Error('Forbidden: Owner or Branch Manager role required');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }
    return decoded;
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(401);
    const err = new Error('Invalid or expired token');
    (err as any).statusCode = 401;
    (err as any).code = 'UNAUTHORIZED';
    throw err;
  }
};

const getBookingFromSlotEngine = async (bookingId: string, reply: any) => {
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
  const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';
  try {
    const res = await fetch(`${slotEngineUrl}/bookings/${bookingId}`, {
      headers: { 'Authorization': `Bearer ${internalKey}` },
    });
    if (!res.ok) {
      reply.status(400);
      const err = new Error('Booking not found in Slot Engine');
      (err as any).statusCode = 400;
      (err as any).code = 'BOOKING_NOT_FOUND';
      throw err;
    }
    const body = await res.json() as any;
    return body.data ?? body;
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(500);
    throw new Error('Slot Engine communication failure: ' + e.message);
  }
};

// WHY: Payment Link creation is reused by both the legacy bookingId-based endpoint
// and the negotiated-booking orchestration endpoint. It checks for an existing intent
// first so retries return the same link rather than creating duplicates.
const createPaymentLinkForHeldBooking = async ({
  bookingId,
  tenantId,
  userId,
  amount,
  idempotencyKey,
  reply,
}: {
  bookingId: string;
  tenantId: string;
  userId: string;
  amount: number;
  idempotencyKey?: string;
  reply: any;
}) => {
  const existingIntent = await prisma.paymentIntent.findFirst({
    where: { referenceId: bookingId },
  });
  if (existingIntent) {
    if (existingIntent.status === 'captured') {
      reply.status(400);
      const err = new Error('Payment has already been captured for this booking');
      (err as any).statusCode = 400;
      (err as any).code = 'PAYMENT_ALREADY_CAPTURED';
      throw err;
    }
    return {
      paymentLinkId: existingIntent.gatewayRef,
      shortUrl: `https://rzp.io/l/mock-${existingIntent.gatewayRef.slice(-8)}`,
      amount: existingIntent.amount,
      intentId: existingIntent.id,
      reused: true,
    };
  }

  const booking = await getBookingFromSlotEngine(bookingId, reply);
  if (booking.status !== 'HELD') {
    reply.status(400);
    const err = new Error('Only held bookings can have a payment link created');
    (err as any).statusCode = 400;
    (err as any).code = 'INVALID_BOOKING_STATUS';
    throw err;
  }

  const deterministicSuffix = idempotencyKey
    ? crypto.createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 16)
    : crypto.randomBytes(8).toString('hex');
  const paymentLinkId = `plink_mock_${deterministicSuffix}`;
  const shortUrl = `https://rzp.io/l/mock-${paymentLinkId.slice(-8)}`;
  const amountPaise = Math.round(Number(amount) * 100);

  try {
    const intent = await prisma.paymentIntent.create({
      data: {
        tenantId,
        userId,
        amount: amountPaise,
        purpose: 'guest_booking',
        referenceId: bookingId,
        status: 'pending',
        gatewayRef: paymentLinkId,
      },
    });

    return { paymentLinkId, shortUrl, amount: amountPaise, intentId: intent.id };
  } catch (err: any) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const existingByGateway = await prisma.paymentIntent.findUnique({ where: { gatewayRef: paymentLinkId } });
      if (existingByGateway) {
        return {
          paymentLinkId: existingByGateway.gatewayRef,
          shortUrl: `https://rzp.io/l/mock-${existingByGateway.gatewayRef.slice(-8)}`,
          amount: existingByGateway.amount,
          intentId: existingByGateway.id,
          reused: true,
        };
      }
    }
    throw err;
  }
};

// F-229: extracted verbatim from POST /payment-links/negotiated so POST /bookings/manual can
// create the same HELD negotiated booking without duplicating the slot-engine call + error
// mapping. Behaviour is identical — negotiated-link.regression.ts is the guard.
const createHeldNegotiatedBooking = async (
  fields: {
    tenantId: string;
    branchId: string;
    resourcePoolId: string;
    resourceId?: string;
    windowId: string;
    userId: string;
    negotiatedPrice: number | string;
    coPlayers?: string[];
    // F-230: opt-in only. Unset (every caller except /bookings/manual's walk-in-guest path)
    // preserves today's unfiltered admin/negotiated court assignment (F-225's own design for an
    // admin negotiating on behalf of a member).
    guestOnly?: boolean;
  },
  idempotencyKey: string,
  reply: any,
): Promise<any> => {
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
  const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';

  try {
    const bookingRes = await fetch(`${slotEngineUrl}/bookings/negotiated`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${internalKey}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        tenantId: fields.tenantId,
        branchId: fields.branchId,
        resourcePoolId: fields.resourcePoolId,
        resourceId: fields.resourceId,
        windowId: fields.windowId,
        userId: fields.userId,
        negotiatedPrice: fields.negotiatedPrice,
        coPlayers: fields.coPlayers,
        guestOnly: fields.guestOnly === true,
      }),
    });

    const bookingBody = await bookingRes.json() as any;
    if (!bookingRes.ok) {
      reply.status(bookingRes.status);
      const err = new Error(bookingBody.error?.message || 'Negotiated booking creation failed');
      (err as any).statusCode = bookingRes.status;
      (err as any).code = bookingBody.error?.code || 'NEGOTIATED_BOOKING_FAILED';
      throw err;
    }
    return bookingBody.data ?? bookingBody;
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(500);
    throw new Error('Slot Engine communication failure: ' + e.message);
  }
};

// F-295: previously had its own byte-for-byte duplicate of requirePaymentLinkAdmin's inline
// auth logic instead of calling it -- same duplicated-security-logic risk F-290 already closed
// for requireInternalKey. Now reuses the shared helper.
server.post('/payment-links', async (request, reply) => {
  const decoded = await requirePaymentLinkAdmin(request, reply);
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';

  const { bookingId, tenantId, userId, amount, description } = request.body as any;
  if (!bookingId || !tenantId || !userId || amount == null) {
    reply.status(400);
    const err = new Error('bookingId, tenantId, userId, and amount are required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // Verify booking exists in Slot Engine and is in HELD state.
  const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';
  let booking: any = null;
  try {
    const res = await fetch(`${slotEngineUrl}/bookings/${bookingId}`, {
      headers: { 'Authorization': `Bearer ${internalKey}` },
    });
    if (!res.ok) {
      reply.status(400);
      const err = new Error('Booking not found in Slot Engine');
      (err as any).statusCode = 400;
      (err as any).code = 'BOOKING_NOT_FOUND';
      throw err;
    }
    const body = await res.json() as any;
    booking = body.data;
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(500);
    throw new Error('Slot Engine communication failure: ' + e.message);
  }

  // F-295/F-274: requirePaymentLinkAdmin's own role check has no comparison against this
  // booking's real branch -- any owner/branch_manager claim would otherwise pass regardless of
  // which branch they're actually scoped to. decoded === null is the internal-key/platform
  // caller (requirePaymentLinkAdmin's own bypass, unaffected); a JWT caller is checked against
  // booking.branchId, same shape as /refunds's existing F-274 fix.
  if (decoded) {
    const roles: string[] = decoded.roles ?? [];
    const isOwner = roles.includes('owner');
    if (!(isOwner || roles.includes(`branch_manager:${booking.branchId}`))) {
      reply.status(403);
      const err = new Error('Forbidden: Not authorized for this branch');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }
  }

  // F-295: tenantId/userId/amount were previously trusted straight from the client body with
  // no comparison against the real booking this route already fetches -- an authorized caller
  // for one tenant/branch could submit an arbitrary tenantId, userId, or amount unrelated to
  // the actual booking record. Reject on mismatch (rather than silently deriving from the
  // booking) so a caller bug surfaces immediately instead of being masked.
  if (tenantId !== booking.tenantId || userId !== booking.userId) {
    reply.status(400);
    const err = new Error('tenantId/userId do not match the real booking');
    (err as any).statusCode = 400;
    (err as any).code = 'BOOKING_MISMATCH';
    throw err;
  }
  if (Math.round(Number(amount) * 100) !== Math.round(Number(booking.price) * 100)) {
    reply.status(400);
    const err = new Error("amount does not match the booking's real price");
    (err as any).statusCode = 400;
    (err as any).code = 'AMOUNT_MISMATCH';
    throw err;
  }

  if (booking.status !== 'HELD') {
    reply.status(400);
    const err = new Error('Only held bookings can have a payment link created');
    (err as any).statusCode = 400;
    (err as any).code = 'INVALID_BOOKING_STATUS';
    throw err;
  }

  // WHY: In dev/test, mock the Razorpay Payment Link ID. In production, this would call
  // the Razorpay Payment Links API and return the real plink_ ID and short_url.
  const paymentLinkId = 'plink_mock_' + crypto.randomBytes(8).toString('hex');
  const shortUrl = `https://rzp.io/l/mock-${paymentLinkId.slice(-8)}`;
  const amountPaise = Math.round(Number(amount) * 100);

  // WHY: Store the plink_ ID as gatewayRef so the webhook matcher can find this intent
  // when Razorpay fires payment.captured with payment_link_id = plink_...
  const intent = await prisma.paymentIntent.create({
    data: {
      tenantId,
      userId,
      amount: amountPaise,
      purpose: 'guest_booking',
      referenceId: bookingId,
      status: 'pending',
      gatewayRef: paymentLinkId,
    },
  });

  reply.status(201);
  return { paymentLinkId, shortUrl, amount: amountPaise, intentId: intent.id };
});

// POST /payment-links/negotiated — create held negotiated booking and link atomically for Admin Web.
// WHY: Keeps the legacy /payment-links contract stable while giving browsers one JWT-gated
// operation that performs the internal Slot Engine negotiated booking call without exposing
// INTERNAL_SERVICE_KEY to the client.
server.post('/payment-links/negotiated', async (request, reply) => {
  const decoded = await requirePaymentLinkAdmin(request, reply);
  const idempotencyKey = requireIdempotencyKey(request, reply);

  const {
    tenantId,
    branchId,
    resourcePoolId,
    resourceId,
    windowId,
    userId,
    negotiatedPrice,
    coPlayers,
    description,
  } = request.body as any;

  if (!tenantId || !branchId || !resourcePoolId || !windowId || !userId || negotiatedPrice == null) {
    reply.status(400);
    const err = new Error('tenantId, branchId, resourcePoolId, windowId, userId, and negotiatedPrice are required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  if (decoded) {
    const roles: string[] = decoded.roles ?? [];
    const isOwner = roles.includes('owner');
    const isScopedManager = roles.includes(`branch_manager:${branchId}`);
    if (!isOwner && !isScopedManager) {
      reply.status(403);
      const err = new Error('Forbidden: Not authorized for this branch');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }
  }

  const booking = await createHeldNegotiatedBooking(
    { tenantId, branchId, resourcePoolId, resourceId, windowId, userId, negotiatedPrice, coPlayers },
    idempotencyKey,
    reply,
  );

  const paymentLink = await createPaymentLinkForHeldBooking({
    bookingId: booking.id,
    tenantId: booking.tenantId ?? tenantId,
    userId: booking.userId ?? userId,
    amount: Number(negotiatedPrice),
    idempotencyKey,
    reply,
  });

  reply.status(paymentLink.reused ? 200 : 201);
  return { booking, paymentLink, description };
});

// ---------------------------------------------------------------------------
// POST /bookings/manual — F-229: admin-assisted manual / walk-in booking.
//
// One route, three payment methods. Auth + body are the same as /payment-links/negotiated
// (reuse requirePaymentLinkAdmin, require Idempotency-Key), plus:
//   paymentMethod: 'cash' | 'razorpay_link' | 'upi_qr'
//   upiTransactionId?: string      (required, non-empty, iff paymentMethod === 'upi_qr')
//
// - razorpay_link: a thin pass-through — identical to /payment-links/negotiated's own body
//   (createHeldNegotiatedBooking + createPaymentLinkForHeldBooking), unchanged behaviour.
// - cash / upi_qr: the same immediate-capture sequence the real Razorpay webhook composes on
//   payment.captured — create the HELD negotiated booking, write a PaymentIntent already
//   `captured` (no webhook will ever fire), then call slot-engine's POST /bookings/:id/confirm
//   (the EXACT call the webhook makes). No new booking-state logic here: idempotency, the
//   non-HELD rejection, and the F-183 child cascade all belong to that route.
//
// The Cash/UPI/Link distinction is never a column — it lives entirely in the gatewayRef prefix
// (`cash_` / `upi_` / `plink_mock_`), which the F-229 ledger route (Step 4) derives from.
// ---------------------------------------------------------------------------
const MANUAL_PAYMENT_METHODS = ['cash', 'razorpay_link', 'upi_qr'] as const;
type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHODS)[number];

// Small guards shared by POST /bookings/manual and POST /bookings/:id/record-payment.
const badRequest = (reply: any, message: string, code = 'BAD_REQUEST', status = 400): never => {
  reply.status(status);
  const err = new Error(message);
  (err as any).statusCode = status;
  (err as any).code = code;
  throw err;
};

const requireIdempotencyKey = (request: any, reply: any): string => {
  const key = request.headers['idempotency-key'] as string | undefined;
  if (!key) badRequest(reply, 'Idempotency-Key header is required');
  return key as string;
};

// The UPI transaction id is mandatory for upi_qr and ignored for cash.
const readUpiTxnId = (method: string, raw: unknown, reply: any): string => {
  const txn = typeof raw === 'string' ? raw.trim() : '';
  if (method === 'upi_qr' && txn.length === 0) {
    badRequest(reply, 'upiTransactionId is required for paymentMethod upi_qr', 'UPI_TRANSACTION_ID_REQUIRED');
  }
  return txn;
};

// An admin JWT must be the owner or the manager scoped to THIS branch. Internal-key callers
// (decoded === null) skip it.
const requireBranchAdmin = (decoded: any, branchId: string, reply: any): void => {
  if (!decoded) return;
  const roles: string[] = decoded.roles ?? [];
  if (!(roles.includes('owner') || roles.includes(`branch_manager:${branchId}`))) {
    badRequest(reply, 'Forbidden: Not authorized for this branch', 'FORBIDDEN', 403);
  }
};

// Shared by POST /bookings/manual and POST /bookings/:id/record-payment (Step 2): write the
// already-captured cash / UPI intent for a HELD booking (UPI transaction-id de-duplication via
// the unique gatewayRef), then confirm through slot-engine's guarded confirm route.
const captureOfflinePaymentAndConfirm = async ({
  booking,
  tenantId,
  userId,
  amount,
  method,
  upiTxnId,
  idempotencyKey,
  recordedByUserId,
  reply,
}: {
  booking: any;
  tenantId: string;
  userId: string;
  amount: number;
  method: ManualPaymentMethod;
  upiTxnId: string;
  idempotencyKey: string;
  recordedByUserId: string | null;
  reply: any;
}) => {
  const expectedGatewayRef =
    method === 'cash'
      ? `cash_${crypto.createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 16)}`
      : `upi_${upiTxnId}`;

  // Step 2 race fix: the "is there already an intent for this booking" check and the create are
  // one critical section per booking (advisory lock held for the transaction), so two
  // simultaneous recordings with different keys cannot both capture. A unique violation on
  // gatewayRef (UPI id reuse) still aborts the transaction and is handled below, outside it.
  let created = false;
  let intent: any;
  try {
    intent = await prisma.$transaction(async (tx: any) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking.id}))`;
      const existing = await tx.paymentIntent.findFirst({ where: { referenceId: booking.id } });
      if (existing && existing.gatewayRef === expectedGatewayRef && existing.status === 'captured') {
        // Same request being retried (same key -> same booking -> same derived ref). Not an error —
        // fall through to the idempotent confirm. Also self-heals a confirm-failed-after-capture.
        return existing;
      }
      if (existing && existing.status === 'captured') {
        badRequest(reply, 'Payment has already been captured for this booking', 'PAYMENT_ALREADY_CAPTURED');
      }
      if (existing) {
        badRequest(reply, 'This booking already has a pending payment intent — resolve it before recording a manual payment', 'BOOKING_HAS_PENDING_INTENT');
      }
      created = true;
      return tx.paymentIntent.create({
        data: {
          tenantId: booking.tenantId ?? tenantId,
          userId: booking.userId ?? userId,
          amount,
          purpose: 'guest_booking',
          referenceId: booking.id,
          status: 'captured', // directly — no webhook will ever fire for cash / UPI-QR (precedent: autopay subscription.charged)
          gatewayRef: expectedGatewayRef,
          // Step 2: who/when/how (nullable columns; null recorder = internal-key caller)
          recordedByUserId,
          recordedAt: new Date(),
          method,
        },
      });
    });
  } catch (err: any) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
    created = false;
    const raced = await prisma.paymentIntent.findUnique({ where: { gatewayRef: expectedGatewayRef } });
    if (!raced) throw err;
    if (raced.referenceId !== booking.id) {
      // Cross-booking collision — a reused admin-typed upiTransactionId. NEVER confirm this
      // booking against another booking's payment proof.
      badRequest(reply, 'This UPI transaction ID has already been recorded against a different booking', 'UPI_TRANSACTION_ID_ALREADY_USED', 409);
    }
    intent = raced; // genuine same-booking race — safe to continue
  }

  // HELD -> CONFIRMED via the EXACT internal call the Razorpay webhook makes (:468). Idempotent
  // if the booking is already CONFIRMED (a retry); rejects a non-HELD booking; cascades to
  // F-183 child bookings atomically — all of that belongs to that route, not here.
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
  const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';
  const confirmRes = await fetch(`${slotEngineUrl}/bookings/${booking.id}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${internalKey}` },
    body: JSON.stringify({}),
  });
  if (!confirmRes.ok) {
    const errText = await confirmRes.text();
    // Step 2 race fix: the booking stopped being HELD between the check and the confirm (the
    // expiry sweep released it). Nothing was confirmed, so the capture THIS call just wrote must
    // not outlive it: remove it (and free its UPI transaction id) and tell the admin plainly.
    // A retry's pre-existing intent is left alone.
    if (created && errText.includes('BOOKING_NOT_HELD')) {
      await prisma.paymentIntent.delete({ where: { id: intent.id } });
      server.log.warn(`record-payment: booking ${booking.id} was no longer HELD at confirm; removed intent ${intent.id} (${method}, ${amount} paise)`);
      badRequest(reply, 'The hold ended before the payment could be recorded, so nothing was recorded. Check the booking and the money received.', 'HOLD_EXPIRED', 409);
    }
    server.log.error(`F-229 /bookings/manual: confirm failed for booking ${booking.id}, intent ${intent.id} (captured): status ${confirmRes.status}, body ${errText}`);
    reply.status(502);
    const err = new Error(`Booking payment was recorded (intent ${intent.id}) but confirming the booking failed — retry or refund`);
    (err as any).statusCode = 502;
    (err as any).code = 'BOOKING_CONFIRM_FAILED';
    throw err;
  }
  const confirmBody = await confirmRes.json() as any;
  const confirmed = confirmBody.data ?? confirmBody;

  return {
    booking: confirmed,
    payment: {
      intentId: intent.id,
      status: intent.status,
      amount: intent.amount,
      gatewayRef: intent.gatewayRef,
      method,
    },
  };
};

server.post('/bookings/manual', async (request, reply) => {
  const decoded = await requirePaymentLinkAdmin(request, reply);

  const idempotencyKey = request.headers['idempotency-key'] as string | undefined;
  if (!idempotencyKey) {
    reply.status(400);
    const err = new Error('Idempotency-Key header is required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  const {
    tenantId,
    branchId,
    resourcePoolId,
    resourceId,
    windowId,
    userId,
    negotiatedPrice,
    coPlayers,
    paymentMethod,
    upiTransactionId,
    // F-276: set only by the admin "place a guest in this released slot" flow
    // (WalkInBookingFlow, via WalkInInitialSelection.releaseWindow). Every other caller of this
    // route omits it, and the branch below is a no-op when absent — this booking then goes
    // through byte-identically to before F-276.
    releaseGroupId,
  } = request.body as any;

  if (!tenantId || !branchId || !resourcePoolId || !windowId || !userId || negotiatedPrice == null) {
    reply.status(400);
    const err = new Error('tenantId, branchId, resourcePoolId, windowId, userId, and negotiatedPrice are required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  if (!MANUAL_PAYMENT_METHODS.includes(paymentMethod)) {
    reply.status(400);
    const err = new Error(`paymentMethod must be one of: ${MANUAL_PAYMENT_METHODS.join(', ')}`);
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }
  const method: ManualPaymentMethod = paymentMethod;

  const upiTxnId = readUpiTxnId(method, upiTransactionId, reply);

  // Same per-branch role check as /payment-links/negotiated (:989).
  requireBranchAdmin(decoded, branchId, reply);

  // F-276: real-time re-verification, never a client-trusted flag. `/bookings/negotiated` below
  // has no awareness of member-slot collisions at all (by design, see its own file-level comment
  // in slot-engine) — this is the ONLY gate standing between "this window is genuinely release-
  // eligible" and a guest silently landing in an active member's slot. Re-asks
  // computeGroupReleaseEligibility fresh, server-to-server, at the moment of write — the earlier
  // dashboard read that led the admin here is never trusted on its own, since attendance state can
  // move between that read and this submit (a member confirming in the meantime, for example).
  if (releaseGroupId) {
    const internalKeyHeader = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
    const slotEngineUrlForCheck = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';
    const eligibilityRes = await fetch(`${slotEngineUrlForCheck}/groups/${releaseGroupId}/release-eligibility`, {
      headers: { Authorization: `Bearer ${internalKeyHeader}` },
    });
    if (!eligibilityRes.ok) {
      reply.status(502);
      const err = new Error('Could not verify group attendance state for this release placement');
      (err as any).statusCode = 502;
      (err as any).code = 'RELEASE_ELIGIBILITY_CHECK_FAILED';
      throw err;
    }
    const eligibility = (await eligibilityRes.json()) as any;
    const data = eligibility.data ?? eligibility;
    if (!data.eligible || data.window?.id !== windowId) {
      reply.status(409);
      const err = new Error('This slot is no longer eligible for guest release — a member may have confirmed attendance since this was last checked');
      (err as any).statusCode = 409;
      (err as any).code = 'RELEASE_NO_LONGER_ELIGIBLE';
      throw err;
    }
  }

  // F-230: guestOnly: true — /bookings/manual is the walk-in-GUEST path, so it must respect
  // per-court guest authorization the same way self-service POST /bookings does (F-225), unlike
  // /payment-links/negotiated (admin negotiating for a member — deliberately unfiltered, below).
  const bookingFields = { tenantId, branchId, resourcePoolId, resourceId, windowId, userId, negotiatedPrice, coPlayers, guestOnly: true };

  // --- razorpay_link: unchanged /payment-links/negotiated behaviour --------------------------
  if (method === 'razorpay_link') {
    const booking = await createHeldNegotiatedBooking(bookingFields, idempotencyKey, reply);
    const paymentLink = await createPaymentLinkForHeldBooking({
      bookingId: booking.id,
      tenantId: booking.tenantId ?? tenantId,
      userId: booking.userId ?? userId,
      amount: Number(negotiatedPrice),
      idempotencyKey,
      reply,
    });
    reply.status(paymentLink.reused ? 200 : 201);
    return { booking, paymentLink, paymentMethod: method };
  }

  // --- cash / upi_qr: immediate capture ------------------------------------------------------
  const booking = await createHeldNegotiatedBooking(bookingFields, idempotencyKey, reply);

  const amount = Math.round(Number(negotiatedPrice) * 100); // rupees(Decimal) -> paise(Int), verbatim from createPaymentLinkForHeldBooking
  const result = await captureOfflinePaymentAndConfirm({
    booking,
    tenantId,
    userId,
    amount,
    method,
    upiTxnId,
    idempotencyKey,
    recordedByUserId: decoded ? (decoded.sub ?? decoded.userId ?? decoded.id ?? null) : null,
    reply,
  });

  reply.status(201);
  return result;
});

// ---------------------------------------------------------------------------
// POST /bookings/:id/record-payment — Step 2 (pay-at-venue): the admin records cash / UPI
// received for a booking that is ALREADY HELD (the guest held it without paying online).
// WHY: /bookings/manual always creates a NEW held booking; nothing recorded a payment on an
// existing one. This shares captureOfflinePaymentAndConfirm with /bookings/manual, so UPI
// de-duplication, the captured intent and the guarded slot-engine confirm are one code path.
// Exact amounts only: the amount is the booking's own price; a different body.amount is a 400.
// Auth: requirePaymentLinkAdmin plus the same per-branch check as /bookings/manual, against the
// booking's real branch (never a body field).
// ---------------------------------------------------------------------------
server.post('/bookings/:id/record-payment', async (request, reply) => {
  const decoded = await requirePaymentLinkAdmin(request, reply);
  const { id } = request.params as any;
  const idempotencyKey = requireIdempotencyKey(request, reply);

  const { paymentMethod, upiTransactionId, amount: bodyAmount } = (request.body ?? {}) as any;
  if (paymentMethod !== 'cash' && paymentMethod !== 'upi_qr') {
    badRequest(reply, 'paymentMethod must be one of: cash, upi_qr');
  }
  const method: ManualPaymentMethod = paymentMethod;
  const upiTxnId = readUpiTxnId(method, upiTransactionId, reply);

  const booking = await getBookingFromSlotEngine(id, reply);
  requireBranchAdmin(decoded, booking.branchId, reply);

  // A CONFIRMED booking is allowed through ONLY for an idempotent retry (same derived ref); the
  // shared helper decides that. Anything else that is not HELD is rejected here.
  if (booking.status !== 'HELD' && booking.status !== 'CONFIRMED') {
    badRequest(reply, `Booking is ${booking.status}; only a held booking can have a payment recorded`, 'INVALID_BOOKING_STATUS', 409);
  }
  if (booking.status === 'HELD' && booking.heldUntil && new Date(booking.heldUntil).getTime() <= Date.now()) {
    badRequest(reply, 'The hold on this booking has expired', 'HOLD_EXPIRED', 409);
  }

  const amount = Math.round(Number(booking.price) * 100);
  if (bodyAmount != null && Math.round(Number(bodyAmount) * 100) !== amount) {
    badRequest(reply, 'Amount must equal the booking price exactly; part payments are not supported', 'AMOUNT_MISMATCH');
  }

  const result = await captureOfflinePaymentAndConfirm({
    booking,
    tenantId: booking.tenantId,
    userId: booking.userId,
    amount,
    method,
    upiTxnId,
    idempotencyKey,
    recordedByUserId: decoded ? (decoded.sub ?? decoded.userId ?? decoded.id ?? null) : null,
    reply,
  });
  reply.status(200);
  return result;
});

// ---------------------------------------------------------------------------
// POST /refunds/override — admin-initiated override refund with full audit trail
// WHY: Allows an admin to issue a refund for an amount different from the calculated one.
// Auth: JWT required, role OWNER or BRANCH_MANAGER.
// adminId is ALWAYS derived from request.jwtVerify() — never accepted from the request body.
// This mirrors the pattern from Phase 2 (client-supplied identity fields are a security issue).
// ---------------------------------------------------------------------------
server.post('/refunds/override', async (request, reply) => {
  // 1. Verify JWT and extract adminId from token — never from body.
  let adminId: string;
  let roles: string[] = [];
  try {
    const decoded = await request.jwtVerify() as any;
    adminId = decoded.sub || decoded.userId || decoded.id;
    if (!adminId) throw new Error('No user identity in token');

    roles = decoded.roles ?? [];
    const isAdmin = roles.some((r: string) =>
      r === 'owner' || r.startsWith('branch_manager:')
    );
    if (!isAdmin) {
      reply.status(403);
      const err = new Error('Forbidden: Owner or Branch Manager role required');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(401);
    const err = new Error('JWT required for refund override');
    (err as any).statusCode = 401;
    (err as any).code = 'UNAUTHORIZED';
    throw err;
  }

  const { bookingId, overrideAmount, reason } = request.body as any;
  if (!bookingId || overrideAmount == null || !reason) {
    reply.status(400);
    const err = new Error('bookingId, overrideAmount, and reason are required');
    (err as any).statusCode = 400;
    (err as any).code = 'BAD_REQUEST';
    throw err;
  }

  // 2. Fetch booking from Slot Engine — must be CANCELLED.
  const internalKey = process.env.INTERNAL_SERVICE_KEY || 'test-service-key';
  const slotEngineUrl = process.env.SLOT_ENGINE_URL || 'http://localhost:3001';

  let booking: any = null;
  try {
    const res = await fetch(`${slotEngineUrl}/bookings/${bookingId}`, {
      headers: { 'Authorization': `Bearer ${internalKey}` },
    });
    if (!res.ok) {
      reply.status(400);
      const err = new Error('Booking not found in Slot Engine');
      (err as any).statusCode = 400;
      (err as any).code = 'BOOKING_NOT_FOUND';
      throw err;
    }
    const body = await res.json() as any;
    booking = body.data;
  } catch (e: any) {
    if (e.statusCode) throw e;
    reply.status(500);
    throw new Error('Slot Engine communication failure: ' + e.message);
  }

  // F-274: same branch-scoping gap F-071 fixed elsewhere -- roles were checked for ANY
  // owner/branch_manager claim with no comparison against this booking's real branch, so a
  // branch_manager scoped to a different branch could override-refund a booking outside their
  // branch. `roles` and `isOwner` come from step 1's own token; `booking.branchId` is the
  // resource's real value, never client-supplied.
  const isOwner = roles.includes('owner');
  if (!(isOwner || roles.includes(`branch_manager:${booking.branchId}`))) {
    reply.status(403);
    const err = new Error('Forbidden: Not authorized for this branch');
    (err as any).statusCode = 403;
    (err as any).code = 'FORBIDDEN';
    throw err;
  }

  if (booking.status !== 'CANCELLED') {
    reply.status(400);
    const err = new Error('Only cancelled bookings can be override-refunded');
    (err as any).statusCode = 400;
    (err as any).code = 'INVALID_BOOKING_STATUS';
    throw err;
  }

  // 3. Verify a captured payment intent exists.
  const intent = await prisma.paymentIntent.findFirst({
    where: { referenceId: bookingId, status: 'captured' },
  });
  if (!intent) {
    reply.status(400);
    const err = new Error('No captured payment found for this booking');
    (err as any).statusCode = 400;
    (err as any).code = 'PAYMENT_INTENT_NOT_FOUND';
    throw err;
  }

  // 4. Idempotency: do not create a second refund for the same intent.
  const existingRefund = await prisma.refund.findFirst({
    where: { paymentIntentId: intent.id },
  });
  if (existingRefund) {
    return existingRefund;
  }

  // 5. Validate override amount does not exceed the original payment.
  const maxRefundRupees = intent.amount / 100;
  if (Number(overrideAmount) > maxRefundRupees) {
    reply.status(400);
    const err = new Error(`Override amount cannot exceed original payment of ₹${maxRefundRupees}`);
    (err as any).statusCode = 400;
    (err as any).code = 'AMOUNT_EXCEEDS_PAYMENT';
    throw err;
  }

  const overrideAmountPaise = Math.round(Number(overrideAmount) * 100);

  // 6. Create refund with full audit trail.
  // WHY: overriddenBy is set to adminId extracted from the JWT — not from the request body.
  // This prevents an attacker from claiming to be any admin they choose.
  const refund = await prisma.refund.create({
    data: {
      paymentIntentId: intent.id,
      amount: overrideAmountPaise,
      reason,
      status: 'processed',
      isOverride: true,
      overriddenBy: adminId,
      overrideReason: reason,
      overrideAt: new Date(),
    },
  });

  return refund;
});

// POST /payments/test/simulate-capture
// WHY: Test-only simulation endpoint gated strictly to non-production to keep secrets secure.
// Computes signature over simulated payload using the local RAZORPAY_WEBHOOK_SECRET and calls
// /webhooks/razorpay internally.
// F-294: was gated ONLY by the NODE_ENV check above -- genuinely reachable on any deployment
// where NODE_ENV isn't literally 'production' (the deployed demo runs NODE_ENV=development,
// per root CLAUDE.md's own documented environment facts). Real caller: guest-member-pwa's
// "Simulate Payment" dev-tool (BookingPay.tsx:140) sends the guest/member's own session JWT,
// not the internal key -- so this needs the dual-path guard alongside the env check, not a
// replacement for it, plus the same booking-ownership check every other booking-scoped
// payment route already enforces (F-045's pattern).
server.post('/payments/test/simulate-capture', async (request, reply) => {
  // F-350 (demo pivot Step 1): gated on an explicit opt-in flag, default OFF, in addition to the
  // production check. NODE_ENV alone was not enough: the demo VM runs NODE_ENV=development, which
  // left a route that captures a payment and confirms a booking with no gateway involved open to
  // any booking owner. Same fail-closed pattern as ADMIN_DEV_LOGIN. Set ENABLE_TEST_PAYMENT_ROUTES=true
  // only for local dev, CI regression and e2e. Must never be set on a deployed stack.
  if (process.env.NODE_ENV === 'production' || process.env.ENABLE_TEST_PAYMENT_ROUTES !== 'true') {
    reply.status(404);
    // statusCode is set on the error itself: a bare `throw new Error` after reply.status() surfaced as
    // a 500 here, so the old production gate was answering 500, not the 404 its comment promised.
    const err = new Error('Not Found');
    (err as any).statusCode = 404;
    (err as any).code = 'NOT_FOUND';
    throw err;
  }

  const claims = await requireInternalOrOwnerJwt(request, reply);

  const { bookingId } = request.body as any;
  if (!bookingId) {
    reply.status(400);
    throw new Error('bookingId is required');
  }

  // 1. Fetch pending intent
  const intent = await prisma.paymentIntent.findFirst({
    where: { referenceId: bookingId },
  });

  if (!intent) {
    reply.status(404);
    throw new Error('Payment intent not found for this booking');
  }

  // F-294: internal caller (claims === null) is trusted outright; a real user JWT must match
  // the intent's real owner. Checked before the "already captured" early-return so a foreign
  // caller can't even learn a booking's capture state.
  if (claims) {
    requireBookingOwnership(intent.userId, claims.userId, reply);
  }

  if (intent.status === 'captured') {
    return { success: true, message: 'Already captured' };
  }

  // 2. Build mock Razorpay webhook payload
  const webhookPayload = {
    id: `evt_sim_${crypto.randomBytes(8).toString('hex')}`,
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: intent.gatewayRef,
          amount: intent.amount
        }
      }
    }
  };

  const rawBody = JSON.stringify(webhookPayload);
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || 'test-webhook-secret';
  
  // Calculate signature
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(rawBody);
  const signature = hmac.digest('hex');

  const port = process.env.PORT || 3004;

  // Make internal HTTP post request to our own webhook
  const webhookRes = await fetch(`http://localhost:${port}/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': signature
    },
    body: rawBody
  });

  if (!webhookRes.ok) {
    reply.status(500);
    throw new Error(`Webhook simulation failed with status ${webhookRes.status}`);
  }

  return { success: true };
});

const start = async () => {
  try {
    assertInternalServiceKeyConfigured();
    const port = Number(process.env.PORT) || 3004;
    await server.listen({ port, host: '0.0.0.0' });
    console.log(`Payment service running at http://localhost:${port}`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
