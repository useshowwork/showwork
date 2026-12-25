import { db } from "@/lib/db";

export async function getVerifiedSubscriptionPaidUntil(
  creatorId: string,
  subscriptionCode: string,
): Promise<Date | null> {
  if (!creatorId.trim() || !subscriptionCode.trim()) {
    return null;
  }

  const receipt = await db.paymentRecord.findFirst({
    where: {
      creatorId,
      paystackSubscriptionCode: subscriptionCode,
      revenueStatus: "LIVE",
      verifiedPaidUntil: { not: null },
      amountNgn: { gt: 0 },
    },
    orderBy: {
      verifiedPaidUntil: "desc",
    },
    select: {
      verifiedPaidUntil: true,
    },
  });

  const paidUntil = receipt?.verifiedPaidUntil;

  if (!paidUntil || !Number.isFinite(paidUntil.getTime())) {
    return null;
  }

  return paidUntil;
}
