import { publishingIntegrationInstalled, invokePublishingEntrypoint, assertLegacyPublishingAllowed, nativePolicyExecutionAllowed } from "@/lib/publishing/applicationBoundary";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { db } from "@/lib/db";

async function requireAdmin() {
const creator = await getCurrentCreator();

if (!creator || !isAdminEmail(creator.email)) {
return null;
}

return creator;
}

// PATCH — admin billing controls for the Marketing Workspace account
// that owns a marketing workspace.
//
// Marketing Workspace billing is account-level:
// one subscription covers the creator's marketing workspaces,
// collaborators, AI Studio, publishing and related workspace features.
export async function PATCH(
req: NextRequest,
{ params }: { params: Promise<{ id: string }> }
) {
  /* canonical-integration-boundary */ if (publishingIntegrationInstalled()) { if (!nativePolicyExecutionAllowed("app/admin/social-calendars/[id]/route.ts#PATCH@22")) { return await invokePublishingEntrypoint<never>("app/admin/social-calendars/[id]/route.ts#PATCH@22",Array.from(arguments)); } } /* end-canonical-integration-boundary */

const admin = await requireAdmin();

if (!admin) {
return NextResponse.json(
{ error: "Unauthorized" },
{ status: 401 }
);
}

const { id } = await params;

const calendar = await db.socialCalendar.findUnique({
where: { id },
select: {
id: true,
managerId: true,
},
});

if (!calendar) {
return NextResponse.json(
{ error: "Marketing workspace not found" },
{ status: 404 }
);
}

let body: { action?: string };

try {
body = await req.json();
} catch {
return NextResponse.json(
{ error: "Invalid request body" },
{ status: 400 }
);
}

const { action } = body;

// ─────────────────────────────────────────────
// GRANT FREE MONTH
// ─────────────────────────────────────────────
//
// Grants one month of Marketing Workspace access to
// the entire creator account.
//
// This also makes AI Studio available because AI is
// included in the Marketing Workspace subscription.
//
if (action === "grant_free_month") {
const now = new Date();

 
const oneMonthFromNow = new Date(now);
oneMonthFromNow.setMonth(oneMonthFromNow.getMonth() + 1);

const existingCreator = await db.creator.findUnique({
  where: { id: calendar.managerId },
  select: {
    contentWorkspacePlan: true,
  },
});

const plan = existingCreator?.contentWorkspacePlan ?? "CREATOR";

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
    "One free month of Marketing Workspace access granted for the account.",
});
 

}

// ─────────────────────────────────────────────
// RESET BILLING
// ─────────────────────────────────────────────
//
// Resets the account-level Marketing Workspace billing
// state without deleting any workspace data.
//
// This does NOT delete:
// - marketing workspaces
// - posts
// - collaborators
// - business documents
// - AI history
// - publishing data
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
  message:
    "Marketing Workspace billing has been reset for the account.",
});
 

}

return NextResponse.json(
{ error: "Unknown action" },
{ status: 400 }
);
}
