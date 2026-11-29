import type { NextRequest } from "next/server";
import { ingestMetaMessagingWebhook, verifyMetaMessagingWebhook } from "@/lib/socialMessaging/metaWebhook";

export const runtime = "nodejs";
export const maxDuration = 60;

export function GET(request: NextRequest) {
  return verifyMetaMessagingWebhook(request, true);
}

export function POST(request: NextRequest) {
  return ingestMetaMessagingWebhook(request, true);
}
