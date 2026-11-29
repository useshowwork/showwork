import { processInstagramLoginCallback } from "@/lib/instagramLoginCallbacks";

export function POST(request: Request) {
  return processInstagramLoginCallback(request, "deauthorize");
}
