import type { PaymentRecord, Prisma } from "@prisma/client";
import { expiredDelivery, expiredWorkspace } from "@/lib/subscriptionExpiry";

export async function endRefundedPlan(tx: Prisma.TransactionClient, payment: PaymentRecord) {
  const audit = await tx.partnerAuditEvent.findFirst({
    where: { targetId: payment.id, action: "RENEWAL_STOPPED_REFUND_RESERVED" },
    orderBy: { createdAt: "desc" },
  });
  const code = (audit?.detail as { subscriptionCode?: string } | null)?.subscriptionCode;
  if (!code) return;
  // Never revoke a replacement plan, even on a delayed refund event.
  const prefix = payment.type.replace(/(INITIAL|RENEWAL)$/, "");
  const newer = await tx.paymentRecord.findFirst({
    where: { creatorId: payment.creatorId, revenueStatus: "LIVE", portfolioId: payment.portfolioId,
      type: { in: [prefix + "INITIAL", prefix + "RENEWAL"] as PaymentRecord["type"][] },
      createdAt: { gte: payment.createdAt }, id: { not: payment.id } },
  });
  if (newer) return;
  const id = payment.creatorId;
  const matches = [{ equals: code }, { equals: null }];
  if (prefix === "SUBSCRIPTION_") {
    await tx.creator.updateMany({ where: { id, OR: matches.map(paystackSubscriptionCode => ({ paystackSubscriptionCode })) }, data: expiredDelivery });
  } else if (prefix === "CONTENT_WORKSPACE_SUBSCRIPTION_") {
    await tx.creator.updateMany({ where: { id, OR: matches.map(contentWorkspacePaystackSubscriptionCode => ({ contentWorkspacePaystackSubscriptionCode })) }, data: expiredWorkspace });
  } else if (prefix === "PORTFOLIO_SUBSCRIPTION_" && payment.portfolioId) {
    await tx.portfolio.updateMany({ where: { creatorId: id, id: payment.portfolioId, paystackSubscriptionCode: code },
      data: { billingStatus: "OFFLINE", wentOfflineAt: new Date(), subscriptionRenewsAt: null } });
  } else if (prefix === "CALENDAR_SUBSCRIPTION_") {
    await tx.creator.updateMany({ where: { id, calendarPaystackSubscriptionCode: code },
      data: { calendarBillingStatus: "PENDING_SETUP", calendarSubscriptionRenewsAt: null } });
  } else if (prefix === "AI_ASSISTANT_SUBSCRIPTION_") {
    await tx.creator.updateMany({ where: { id, aiAssistantPaystackSubscriptionCode: code },
      data: { aiAssistantBillingStatus: "PENDING_SETUP", aiAssistantSubscriptionRenewsAt: null } });
  }
}
