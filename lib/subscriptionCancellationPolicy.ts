/**
 * Recurring billing and paid access are independent.
 * paidUntil must come from verified payment evidence,
 * never an assumed billing interval.
 */

export type CancellationLifecycle = {
  cancelledAt: Date | null;
  paidUntil: Date | null;
};

export function cancellationAccessState(
  lifecycle: CancellationLifecycle,
  now: Date = new Date()
): "NOT_CANCELLED" | "PAID_REMAINDER" | "EXPIRED" | "REVIEW_REQUIRED" {
  if (!lifecycle.cancelledAt) {
    return "NOT_CANCELLED";
  }

  if (
    !Number.isFinite(lifecycle.cancelledAt.getTime()) ||
    !Number.isFinite(now.getTime()) ||
    lifecycle.cancelledAt.getTime() > now.getTime()
  ) {
    return "REVIEW_REQUIRED";
  }

  if (
    !lifecycle.paidUntil ||
    !Number.isFinite(lifecycle.paidUntil.getTime())
  ) {
    return "REVIEW_REQUIRED";
  }

  return lifecycle.paidUntil.getTime() > now.getTime()
    ? "PAID_REMAINDER"
    : "EXPIRED";
}

export function retainsPaidSubscriptionAccess(
  previouslyEntitled: boolean,
  lifecycle: CancellationLifecycle,
  now: Date = new Date()
): boolean {
  if (!previouslyEntitled) return false;

  const state = cancellationAccessState(lifecycle, now);

  return state === "NOT_CANCELLED" ||
    state === "PAID_REMAINDER";
}
