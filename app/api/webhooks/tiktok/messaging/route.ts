import { after, NextRequest, NextResponse } from "next/server";
import { verifyTikTokMessagingSignature } from "@/lib/tiktokMessaging";
import { receiveTikTokMessage } from "@/lib/socialMessaging/tiktok";

import { db } from "@/lib/db";
import { canAccessCalendarById } from "@/lib/calendarPermissions";
import { syncSocialPostComments } from "@/lib/socialComments/service";

export const maxDuration = 300;

function readCommentEvent(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("event" in payload) || payload.event !== "comment.update") return null;
  if (!("user_openid" in payload) || typeof payload.user_openid !== "string" ||
    !("content" in payload) || typeof payload.content !== "string") return {};
  try {
    const content = JSON.parse(payload.content, (field: string, value: unknown, context?: { source?: string }) =>
      field === "video_id" && typeof value === "number" ? context?.source ?? (Number.isSafeInteger(value) ? String(value) : null) : value);
    if (typeof content?.video_id !== "string" || !/^\d{1,30}$/.test(content.video_id)) return {};
    return { accountId: payload.user_openid, postId: content.video_id as string };
  } catch { return {}; }
}
export async function POST(req: NextRequest) {
  if (!process.env.TIKTOK_BUSINESS_CLIENT_SECRET) return NextResponse.json({ error: "TikTok Business Messaging is not configured." }, { status: 503 });
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 128_000) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  if (!verifyTikTokMessagingSignature(raw, req.headers.get("tiktok-signature"))) return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const event = readCommentEvent(payload);
  if (event) {
    const { accountId, postId } = event;
    if (process.env.TIKTOK_COMMENTS_ENABLED === "true" && accountId && postId) {
      after(async () => {
        try {
          const connections = await db.socialConnection.findMany({
            where: { platform: "TIKTOK", status: "CONNECTED", tikTokMessagingBusinessId: accountId }, take: 2,
          });
          if (connections.length === 1 && await canAccessCalendarById(connections[0].calendarId)) {
            await syncSocialPostComments(connections[0], postId);
          }
        } catch { console.warn("TikTok comment webhook sync deferred."); }
      });
    }
    return NextResponse.json({ received: true });
  }
  try {
    // Eligible messages use background dispatch and the existing AI cron.
    // The transaction deduplicates retries before creating a lead or AI item.
    return NextResponse.json(await receiveTikTokMessage(payload));
  } catch {
    // Do not acknowledge failed ingestion: TikTok can retry the notification.
    return NextResponse.json({ error: "TikTok notification could not be processed." }, { status: 503 });
  }
}
