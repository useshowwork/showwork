import { getCurrentCreator } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { RefundError, subscriptionRefund } from "@/lib/subscriptionRefund";

export async function POST(req: Request) {
  const admin = await getCurrentCreator();
  if (!admin || !isAdminEmail(admin.email)) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return Response.json({ error: "Invalid request" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const refresh = body?.action === "REFRESH";
  if (typeof body?.paymentId !== "string" || !body.paymentId ||
      (!refresh && (body.action !== "REFUND_AND_CANCEL" || reason.length < 5 || reason.length > 500)))
    return Response.json({ error: "Select a payment and enter a reason (5–500 characters)." }, { status: 400 });
  try {
    await subscriptionRefund(admin.id, body.paymentId, reason, refresh);
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error instanceof RefundError ? error.message :
      "Couldn’t verify the payment with Paystack. Check payment history." }, { status: 409 });
  }
}
