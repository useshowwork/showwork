import { expiredDelivery } from "@/lib/subscriptionExpiry";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentCreator } from "@/lib/auth";
import { confirmRecurringCancellation, resumeRecurringSubscription } from "@/lib/paystack";

export async function POST(req: Request) {
  const creator = await getCurrentCreator();
  if (!creator) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!creator.paystackSubscriptionCode) {
    return NextResponse.json({ error: "No active subscription to cancel" }, { status: 400 });
  }

  const resume = req && new URL(req.url).searchParams.get("action") === "resume";
  const code = creator.paystackSubscriptionCode;
  const customer = creator.paystackCustomerCode || "";
  const scheduled = creator.subscriptionEndsAt;
  if (resume && (!scheduled || scheduled <= new Date())) {
    return NextResponse.json({ error: "This subscription cannot be resumed." }, { status: 409 });
  }

  try {
    const where = { id: creator.id, paystackSubscriptionCode: code, subscriptionEndsAt: scheduled };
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
        where, data: { subscriptionEndsAt: null },
      });
      return NextResponse.json({ ok: true });
    }

    const result = await confirmRecurringCancellation(code, customer,
      creator.subscriptionActive ? { renewsAt: creator.subscriptionRenewsAt } : undefined);
    const endsAt = scheduled ?? result.endsAt;
    await db.creator.update({
      where,
      data: endsAt && endsAt > new Date()
        ? { subscriptionEndsAt: endsAt, subscriptionRenewsAt: endsAt }
        : expiredDelivery,
    });
    return NextResponse.json({ ok: true, endsAt });
  } catch (error) {
    console.error("Subscription renewal change failed", error);
    return NextResponse.json({
      error: "We couldn’t confirm the change. Please retry or contact support.",
    }, { status: 502 });
  }
}
