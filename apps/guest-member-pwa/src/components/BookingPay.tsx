import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiRequest, formatBookingReference, formatBranchTime, formatWindowRangesLabel } from '@badminton/ui-shared';
import { useAuth, useTenant } from '@badminton/ui-shared';
import { MapPin, ArrowLeft, ShieldCheck, ShieldAlert } from 'lucide-react';
import LoadingState from './ui/LoadingState';
import { TERMS_VERSION } from '../constants/terms';
import { buildRazorpayPrefill, describeHold, resolveConfirmedRedirect } from '../lib/bookingPayLogic';
import CancelBookingModal from './CancelBookingModal';

export default function BookingPay() {
  const { bookingId } = useParams();
  const { accessToken, user } = useAuth();
  const { tenant } = useTenant();
  const navigate = useNavigate();

  const [booking, setBooking] = useState<any>(null);
  // F-234: `booking.branchId` (a bare scalar, same shape BookingConfirmation.tsx already resolves)
  // was already in this screen's own `booking` fetch below but never read — this thread's own
  // /branches/:id/about fetch, mirroring BookingConfirmation.tsx:73-83 exactly, is the only new
  // network call this fix adds anywhere in the app.
  const [branchAbout, setBranchAbout] = useState<any>(null);
  const [intent, setIntent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  // Step 2 (pay-at-venue): OFFLINE tenants hold the slot and take payment at the venue.
  const [venueHeld, setVenueHeld] = useState(false);
  const [venueCancelOpen, setVenueCancelOpen] = useState(false);
  const [venueCancelled, setVenueCancelled] = useState(false);

  // F-163: two genuinely different failures were previously funnelled into one state, and the
  // render guard below turns any non-null value into a full-page takeover.
  //
  //   error        FATAL. The booking or the payment intent could not be loaded, so there is
  //                nothing to pay for and the page cannot proceed. Taking over the page is right.
  //   paymentError RECOVERABLE. An attempt failed but the customer can simply try again. Razorpay
  //                emits payment.failed for a failed ATTEMPT while its checkout stays open, so
  //                replacing the page here removed the retry button out from under a customer who
  //                was still mid-payment, and the page only "recovered" because a later success
  //                navigated away. Proven on the deployed app before this change.
  //
  // Splitting them also fixes the copy defect without rewording anything: once only genuine load
  // failures reach the screen below, its "Failed to load booking details" heading is accurate. It
  // previously sat above messages like "Your payment was declined by the bank".
  //
  // Shape and clearing discipline are copied from CourtBooking's bookingError (CourtBooking.tsx:323
  // for the banner, :122 for clearing on each new attempt) rather than invented, so the app has one
  // way of showing a recoverable error instead of two subtly different ones.
  const [error, setError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // F-235 Slice B: real T&C acceptance, gating both pay buttons below. termsAccepted only
  // flips true once POST /bookings/:id/terms actually succeeds -- the checkbox itself is not
  // the gate, the server write is (see services/slot-engine/src/index.ts's /terms route and
  // services/payment/src/index.ts's createIntentHandler enforcement).
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [acceptingTerms, setAcceptingTerms] = useState(false);
  const [termsError, setTermsError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingId) return;

    const loadBooking = async () => {
      try {
        setLoading(true);
        // F-235 Slice B: intent creation moved out of this effect -- createIntentHandler now
        // rejects with TERMS_NOT_ACCEPTED until the guest checks the box below, and calling it
        // unconditionally on mount (as this used to) meant every booking hit that rejection
        // before the guest ever saw the checkbox, since it fired before any interaction was
        // possible. Real evidence: caught live via the browser during this slice's own
        // verification -- the pay screen showed "Couldn't load booking details" / "Court terms
        // must be accepted before payment" immediately on every booking, not on the account of
        // the terms flow being tested. Intent creation now happens in handleTermsCheckbox below,
        // once acceptance has actually been recorded server-side.
        const bookingRes = await apiRequest<any>(`/slot-engine/bookings/${bookingId}`, {
          token: accessToken,
        });
        // F-308: a page refresh, bookmarked/shared URL, or another tab can land here for a
        // booking already CONFIRMED (paid). Redirect straight to Confirmation instead of
        // rendering the stale Pay UI -- the history-replace fix above only covers the
        // back-swipe case, not a fresh mount on this URL.
        const redirect = resolveConfirmedRedirect(bookingId, bookingRes.status);
        if (redirect) {
          navigate(redirect.to, redirect.options);
          return;
        }
        setBooking(bookingRes);
      } catch (err: any) {
        setError(err.message || 'Failed to initialize payment process.');
      } finally {
        setLoading(false);
      }
    };

    loadBooking();
  }, [bookingId, accessToken]);

  // F-234: separate effect from initPayment, same reasoning as BookingConfirmation.tsx:70-72 —
  // must run once `booking.branchId` is known rather than on every payment-init call, and a
  // failure here should leave the time rendered in UTC (formatBranchTime's own fallback) rather
  // than block payment.
  useEffect(() => {
    const branchId = booking?.branchId;
    if (!branchId || branchAbout) return;

    let isMounted = true;
    apiRequest<any>(`/tenant/branches/${branchId}/about`, { token: accessToken })
      .then((res) => { if (isMounted && res) setBranchAbout(res); })
      .catch(() => { /* leave branchAbout null — formatBranchTime falls back to UTC */ });

    return () => { isMounted = false; };
  }, [booking?.branchId, branchAbout, accessToken]);

  // F-307 (26 Sep 2026, Bala-approved): the visible checkbox is gone -- consent is now implicit
  // in pressing Pay, per the pasted decision content. The server-side consent record is
  // preserved unchanged: this still calls POST /bookings/:id/terms (same TERMS_VERSION) before
  // creating the payment intent, same two-call order createIntentHandler's TERMS_NOT_ACCEPTED
  // check already enforces -- only the trigger moved from a checkbox onChange to the Pay button
  // itself (see handlePayPress/handleMockPayment below). Returns the created intent (or the
  // already-created one) so callers don't read `intent` state before React has committed it.
  const ensureTermsAndIntent = async (): Promise<any | null> => {
    if (termsAccepted && intent) return intent;

    try {
      setAcceptingTerms(true);
      setTermsError(null);
      await apiRequest(`/slot-engine/bookings/${bookingId}/terms`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ termsVersion: TERMS_VERSION }),
      });

      const intentRes = await apiRequest<any>('/payment/intents', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ bookingId }),
      });
      setIntent(intentRes);
      setTermsAccepted(true);
      return intentRes;
    } catch (err: any) {
      setTermsError(err.message || 'Could not record terms acceptance. Please try again.');
      setTermsAccepted(false);
      return null;
    } finally {
      setAcceptingTerms(false);
    }
  };

  const handleMockPayment = async () => {
    // F-307: dev-only path gets the same implicit-consent sequencing as the real Razorpay button
    // below, so it keeps recording a real terms-acceptance row before simulate-capture runs.
    const ok = await ensureTermsAndIntent();
    if (!ok) return;

    try {
      setPaying(true);
      setError(null);
      setPaymentError(null);

      // Call secure server-side webhook simulation endpoint
      await apiRequest('/payment/payments/test/simulate-capture', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ bookingId }),
      });

      // Optimistic redirect to confirmation screen
      // F-308: replace, not push -- a back-swipe from Confirmation must not land back on this
      // now-stale, already-paid Pay screen.
      navigate(`/bookings/${bookingId}/confirmation`, { replace: true });
    } catch (err: any) {
      setPaymentError(err.message || 'Simulation payment capture failed.');
    } finally {
      setPaying(false);
    }
  };

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if ((window as any).Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  // F-307: accepts the just-created intent directly rather than only reading `intent` state --
  // handlePayPress calls this immediately after ensureTermsAndIntent resolves, before React has
  // necessarily committed that setIntent() call.
  const handleRazorpayCheckout = async (activeIntent?: any) => {
    const resolvedIntent = activeIntent ?? intent;
    if (!resolvedIntent || !booking) return;
    setPaying(true);
    // F-163: clearing on each new attempt is the half CourtBooking has (:122) and this screen did
    // not. Without it a banner from a previous failed attempt would still be on screen during the
    // retry that succeeds.
    setPaymentError(null);

    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded) {
      setPaymentError('Failed to load Razorpay SDK. Please check your internet connection.');
      setPaying(false);
      return;
    }

    try {
      // 1. Call create-order backend API to create a real Razorpay Order
      const orderRes = await apiRequest<any>('/payment/create-order', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          bookingId,
          amount: resolvedIntent.amount,
          currency: 'INR',
          receipt: bookingId,
        }),
      });

      const orderId = orderRes.order_id;
      const razorpayKey = import.meta.env.VITE_RAZORPAY_KEY_ID || import.meta.env.VITE_RAZORPAY_KEY;
      if (!razorpayKey) {
        setError('Razorpay key is not configured. Please contact support.');
        setPaying(false);
        return;
      }

      // 2. Open standard checkout overlay with order_id
      const options = {
        key: razorpayKey,
        amount: orderRes.amount,
        currency: orderRes.currency,
        // F-192 Slice E: the checkout overlay's merchant name + theme were hardcoded
        // ('Badminton Hub' / '#e11d48') -- the one place the payment sheet left the tenant's
        // brand. Both now come from the resolved tenant. themeColor is the exact hex the tenant
        // configured; the getComputedStyle fallback covers the (unreachable -- TenantProvider
        // blocks children until resolved) missing-tenant case.
        name: tenant?.appName || tenant?.name || 'Court Booking',
        description: 'Court Booking Payment',
        order_id: orderId,
        handler: async function (response: any) {
          try {
            setPaying(true);
            // 3. Send all three validation fields to verify endpoint
            await apiRequest('/payment/verify-payment', {
              method: 'POST',
              token: accessToken,
              body: JSON.stringify({
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });

            // Navigate to confirmation page
            // F-308: replace, not push -- see the mock-payment path above for why.
            navigate(`/bookings/${bookingId}/confirmation`, { replace: true });
          } catch (err: any) {
            // F-165, deliberately UNCHANGED here. This fires when our own verify call fails, by
            // which point Razorpay's checkout has already closed and the payment may well have
            // been captured by the webhook regardless — DECISION-006 makes those two paths
            // independent. So this message can be shown for a payment that actually succeeded.
            // Whether it should instead route to the confirmation screen and let its poll resolve
            // the truth is a real behaviour change, unreported and unproven, so it is left exactly
            // as it was rather than riding along with F-163.
            setError(err.message || 'Signature verification failed.');
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: function () {
            setPaying(false);
            console.log('Payment modal dismissed by user');
          }
        },
        ...buildRazorpayPrefill(user),
        theme: {
          color:
            tenant?.themeColor ||
            getComputedStyle(document.documentElement).getPropertyValue('--brand-primary').trim() ||
            '#e11d48',
        },
        // 26 Sep 2026 feedback round: UPI shown first, everything else collapsed under it --
        // reorders within Razorpay's existing one-overlay checkout, does not reintroduce a
        // second button (F-190 Slice 3 kept this to one real button, still true here).
        //
        // Real bug found and fixed via a live device report (the "Payment Options" screen
        // showed Cards/Netbanking/Wallet under the "Other payment methods" custom name --
        // proving config.display WAS being read -- but no UPI block at all, not even under
        // defaults): the original instrument was a bare `{ method: 'upi' }`, which has no
        // `flows` and Razorpay silently drops a block that resolves to nothing. Razorpay's
        // own documented UPI instrument shape requires `flows` explicitly -- "intent" is the
        // specific flow that shows tappable app icons (GPay/PhonePe/etc.), which is what was
        // actually missing ("no UPI intent prompt"). That first fix also added an `apps`
        // whitelist, which a real Codacy catch flagged as the actual remaining problem: it
        // silently excluded any UPI app not on the list (Amazon Pay, CRED, bank apps, etc.).
        // `apps` is now deliberately omitted -- Razorpay auto-detects installed apps for the
        // intent flow when it's left out.
        config: {
          display: {
            blocks: {
              upi: {
                name: 'Pay via UPI',
                instruments: [
                  { method: 'upi', flows: ['intent', 'collect', 'qr'] },
                ],
              },
              other: { name: 'Other payment methods', instruments: [{ method: 'card' }, { method: 'netbanking' }, { method: 'wallet' }] },
            },
            sequence: ['block.upi', 'block.other'],
            preferences: { show_default_blocks: false },
          },
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.on('payment.failed', function (resp: any) {
        // F-163: this is the event that caused the reported flicker. Razorpay emits it for a failed
        // ATTEMPT and leaves its checkout open so the customer can pick another method, so it must
        // never take over the page. It is recoverable by definition.
        setPaymentError(resp.error?.description || 'Payment failed. Please try again.');
        setPaying(false);
      });
      rzp.open();
    } catch (err: any) {
      // Recoverable: the order call failed, the customer can press pay again.
      setPaymentError(err.message || 'Failed to create payment order.');
      setPaying(false);
    }
  };

  // F-307: the real Pay button's onClick -- records terms acceptance + creates the payment
  // intent first (same server calls the old checkbox triggered), then opens Razorpay with that
  // intent passed directly, not read back from state.
  const handlePayPress = async () => {
    const activeIntent = await ensureTermsAndIntent();
    if (!activeIntent) return;
    await handleRazorpayCheckout(activeIntent);
  };

  const offlineMode = tenant?.paymentMode === 'OFFLINE';

  // Pay-at-venue: only the terms are recorded (same server call and TERMS_VERSION as the online
  // flow); no payment intent is created. The booking is already HELD with its deadline.
  const handleHoldPress = async () => {
    try {
      setAcceptingTerms(true);
      setTermsError(null);
      await apiRequest(`/slot-engine/bookings/${bookingId}/terms`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ termsVersion: TERMS_VERSION }),
      });
      setVenueHeld(true);
    } catch (err: any) {
      setTermsError(err.message || 'Could not hold your slot. Please try again.');
    } finally {
      setAcceptingTerms(false);
    }
  };

  if (loading) {
    return <LoadingState variant="full" label="Securing payment gateway…" />;
  }

  if (error || !booking) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] p-4 gap-3 text-center" style={{ background: 'var(--color-bg)' }}>
        <span
          className="flex items-center justify-center"
          style={{ width: '48px', height: '48px', borderRadius: '999px', background: 'var(--color-neutral-200)', color: 'var(--color-neutral-600)' }}
        >
          <MapPin className="h-6 w-6" />
        </span>
        <h3 style={{ fontFamily: 'var(--font-heading)', fontWeight: 400, fontSize: '19px', color: 'var(--color-text)' }}>
          Couldn&rsquo;t load booking details
        </h3>
        <p style={{ fontFamily: 'var(--font-body-organic)', fontSize: '12.5px', lineHeight: 1.55, color: 'var(--color-neutral-600)', maxWidth: '260px' }}>
          {error}
        </p>
        <button
          onClick={() => navigate('/bookings/my')}
          style={{
            marginTop: '4px',
            minHeight: '44px',
            padding: '0 20px',
            background: 'var(--color-neutral-100)',
            border: '1px solid var(--color-neutral-300)',
            borderRadius: '14px',
            fontFamily: 'var(--font-body-organic)',
            fontSize: '13px',
            fontWeight: 700,
            color: 'var(--color-text)',
          }}
        >
          View bookings
        </button>
      </div>
    );
  }

  const isDev = import.meta.env.DEV;
  const payAmount = Number(intent?.amount ? intent.amount / 100 : booking.price);

  return (
    // text-ink here is the F-190 Slice 3 wrapper default; every text element below sets its own
    // colour, so this inherited base is inert -- kept as-is so the Slice 3-migrated summary card /
    // YOUR NUMBER / pay button stay byte-identical.
    <div className="flex-1 w-full mx-auto text-ink" style={{ maxWidth: '480px' }}>
      {/* F-235 Slice F: header rebuilt against the real "4. Payment + Confirmation" mockup
          artboard's Payment half (canvas: https://claude.ai/artifact/4DapjUsKWiVahKfS8cCm8y) --
          a plain back-chevron + "Review & Pay" title, replacing the F-192 Slice E pill button.
          navigate(-1) is unchanged browser-back semantics. The shared Layout band (Slice B)
          still carries the wordmark + account control above this. */}
      <div className="px-5 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Back"
            className="flex items-center justify-center transition-colors"
            style={{
              width: '36px',
              height: '36px',
              background: 'var(--color-neutral-200)',
              border: '1px solid var(--color-neutral-300)',
              borderRadius: '999px',
              color: 'var(--color-text)',
              flexShrink: 0,
            }}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h1 style={{ fontFamily: 'var(--font-heading)', fontWeight: 400, fontSize: '20px', color: 'var(--color-text)' }}>
            Review &amp; Pay
          </h1>
        </div>

        {/* Booking Summary */}
        <div style={{ background: 'var(--color-neutral-100)', border: '1px solid var(--color-neutral-300)', borderRadius: '16px', overflow: 'hidden' }}>
          <div className="p-4" style={{ borderBottom: '1px solid var(--color-neutral-200)' }}>
            {/* F-037: this showed `booking.id.slice(0, 8)` under the label "Booking ID" — a
                truncated raw UUID, meaningless to the customer AND incomplete to quote back.
                Display only — booking.id is unchanged in the URL and in every API call below. */}
            <div className="text-[15px] font-bold" style={{ color: 'var(--color-text)' }}>
              {formatBookingReference(booking.id)}
            </div>
            <div className="text-[12.5px]" style={{ color: 'var(--color-neutral-700)' }}>
              {formatBranchTime(booking.window?.startTime, branchAbout?.timezone, { weekday: 'long', month: 'long', day: 'numeric' })} &middot;{' '}
              {formatBranchTime(booking.window?.startTime, branchAbout?.timezone, { hour: '2-digit', minute: '2-digit' })} -{' '}
              {formatBranchTime(booking.window?.endTime, branchAbout?.timezone, { hour: '2-digit', minute: '2-digit' })}
            </div>
            {/* F-187: this is the screen shown immediately before payment, right after the
                duration stepper — showing only the first hour here next to a price that already
                correctly sums every hour (F-183's resolvedPrice) would read as being charged
                double for a single hour, worse than the same gap on the confirmation screen since
                it sits directly on the pay decision. Court row deliberately skipped -- F-189's own
                decision on courtSlotIndex display, not this slice's. */}
            {Array.isArray(booking.childBookings) && booking.childBookings.length > 0 && (
              <div id="pay-additional-windows" className="text-[12.5px]" style={{ color: 'var(--color-neutral-700)' }}>
                {formatWindowRangesLabel(booking.childBookings, branchAbout?.timezone)}
              </div>
            )}
          </div>
          {/* 26 Sep 2026 feedback round, real bug fix: `resourcePool.capacity` is real seed data,
              but it means the number of COURTS in the pool (JBC's real pool has 4 courts,
              "resources": ["Court 1".."Court 4"]), not players-per-court -- the prior batch
              mislabeled it. No per-pool max-players field exists anywhere in the schema (only
              minOccupancy, a minimum), so this is static copy, same real "6" confirmed for
              BranchBooking.tsx's own "Up to 6 players per court" line, not data-driven. */}
          <div className="flex justify-between items-center px-4 py-3" style={{ borderBottom: '1px solid var(--color-neutral-200)' }}>
            <span className="text-[13.5px]" style={{ color: 'var(--color-neutral-700)' }}>Court Capacity</span>
            <span className="text-[13.5px] font-bold" style={{ color: 'var(--color-text)' }}>
              6 Players Allowed
            </span>
          </div>
          <div className="flex justify-between items-center px-4 py-3">
            <span className="text-[13.5px] font-bold" style={{ color: 'var(--color-neutral-700)' }}>Amount to Pay</span>
            <span className="text-xl font-extrabold font-mono" style={{ color: 'var(--color-accent-700)' }} id="pay-amount-display">
              ₹{Number(booking.price)}
            </span>
          </div>
        </div>

        {/* 26 Sep 2026 feedback round: moved here from BranchBooking.tsx's Slot & Time Selection
            screen, per Bala's call -- the cancellation policy reads more naturally right before
            payment than one screen earlier. booking.window.resourcePool.bookingRules is a new,
            additive-only backend include (GET /bookings/:id) added for exactly this. */}
        {(() => {
          const rule = booking.window?.resourcePool?.bookingRules?.[0];
          if (!rule || (rule.maxDailyBookingsPerGuest == null && !rule.cancellationPolicyJson)) return null;
          const policy = rule.cancellationPolicyJson;
          const policyLines: string[] =
            policy && policy.type === 'tiered' && Array.isArray(policy.tiers)
              ? [...policy.tiers]
                  .sort((a: any, b: any) => b.min_hours_before_slot - a.min_hours_before_slot)
                  .map((tier: any) =>
                    tier.min_hours_before_slot > 0
                      ? `${tier.refund_percent}% refund if cancelled ${tier.min_hours_before_slot}h+ before the slot`
                      : `${tier.refund_percent}% refund after that`,
                  )
              : [];
          return (
            <div className="text-[11.5px] rounded-2xl p-4 space-y-1" style={{ background: 'var(--color-neutral-100)', color: 'var(--color-neutral-700)' }}>
              <p>
                Up to <span className="font-bold" style={{ color: 'var(--color-text)' }}>{rule.maxDailyBookingsPerGuest ?? 3}</span> booking(s) per day per guest.
              </p>
              {policyLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          );
        })()}

        {/* F-190 Slice 3: "YOUR NUMBER" -- real data, zero new fetch. useAuth().user.phone is the
            JWT's own phone claim, already decoded into AuthContext -- real, already-available, no
            new request. F-309: this same user.phone is now also what Razorpay's prefill.contact
            uses below (locked read-only there) -- booking.phone, which that field used to
            reference, was confirmed dead: Booking has no phone column and GET /bookings/:id never
            joins one in, so it always silently resolved to undefined. "Verified" is accurate, not
            decorative -- but as of F-235 Slice D, not for the reason originally written here:
            main.tsx's ProtectedRoute no longer gates on phone presence at all (a fresh Google
            signup with no phone reaches every route, including this one). Phone presence AND
            verification by the time this screen is reached are instead guaranteed by
            BranchBooking.tsx's handleReserve, which blocks on `!user.isPhoneVerified` and routes
            through VerifyPhoneDialog before ever calling POST /slot-engine/bookings -- the booking
            this screen pays for cannot exist yet without that gate having already passed. */}
        {user?.phone && (
          <div className="flex flex-col gap-2">
            <div style={{ fontFamily: 'var(--font-body-organic)', fontSize: '11px', fontWeight: 600, letterSpacing: '0.09em', color: 'var(--color-neutral-700)' }}>
              YOUR NUMBER
            </div>
            <div
              className="flex items-center gap-2.5 px-4"
              style={{ border: '1px solid var(--color-neutral-300)', background: 'var(--color-neutral-100)', borderRadius: '14px', minHeight: '52px' }}
            >
              <span className="text-[14px] font-bold" style={{ color: 'var(--color-text)' }}>{user.phone}</span>
              {/* 26 Sep 2026 UI-polish batch: wired to the real user.isPhoneVerified claim
                  (already decoded onto AuthContext's user, see lib/auth.ts) instead of rendering
                  unconditionally whenever user.phone is truthy -- no new fetch needed. */}
              {user.isPhoneVerified && (
                <span
                  className="ml-auto text-[11px] font-bold px-2.5 py-1 rounded-full"
                  style={{ color: 'var(--color-accent-800)', background: 'var(--color-accent-200)' }}
                >
                  Verified
                </span>
              )}
            </div>
            {/* Generic, non-numeric -- not the wireframe's hardcoded "Free cancellation until 3:00
                PM today". The real tiered policy was already shown one screen earlier on
                CourtBooking.tsx; re-fetching pool/BookingRule here for a value the guest just saw
                seconds ago isn't worth a new fetch for this slice. */}
            <p className="text-[11.5px]" style={{ color: 'var(--color-neutral-700)' }}>
              Your booking confirmation and cancellation link go to this number.
            </p>
          </div>
        )}

        {/* F-307 (26 Sep 2026, Bala-approved): explicit checkbox removed -- consent is now
            implicit in pressing Pay (ensureTermsAndIntent/handlePayPress above). Chief review
            required the full clause set (shoes, food AND drinks, the liability waiver, venue
            name) to carry over verbatim in substance, just restructured into a passive sentence
            -- not shortened. TERMS_VERSION bumped in constants/terms.ts since this wording
            change is exactly what that file's own comment says to bump for. */}
        <div
          className="p-4"
          style={{ background: 'var(--color-accent-100)', border: '1px solid var(--color-accent-300)', borderRadius: '16px' }}
          id="terms-disclaimer-block"
        >
          <p className="text-[12px] leading-relaxed" style={{ color: 'var(--color-neutral-700)' }}>
            By continuing, you agree to {branchAbout?.name || 'this venue'}&rsquo;s court rules for
            this booking &mdash; non-marking shoes, no food or drinks on court, and no liability
            for injuries sustained during play.
          </p>
          {termsError && (
            <div className="flex items-start space-x-2 text-xs pt-2" style={{ color: 'var(--color-destructive)' }} id="terms-error-banner">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{termsError}</span>
            </div>
          )}
        </div>

        {offlineMode && (() => {
          const hold = describeHold(booking.heldUntil, booking.window?.startTime);
          const deadline = booking.heldUntil
            ? formatBranchTime(booking.heldUntil, branchAbout?.timezone, { hour: '2-digit', minute: '2-digit' })
            : '';
          return (
            <div
              id="pay-at-venue-panel"
              className="p-4 space-y-2"
              style={{ background: 'var(--color-neutral-100)', border: '1px solid var(--color-neutral-300)', borderRadius: '16px', fontFamily: 'var(--font-body-organic)' }}
            >
              <div className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>
                {venueHeld ? 'Your slot is held' : 'Pay at the venue'}
              </div>
              <p className="text-xs" style={{ color: 'var(--color-neutral-600)', lineHeight: 1.55 }}>
                {venueHeld ? `Pay ₹${payAmount} at the venue to confirm. ` : `Hold this slot now and pay ₹${payAmount} at the venue. `}
                {hold.kind === 'until_start'
                  ? 'The hold lasts until the slot starts.'
                  : hold.kind === 'minutes'
                    ? `Pay within ${hold.minutes} minutes${deadline ? ` (by ${deadline})` : ''} or the slot is released.`
                    : ''}
              </p>
              {termsError && <p className="text-xs" style={{ color: 'var(--color-destructive)' }} id="venue-hold-error">{termsError}</p>}
              <button
                type="button"
                onClick={() => setVenueCancelOpen(true)}
                className="text-xs underline"
                style={{ color: 'var(--color-neutral-600)' }}
                id="venue-cancel-btn"
              >
                Cancel this booking
              </button>
            </div>
          );
        })()}

        {/* Payment methods -- dev-only simulate button has no mockup equivalent (mockup shows one
            sticky Pay button only), kept per this project's governing principle: real V1
            functionality with no mockup equivalent is fitted in, never dropped. Not part of the
            sticky footer below since it's a secondary, dev-only path. */}
        <div className="space-y-3">
          {isDev && !offlineMode && (
            <button
              onClick={handleMockPayment}
              disabled={paying || acceptingTerms}
              className="w-full p-4 flex items-center justify-between text-left transition-colors"
              style={{
                background: 'var(--color-accent-100)',
                border: '1px solid var(--color-accent-300)',
                borderRadius: '16px',
                fontFamily: 'var(--font-body-organic)',
              }}
              id="simulate-success-pay-btn"
            >
              <div className="flex items-center space-x-3">
                <div
                  className="h-10 w-10 rounded-xl flex items-center justify-center"
                  style={{ background: 'var(--color-accent-200)', color: 'var(--color-accent-800)' }}
                >
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>Simulate payment (dev)</div>
                  <div className="text-[10px]" style={{ color: 'var(--color-neutral-600)' }}>Triggers the server-side signature webhook</div>
                </div>
              </div>
              {paying ? (
                <LoadingState variant="inline" />
              ) : (
                <span
                  className="text-xs px-2 py-0.5 rounded font-mono font-bold"
                  style={{ background: 'var(--color-accent-300)', color: 'var(--color-accent-800)' }}
                >
                  Local
                </span>
              )}
            </button>
          )}

          {/* F-163: recoverable failures render here, beside the payment methods that can be
              retried, instead of replacing the page. Markup matches CourtBooking.tsx's bookingError
              banner so the app shows a recoverable error one way rather than two. */}
          {paymentError && (
            <div
              className="p-3 flex items-start space-x-2 text-xs"
              style={{
                background: 'var(--color-neutral-100)',
                border: '1px solid var(--color-neutral-300)',
                borderRadius: '14px',
                color: 'var(--color-destructive)',
              }}
              id="payment-error-banner"
            >
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{paymentError}</span>
            </div>
          )}
        </div>
      </div>

      {/* 26 Sep 2026 feedback round: the separate "TOTAL ₹N" block removed per Bala's call --
          the Pay button itself already shows the amount, so showing it twice was redundant.
          F-190 Slice 3: one real button, not two -- UPI needs no separate button, Razorpay's
          Standard Checkout already surfaces it as a selectable method inside the one overlay;
          this batch adds a config.display block (below) so UPI shows first, not a second
          button. handleRazorpayCheckout's own order-creation/verify/navigate flow is unchanged.
          #pay-amount-display (in the summary card above) still shows the real amount once. */}
      <div
        className="fixed inset-x-0 bottom-0 z-20 px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] flex items-center gap-4
          sm:static sm:px-0 sm:pt-0 sm:pb-6"
        style={{ background: 'var(--color-neutral-100)', borderTop: '1px solid var(--color-neutral-300)' }}
      >
        {offlineMode ? (
          venueHeld ? (
            <button
              onClick={() => navigate('/bookings/my')}
              className="flex-1 min-h-[54px] rounded-xl font-bold text-[15px]"
              style={{ background: 'var(--color-accent-700)', color: 'var(--slot-selected-label)', border: 'none' }}
              id="venue-view-bookings-btn"
            >
              View my bookings
            </button>
          ) : (
            <button
              onClick={handleHoldPress}
              disabled={acceptingTerms}
              className="flex-1 min-h-[54px] rounded-xl font-bold text-[15px] flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: 'var(--color-accent-700)', color: 'var(--slot-selected-label)', border: 'none' }}
              id="venue-hold-btn"
            >
              {acceptingTerms ? <LoadingState variant="inline" /> : <span>Hold my slot · pay ₹{payAmount} at the venue</span>}
            </button>
          )
        ) : (
        <button
          onClick={handlePayPress}
          disabled={paying || acceptingTerms}
          className="flex-1 min-h-[54px] rounded-xl font-bold text-[15px] flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: 'var(--color-accent-700)', color: 'var(--slot-selected-label)', border: 'none' }}
          id="real-razorpay-btn"
        >
          {paying || acceptingTerms ? (
            <LoadingState variant="inline" />
          ) : (
            <>
              <span aria-hidden="true">🔒</span>
              <span>Pay ₹{payAmount}</span>
            </>
          )}
        </button>
        )}
      </div>
      <div className="sm:hidden" style={{ height: '90px' }} />
      {venueCancelOpen && (
        <CancelBookingModal
          bookingId={bookingId as string}
          booking={booking}
          branchAbout={branchAbout}
          onClose={() => {
            setVenueCancelOpen(false);
            if (venueCancelled) navigate('/bookings/my', { replace: true });
          }}
          onSuccess={() => setVenueCancelled(true)}
        />
      )}
    </div>
  );
}
