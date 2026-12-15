import { metaDataDeletionStatus, processMetaBusinessCallback } from "@/lib/metaBusinessCallbacks";

export function POST(request: Request) {
  return processMetaBusinessCallback(request, "DELETE");
}

export const GET = metaDataDeletionStatus;
