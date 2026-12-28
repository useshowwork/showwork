import { db } from "@/lib/db";

export const expiredDelivery = {
  subscriptionActive: false, subscriptionTier: "FREE",
  subscriptionEndsAt: null, subscriptionRenewsAt: null,
  paystackSubscriptionCode: null, paystackEmailToken: null,
} as const;

export const expiredWorkspace = {
  contentWorkspaceBillingStatus: "PENDING_SETUP",
  contentWorkspaceSubscriptionEndsAt: null,
  contentWorkspaceSubscriptionRenewsAt: null,
  contentWorkspacePaystackSubscriptionCode: null,
  contentWorkspacePaystackEmailToken: null,
  contentWorkspaceWentOfflineAt: null,
  contentWorkspacePendingSubscriptionRef: null,
} as const;

export async function expireSubscriptions(id?: string, now = new Date()) {
  const owner = id ? { id } : {};
  await db.creator.updateMany({
    where: { ...owner, subscriptionEndsAt: { lte: now } },
    data: expiredDelivery,
  });
  await db.creator.updateMany({
    where: { ...owner, contentWorkspaceSubscriptionEndsAt: { lte: now } },
    data: expiredWorkspace,
  });
}
