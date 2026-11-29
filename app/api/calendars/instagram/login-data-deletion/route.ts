import { instagramLoginDeletionStatus, processInstagramLoginCallback } from "@/lib/instagramLoginCallbacks";

export function POST(request: Request) {
  return processInstagramLoginCallback(request, "data-deletion");
}

export const GET = instagramLoginDeletionStatus;
