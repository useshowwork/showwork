export function resolveCancelledSubscription(
  previouslyEntitled: boolean,
  verifiedPaidUntil: Date | null,
  now: Date = new Date(),
) {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Invalid cancellation timestamp");
  }

  const paidUntil =
    verifiedPaidUntil &&
    Number.isFinite(verifiedPaidUntil.getTime())
      ? verifiedPaidUntil
      : null;

  return {
    cancelledAt: now,
    paidUntil,
    renewalDisabled: true,
    retainAccess:
      previouslyEntitled &&
      (paidUntil === null || paidUntil.getTime() > now.getTime()),
    reconciliationRequired: paidUntil === null,
  };
}
