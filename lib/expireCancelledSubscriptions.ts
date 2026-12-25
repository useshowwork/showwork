import { db } from "@/lib/db";

export async function expireCancelledSubscriptions(
  now: Date = new Date()
) {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Invalid subscription expiry timestamp");
  }

  return db.$transaction(async (tx) => {
    const workspace = await tx.creator.updateMany({
      where: {
        contentWorkspaceCancelledAt: { lte: now },
        contentWorkspacePaidUntil: { lte: now },
        contentWorkspaceBillingStatus: "ACTIVE",
      },
      data: {
        contentWorkspaceBillingStatus: "PENDING_SETUP",
        contentWorkspaceSubscriptionRenewsAt: null,
      },
    });

    const delivery = await tx.creator.updateMany({
      where: {
        subscriptionCancelledAt: { lte: now },
        subscriptionPaidUntil: { lte: now },
        subscriptionActive: true,
      },
      data: {
        subscriptionActive: false,
        subscriptionTier: "FREE",
        subscriptionRenewsAt: null,
      },
    });

    return {
      workspaceExpired: workspace.count,
      deliveryExpired: delivery.count,
    };
  });
}
