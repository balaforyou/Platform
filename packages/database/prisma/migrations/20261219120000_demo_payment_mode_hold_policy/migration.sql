-- Demo pivot Step 1 (R1/R2): tenant payment mode and hold policy, plus Booking.releaseReason.
--
-- Purely additive, no backfill, no change to BookingStatus.
--   * Tenant.paymentMode  OFFLINE (default)  -- single source of truth for payment collection.
--   * Tenant.holdPolicy   MINUTES_30 (default) -- DELIBERATE behaviour change for every existing
--     tenant: guest holds move from 5 to 30 minutes (Chief ruling 19 Dec 2026; JBC is not live).
--   * Booking.releaseReason  nullable; set only by the held_booking_expiry job ('HOLD_EXPIRED').
--
-- Rollback: ALTER TABLE "Booking" DROP COLUMN "releaseReason";
--           ALTER TABLE "Tenant" DROP COLUMN "holdPolicy", DROP COLUMN "paymentMode";
--           DROP TYPE "HoldPolicy"; DROP TYPE "TenantPaymentMode";

CREATE TYPE "TenantPaymentMode" AS ENUM ('OFFLINE', 'ONLINE');

CREATE TYPE "HoldPolicy" AS ENUM ('MINUTES_30', 'UNTIL_SLOT_START');

ALTER TABLE "Tenant" ADD COLUMN     "paymentMode" "TenantPaymentMode" NOT NULL DEFAULT 'OFFLINE',
ADD COLUMN     "holdPolicy" "HoldPolicy" NOT NULL DEFAULT 'MINUTES_30';

ALTER TABLE "Booking" ADD COLUMN     "releaseReason" TEXT;
