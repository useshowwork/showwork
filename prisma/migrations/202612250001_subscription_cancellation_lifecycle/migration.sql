-- Separate recurring cancellation from paid access expiry.
ALTER TABLE "Creator"
    ADD COLUMN "subscriptionCancelledAt" TIMESTAMP(3),
    ADD COLUMN "subscriptionPaidUntil" TIMESTAMP(3),
    ADD COLUMN "contentWorkspaceCancelledAt" TIMESTAMP(3),
    ADD COLUMN "contentWorkspacePaidUntil" TIMESTAMP(3);
