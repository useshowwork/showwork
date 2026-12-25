-- Preserve verified recurring subscription identity.
ALTER TABLE "PaymentRecord"
ADD COLUMN "paystackSubscriptionCode" TEXT;

CREATE INDEX "PaymentRecord_creatorId_paystackSubscriptionCode_idx"
ON "PaymentRecord" ("creatorId", "paystackSubscriptionCode");

ALTER TABLE "PaymentRecord"
ADD COLUMN "verifiedPaidUntil" TIMESTAMP(3);
