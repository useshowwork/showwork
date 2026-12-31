import { db } from "@/lib/db";
import { recordOfferPayment, resolveWorkspacePlan } from "@/lib/billingOffers";
import { priceForProduct } from "@/lib/billingOfferRules";
import { fetchCustomerSubscriptions } from "@/lib/paystack";
import { extractPaystackPlanCode } from "@/lib/paystackPlan";
import {
  verifiedPaymentReceipt,
  type VerifiedCharge,
} from "@/lib/verifiedPaymentReceipt";

type Subscription = {
  status: string;
  plan?: { plan_code?: string };
  customer?: { customer_code?: string };
  subscription_code?: string;
  email_token?: string;
  next_payment_date?: string;
  createdAt?: string;
};

// Reconcile only a still-pending checkout. A historical receipt alone must
// never reopen a cancelled account or replace a more recent subscription.
export async function recoverWorkspacePayment(
  creatorId: string,
  reference: string,
  verification: VerifiedCharge,
  apply = false,
) {
  const receipt = verifiedPaymentReceipt(reference, verification);
  if (receipt.revenueStatus !== "LIVE") return;
  const pending = {
    id: creatorId,
    contentWorkspacePendingSubscriptionRef: reference,
    contentWorkspacePaystackSubscriptionCode: null,
    contentWorkspaceSubscriptionEndsAt: null,
    contentWorkspaceBillingStatus: {
      in: ["TRIAL", "PENDING_SETUP", "ACTIVE"] as (
        "TRIAL" | "PENDING_SETUP" | "ACTIVE"
      )[],
    },
  };
  const creator = await db.creator.findFirst({
    where: pending,
    select: { email: true },
  });
  if (!creator) return;
  const data = verification.data!;
  const customer = data.customer;
  const code = extractPaystackPlanCode(data);
  if (
    !code ||
    !customer?.customer_code ||
    !Number.isSafeInteger(customer.id) ||
    customer.email?.trim().toLowerCase() !== creator.email.toLowerCase() ||
    !reference.startsWith(`showwork_content_workspace_sub_${creatorId}_`)
  )
    throw new Error("Workspace checkout identity mismatch");
  const workspace = await resolveWorkspacePlan(code, creatorId);
  const offer = await db.billingOfferSubscription.findUnique({
    where: { checkoutReference: reference },
  });
  if (
    !workspace ||
    (offer &&
      (offer.creatorId !== creatorId ||
        offer.product !== "CONTENT_WORKSPACE" ||
        offer.paystackPlanCode !== code ||
        offer.plan !== workspace.plan ||
        offer.billingCycle !== workspace.cycle)) ||
    receipt.amountNgn !==
      (offer?.discountedPriceNgn ??
        priceForProduct("CONTENT_WORKSPACE", workspace.plan, workspace.cycle))
  )
    throw new Error("Workspace checkout plan or price mismatch");

  const response = await fetchCustomerSubscriptions(String(customer.id));
  const matches = (response.data as Subscription[]).filter(
    (s) =>
      s.customer?.customer_code === customer.customer_code &&
      s.plan?.plan_code === code &&
      Math.abs(Date.parse(s.createdAt ?? "") - receipt.createdAt.getTime()) <=
        15 * 60_000 &&
      ["active", "non-renewing"].includes(s.status),
  );
  const sub = matches[0];
  if (
    matches.length !== 1 ||
    !sub?.subscription_code ||
    !sub.email_token ||
    (offer?.subscriptionCode &&
      offer.subscriptionCode !== sub.subscription_code)
  )
    throw new Error(
      "No unique current Paystack subscription for pending workspace",
    );
  const until = new Date(sub.next_payment_date ?? "");
  if (!(until.getTime() > Date.now()))
    throw new Error("Workspace paid period unavailable or expired");
  const renewing = sub.status === "active";
  if (apply) {
    // Offer receipts are unique by reference. Keep the checkout pending until
    // this succeeds so an interrupted reconciliation can safely retry.
    if (offer)
      await recordOfferPayment(reference, {
        ...verification,
        data: {
          ...data,
          subscription: { subscription_code: sub.subscription_code },
        },
      });
    const result = await db.creator.updateMany({
      where: { ...pending, email: creator.email },
      data: {
        contentWorkspaceBillingStatus: "ACTIVE",
        contentWorkspacePlan: workspace.plan,
        contentWorkspaceBillingCycle: workspace.cycle,
        contentWorkspaceWentOfflineAt: null,
        contentWorkspacePaystackCustomerCode: customer.customer_code,
        contentWorkspacePaystackSubscriptionCode: sub.subscription_code,
        contentWorkspacePaystackEmailToken: sub.email_token,
        contentWorkspaceSubscriptionRenewsAt: renewing ? until : null,
        contentWorkspaceSubscriptionEndsAt: renewing ? null : until,
        workspaceOfferSubscriptionId: offer?.id ?? null,
        contentWorkspacePendingSubscriptionRef: null,
      },
    });
    if (!result.count) return;
  }
  return { renewing, until };
}
