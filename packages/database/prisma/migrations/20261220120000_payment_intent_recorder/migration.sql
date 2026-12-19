-- Step 2 (pay-at-venue): record who took an offline payment, when, and by which method.
-- Additive and nullable; no backfill. Safe to roll back by reverting the code (columns may stay).
ALTER TABLE "PaymentIntent" ADD COLUMN "recordedByUserId" TEXT,
ADD COLUMN "recordedAt" TIMESTAMP(3),
ADD COLUMN "method" TEXT;
