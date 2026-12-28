import { db } from "@/lib/db";
import { confirmRecurringCancellation, createFullRefund, refundsForTransaction, refundSubscriptions, verifyTransaction } from "@/lib/paystack";
import { extractPaystackPlanCode } from "@/lib/paystackPlan";
import { reconcilePartnerIssues, syncPartnerPaymentIssue } from "@/lib/partnerPaymentIssues";

export class RefundError extends Error {}

export async function subscriptionRefund(actorId: string, paymentId: string, reason: string, refresh: boolean) {
  const payment = await db.paymentRecord.findUnique({
    where: { id: paymentId },
    include: { creator: { select: {
      email: true, paystackSubscriptionCode: true, contentWorkspacePaystackSubscriptionCode: true,
      calendarPaystackSubscriptionCode: true, aiAssistantPaystackSubscriptionCode: true,
    } } },
  });
  const reference = payment?.paystackReference;
  if (!payment || payment.revenueStatus !== "LIVE" || !payment.type.includes("SUBSCRIPTION_") ||
      !reference || reference.startsWith("RECONCILED-") || payment.amountNgn <= 0)
    throw new RefundError("Select a verified subscription payment.");

  const amount = payment.amountNgn * 100;
  const verification = await verifyTransaction(reference);
  const charge = verification.data;
  if (!verification.status || charge?.reference !== reference || charge.domain !== "live" ||
      charge.currency !== "NGN" || charge.amount !== amount ||
      charge.customer?.email?.toLowerCase() !== payment.creator.email.toLowerCase())
    throw new RefundError("The live charge does not match this customer and amount.");

  const previous = await refundsForTransaction(charge.id);
  if (refresh || previous.length) {
    for (const refund of previous) await syncPartnerPaymentIssue("refund", String(refund.id), reference);
    if (!refresh) throw new RefundError("A refund already exists. No new request was sent. Check the subscription in Paystack.");
    if (!previous.length) throw new RefundError("Paystack has not confirmed a refund. Check the transaction in Paystack before taking any further action.");
    return;
  }
  if (charge.status !== "success") throw new RefundError("This charge is not refundable.");
  const paid = new Date(charge.paid_at ?? charge.paidAt);
  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  if (!Number.isFinite(paid.getTime()) || paid < cutoff) throw new RefundError("Paystack requires a payment from the past year.");

  const owner = payment.creator;
  const portfolio = payment.type.startsWith("PORTFOLIO_")
    ? await db.portfolio.findFirst({ where: { id: payment.portfolioId ?? "", creatorId: payment.creatorId } }) : null;
  if (payment.type.startsWith("PORTFOLIO_") && !portfolio) throw new RefundError("Portfolio could not be verified.");
  const stored = portfolio ? portfolio.paystackSubscriptionCode :
    payment.type.startsWith("CONTENT_WORKSPACE_") ? owner.contentWorkspacePaystackSubscriptionCode :
    payment.type.startsWith("CALENDAR_") ? owner.calendarPaystackSubscriptionCode :
    payment.type.startsWith("AI_ASSISTANT_") ? owner.aiAssistantPaystackSubscriptionCode :
    owner.paystackSubscriptionCode;
  const customer = charge.customer.customer_code;
  const plan = extractPaystackPlanCode(charge);
  const direct = charge.subscription?.subscription_code ?? charge.subscription_code;
  const candidates = (await refundSubscriptions(charge.customer.id)).filter(s =>
    s.domain === "live" && s.customer?.customer_code === customer &&
    (direct ? s.subscription_code === direct : !!plan && s.plan?.plan_code === plan) &&
    (!plan || s.plan?.plan_code === plan));
  const sub = candidates[0];
  if (candidates.length !== 1 || !sub?.subscription_code || !customer ||
      (stored && stored !== sub.subscription_code) ||
      (!direct && !(Date.parse(sub.createdAt) <= paid.getTime() + 3600000)))
    throw new RefundError("Couldn’t identify one matching subscription. Review this payment in Paystack.");

  const requestId = "refund-request:" + payment.id;
  const refundReference = "showwork-" + payment.id;
  const detail = { reference, reason, amountKobo: amount, refundReference, subscriptionCode: sub.subscription_code };
  const conflict = { reference, state: { in: ["HOLD", "LOSS"] } };
  if (await db.partnerPaymentIssue.findFirst({ where: conflict }))
    throw new RefundError("This payment already has a refund or open review.");
  await db.partnerAuditEvent.create({ data: { actorId, targetId: paymentId, action: "REFUND_REQUESTED", detail } });
  try {
    await confirmRecurringCancellation(sub.subscription_code, customer);
  } catch {
    throw new RefundError("Renewal cancellation was not confirmed. No refund was submitted.");
  }

  // Commit the payment lock and commission hold before the irreversible provider call.
  try {
    await db.$transaction(async tx => {
      if (await tx.partnerPaymentIssue.findFirst({ where: conflict })) throw new Error("Review exists");
      await tx.partnerPaymentIssue.create({ data: {
        id: requestId, reference, kind: "refund-request", state: "HOLD", amountKobo: amount,
      } });
      await reconcilePartnerIssues(tx, reference);
      await tx.partnerAuditEvent.create({ data: { actorId, targetId: paymentId, action: "RENEWAL_STOPPED_REFUND_RESERVED", detail } });
    }, { isolationLevel: "Serializable" });
  } catch {
    throw new RefundError("Renewal is off. Couldn’t reserve this refund. Refresh and check payment history.");
  }
  try {
    const id = await createFullRefund(reference, amount, refundReference);
    await syncPartnerPaymentIssue("refund", id, reference);
  } catch {
    throw new RefundError("Renewal is off. Refund confirmation is pending. Check status before taking further action.");
  }
}
