import { whatsappRequest } from "@/lib/socialMessaging/whatsapp";
import { processWhatsAppCoexistenceSync, requestPendingWhatsAppSync } from "@/lib/socialMessaging/whatsappCoexistence";
import { processInboxFollowUps } from "@/lib/socialMessaging/followUps";
import { NextRequest, NextResponse } from "next/server";
import { processSocialInboxAutoReplies } from "@/lib/socialMessaging/autoReply";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const [summary] = await Promise.all([processSocialInboxAutoReplies(), processInboxFollowUps(), Promise.all([processWhatsAppCoexistenceSync(), requestPendingWhatsAppSync((phoneId, token, kind) =>
      whatsappRequest<{ request_id?: string }>(`${phoneId}/smb_app_data`, token, { messaging_product: "whatsapp", sync_type: kind }),
    )]).catch(() => {
      console.error("WhatsApp sync queue could not be processed.");
    })]);
    return NextResponse.json(summary);
  }
  catch (error) {
    console.error("Social inbox auto-reply processor failed:", error);
    return NextResponse.json({ error: "Auto-replies could not be processed." }, { status: 500 });
  }
}
