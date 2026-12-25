import { publishingIntegrationInstalled, invokePublishingEntrypoint, assertLegacyPublishingAllowed, nativePolicyExecutionAllowed } from "@/lib/publishing/applicationBoundary";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { db } from "@/lib/db";
import { ContentWorkspacePlan } from "@prisma/client";

async function requireAdmin() {
  const creator = await getCurrentCreator();

  if (!creator || !isAdminEmail(creator.email)) {
    return null;
  }

  return creator;
}

// PATCH — admin billing controls for the account that owns a
// marketing workspace. Marketing Workspace billing is account-level:
// one subscription covers every workspace owned by the creator.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  /* canonical-integration-boundary */ if (publishingIntegrationInstalled()) { if (!nativePolicyExecutionAllowed("app/api/admin/social-calendars/[id]/route.ts#PATCH@20")) { return await invokePublishingEntrypoint<never>("app/api/admin/social-calendars/[id]/route.ts#PATCH@20",Array.from(arguments)); } } /* end-canonical-integration-boundary */

  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const { id } = await params;

  // Find the marketing workspace and its owner.
  const calendar = await db.socialCalendar.findUnique({
    where: { id },
    select: {
      id: true,
      managerId: true,
      manager: {
        select: {
          id: true,
          contentWorkspacePlan: true,
          contentWorkspaceBillingStatus: true,
          contentWorkspaceBillingCycle: true,
          contentWorkspacePaystackCustomerCode: true,
          contentWorkspacePaystackSubscriptionCode: true,
          contentWorkspacePaystackEmailToken: true,
          contentWorkspaceSubscriptionRenewsAt: true,
          contentWorkspacePendingSubscriptionRef: true,
          contentWorkspaceTrialUsedAt: true,
          contentWorkspaceTrialEndsAt: true,
          contentWorkspaceWentOfflineAt: true,
        },
      },
    },
  });

  if (!calendar) {
    return NextResponse.json(
      { error: "Marketing workspace not found" },
      { status: 404 }
    );
  }

  const { action } = await req.json();

  // ─────────────────────────────────────────────
  // GRANT FREE MONTH
  // ─────────────────────────────────────────────
  //
  // Marketing Workspace billing lives on Creator, not SocialCalendar.
  // Granting a free month therefore gives the entire account
  // one month of Marketing Workspace access across all workspaces.
  //
  // AI Studio is included automatically because it is part of
  // the Marketing Workspace subscription.
  //
  if (action === "grant_free_month") {
    const now = new Date();

    const oneMonthFromNow = new Date(now);
    oneMonthFromNow.setMonth(oneMonthFromNow.getMonth() + 1);

    const plan: ContentWorkspacePlan =
      calendar.manager.contentWorkspacePlan ?? "CREATOR";

    const updated = await db.creator.update({
      where: {
        id: calendar.managerId,
      },
      data: {
        contentWorkspacePlan: plan,
        contentWorkspaceBillingStatus: "ACTIVE",
        contentWorkspaceSubscriptionRenewsAt: oneMonthFromNow,
        contentWorkspaceWentOfflineAt: null,
        contentWorkspaceTrialEndsAt: null,
        contentWorkspacePendingSubscriptionRef: null,
      },
      select: {
        id: true,
        contentWorkspacePlan: true,
        contentWorkspaceBillingStatus: true,
        contentWorkspaceBillingCycle: true,
        contentWorkspaceSubscriptionRenewsAt: true,
        contentWorkspaceTrialEndsAt: true,
      },
    });

    return NextResponse.json({
      creator: updated,
      message:
        "One free month granted for the account's Marketing Workspace access.",
    });
  }

  // ─────────────────────────────────────────────
  // RESET BILLING
  // ─────────────────────────────────────────────
  //
  // Completely resets the account's Marketing Workspace billing state.
  // This does NOT delete or modify any marketing workspaces, posts,
  // collaborators, AI history, documents, or other workspace data.
  //
  if (action === "reset_billing") {
    const updated = await db.creator.update({
      where: {
        id: calendar.managerId,
        AND: [
          { contentWorkspacePaystackSubscriptionCode: null },
          { contentWorkspacePendingSubscriptionRef: null },
        ],
      },
      data: {
        contentWorkspaceBillingStatus: "PENDING_SETUP",
        contentWorkspacePaystackCustomerCode: null,
        contentWorkspacePaystackSubscriptionCode: null,
        contentWorkspacePaystackEmailToken: null,
        contentWorkspaceSubscriptionRenewsAt: null,
        contentWorkspacePendingSubscriptionRef: null,
        contentWorkspaceWentOfflineAt: null,
        contentWorkspaceTrialEndsAt: null,
      },
      select: {
        id: true,
        contentWorkspacePlan: true,
        contentWorkspaceBillingStatus: true,
        contentWorkspaceBillingCycle: true,
        contentWorkspaceSubscriptionRenewsAt: true,
        contentWorkspaceTrialEndsAt: true,
      },
    }).catch((error: unknown) => {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2025"
      ) {
        return null;
      }
      throw error;
    });

    if (!updated) {
      return NextResponse.json(
        {
          error: "Billing cannot be reset while a recurring subscription or pending checkout is recorded. Reconcile the subscription first."
        },
        { status: 409 }
      );
    }


    return NextResponse.json({
      creator: updated,
      message: "Marketing Workspace billing has been reset for the account.",
    });
  }

  return NextResponse.json(
    { error: "Unknown action" },
    { status: 400 }
  );
}