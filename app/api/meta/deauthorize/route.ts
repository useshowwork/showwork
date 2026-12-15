import { processMetaBusinessCallback } from "@/lib/metaBusinessCallbacks";

export function POST(request: Request) {
  return processMetaBusinessCallback(request, "DEAUTHORIZE");
}
