import { getContentWorkspacePlan, isFreeWorkspaceTrial } from "@/lib/contentWorkspacePolicy";
import { NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { getContentWorkspaceUsage } from "@/lib/contentWorkspaceUsage";
import { db } from "@/lib/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const creator = await getCurrentCreator();
  if (!creator)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await hasCalendarPermission(creator.id, id, "inbox.view")) && !(await hasCalendarPermission(creator.id, id, "calendar.view")))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const calendar = await db.socialCalendar.findUnique({
    where: { id },
    include: { manager: true },
  });
  if (!calendar || (getContentWorkspacePlan(calendar.manager) !== "ENGAGE" && !isFreeWorkspaceTrial(calendar.manager)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const usage = await getContentWorkspaceUsage(calendar.manager);
  return NextResponse.json(
    {
      used: usage.aiGenerationsUsed,
      remaining: usage.aiGenerationsRemaining,
      limit: usage.aiGenerationLimit,
      active: usage.hasAccess,
      trialEndsAt:
        isFreeWorkspaceTrial(calendar.manager)
          ? (calendar.manager.contentWorkspaceTrialEndsAt?.toISOString() ??
            null)
          : null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
