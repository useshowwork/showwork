import { expiredWorkspace } from "@/lib/subscriptionExpiry";
import { publishingIntegrationInstalled, invokePublishingEntrypoint, assertLegacyPublishingAllowed, nativePolicyExecutionAllowed } from "@/lib/publishing/applicationBoundary";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { db } from "@/lib/db";
import { confirmRecurringCancellation, resumeRecurringSubscription } from "@/lib/paystack";

// Workspace and Engage share one recurring subscription.
export async function POST(req: NextRequest) {
  /* canonical-integration-boundary */ if (publishingIntegrationInstalled()) { if (!nativePolicyExecutionAllowed("app/api/calendars/cancel-subscription/route.ts#POST@16")) { return await invokePublishingEntrypoint<never>("app/api/calendars/cancel-subscription/route.ts#POST@16",Array.from(arguments)); } } /* end-canonical-integration-boundary */

  const session = await getCurrentCreator();

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const creator = await db.creator.findUnique({
    where: {
      id: session.id,
    },
    select: {
      id: true,

      contentWorkspaceBillingStatus: true,
      contentWorkspacePaystackSubscriptionCode: true,
      contentWorkspaceSubscriptionEndsAt: true,
      contentWorkspaceSubscriptionRenewsAt: true,
      contentWorkspacePaystackCustomerCode: true,
    },
  });

  if (!creator) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  if (
    creator.contentWorkspaceBillingStatus !== "ACTIVE" &&
    creator.contentWorkspaceBillingStatus !== "OFFLINE" &&
    !creator.contentWorkspacePaystackSubscriptionCode
  ) {
    return NextResponse.json(
      {
        error:
          "You don't have an active Marketing Workspace subscription to cancel",
      },
      { status: 400 }
    );
  }

  if (
    !creator.contentWorkspacePaystackSubscriptionCode
  ) {
    return NextResponse.json(
      {
        error:
          "We could not verify your recurring subscription details. Cancellation has not been confirmed. Please contact Showwork support.",
        code: "SUBSCRIPTION_RECONCILIATION_REQUIRED",
      },
      { status: 409 }
    );
  }

  const resume = req && new URL(req.url).searchParams.get("action") === "resume";
  const code = creator.contentWorkspacePaystackSubscriptionCode;
  const customer = creator.contentWorkspacePaystackCustomerCode || "";
  const scheduled = creator.contentWorkspaceSubscriptionEndsAt;
  if (resume && (!scheduled || scheduled <= new Date())) {
    return NextResponse.json({ error: "This subscription cannot be resumed." }, { status: 409 });
  }

  try {
    const where = { id: creator.id, contentWorkspacePaystackSubscriptionCode: code, contentWorkspaceSubscriptionEndsAt: scheduled };
    if (resume) {
      const refund = await db.partnerAuditEvent.findFirst({
        where: { action: "RENEWAL_STOPPED_REFUND_RESERVED", detail: { path: ["subscriptionCode"], equals: code } },
        select: { id: true },
      });
      if (refund) return NextResponse.json({
        error: "Renewal is off for this refund. Contact support if you need help.",
      }, { status: 409 });
      await resumeRecurringSubscription(code, customer);
      await db.creator.update({
        where, data: { contentWorkspaceSubscriptionEndsAt: null },
      });
      return NextResponse.json({ ok: true });
    }

    const result = await confirmRecurringCancellation(code, customer,
      creator.contentWorkspaceBillingStatus === "ACTIVE" ? { renewsAt: creator.contentWorkspaceSubscriptionRenewsAt } : undefined);
    const endsAt = scheduled ?? result.endsAt;
    await db.creator.update({
      where,
      data: endsAt && endsAt > new Date()
        ? { contentWorkspaceSubscriptionEndsAt: endsAt, contentWorkspaceSubscriptionRenewsAt: endsAt }
        : expiredWorkspace,
    });
    return NextResponse.json({ ok: true, endsAt });
  } catch (error) {
    console.error("Subscription renewal change failed", error);
    return NextResponse.json({
      error: "We couldn’t confirm the change. Please retry or contact support.",
    }, { status: 502 });
  }
}
