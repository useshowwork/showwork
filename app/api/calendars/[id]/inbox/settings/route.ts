import { parseFollowUpPolicy } from "@/lib/socialMessaging/followUpPolicy";
import { startTeamWait } from "@/lib/socialMessaging/conversationWorkflow";
import { parseResponsePolicy, workflowPlatforms } from "@/lib/socialMessaging/responsePolicy";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { calendarFeatureGate } from "@/lib/calendarPermissions";
import { normalizeReplyProfile, validateReplyProfile } from "@/lib/socialMessaging/replyProfile";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const creator = await getCurrentCreator();
  if (!creator) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id: calendarId } = await params;
  const calendar = await db.socialCalendar.findUnique({ where: { id: calendarId }, select: { managerId: true } });
  if (!calendar || !(await hasCalendarPermission(creator.id, calendarId, "workspace.manage"))) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  const body = await req.json().catch(() => null) as { clientAccessEnabled?: unknown; aiAutoReplyEnabled?: unknown; commentAutoReplyEnabled?: unknown; aiAutoReplyInstructions?: unknown; aiReplyProfile?: unknown; responsePolicy?: unknown; followUpPolicy?: unknown; completeSetup?: unknown; paymentChoice?: unknown } | null;
  if (typeof body?.clientAccessEnabled !== "boolean" || typeof body.aiAutoReplyEnabled !== "boolean" || (body.commentAutoReplyEnabled !== undefined && typeof body.commentAutoReplyEnabled !== "boolean") || typeof body.aiAutoReplyInstructions !== "string") {
    return NextResponse.json({ error: "Inbox settings are invalid." }, { status: 400 });
  }
  const followUpPolicy = body.followUpPolicy == null ? undefined : parseFollowUpPolicy(body.followUpPolicy);
  if (followUpPolicy === null) return NextResponse.json({ error: "Choose eligible follow-up types and a valid delay and maximum." }, { status: 400 });
  const followUpUpdate = followUpPolicy ? { followUpPolicy } : {};
  const featureLock = await calendarFeatureGate(calendarId, body.aiAutoReplyEnabled || body.commentAutoReplyEnabled === true || followUpPolicy?.enabled ? "aiAutoReplies" : "socialInbox");
  if (featureLock) return featureLock;
  if (body.aiAutoReplyInstructions.length > 1200) return NextResponse.json({ error: "AI reply guidance must be 1,200 characters or less." }, { status: 400 });
  if (body.aiReplyProfile !== undefined) {
    const validation = validateReplyProfile(body.aiReplyProfile);
    if (validation) return NextResponse.json({ error: validation }, { status: 400 });
  }
  const policy = body.responsePolicy == null ? undefined : parseResponsePolicy(body.responsePolicy);
  if (policy === null) return NextResponse.json({ error: "Choose valid operating hours, a time zone and increasing reminder times." }, { status: 400 });
  const responsePolicyUpdate = policy ? { responsePolicy: policy } : {};
  const profileUpdate = body.aiReplyProfile === undefined ? {} : { aiReplyProfile: normalizeReplyProfile(body.aiReplyProfile) };
  // Keep older inbox clients from silently changing the workspace-wide
  // comment policy while they save an unrelated inbox preference.
  const commentAutoReplyUpdate = typeof body.commentAutoReplyEnabled === "boolean" ? { commentAutoReplyEnabled: body.commentAutoReplyEnabled } : {};
  const completeSetup = body.completeSetup === true;
  if (completeSetup && (!policy || !followUpPolicy || body.aiReplyProfile === undefined)) {
    return NextResponse.json({ error: "Review each inbox setup step before finishing." }, { status: 400 });
  }
  if (completeSetup) {
    const paymentInstructions = normalizeReplyProfile(body.aiReplyProfile).paymentInstructions;
    if ((body.paymentChoice === "approved" && !paymentInstructions) ||
      (body.paymentChoice === "team" && !!paymentInstructions) ||
      (body.paymentChoice !== "approved" && body.paymentChoice !== "team")) {
      return NextResponse.json({ error: "Review the payment instructions or choose to let your team provide them." }, { status: 400 });
    }
  }
  const settings = await db.$transaction(async (tx) => {
    const saved = await tx.socialInboxSettings.upsert({
      where: { calendarId },
      create: { ...profileUpdate, ...commentAutoReplyUpdate, ...responsePolicyUpdate, ...followUpUpdate, ...(completeSetup ? { setupCompletedAt: new Date() } : {}), calendarId, clientAccessEnabled: body.clientAccessEnabled as boolean, aiAutoReplyEnabled: body.aiAutoReplyEnabled as boolean, aiAutoReplyInstructions: (body.aiAutoReplyInstructions as string).trim() || null },
      update: { ...profileUpdate, ...commentAutoReplyUpdate, ...responsePolicyUpdate, ...followUpUpdate, clientAccessEnabled: body.clientAccessEnabled as boolean, aiAutoReplyEnabled: body.aiAutoReplyEnabled as boolean, aiAutoReplyInstructions: (body.aiAutoReplyInstructions as string).trim() || null },
    });
    if (completeSetup && !saved.setupCompletedAt) {
      await tx.socialInboxSettings.updateMany({ where: { calendarId, setupCompletedAt: null }, data: { setupCompletedAt: new Date() } });
    }
    if (!saved.aiAutoReplyEnabled) {
      const pending = await tx.socialLeadMessage.groupBy({
        by: ["conversationId"],
        where: { direction: "INBOUND", autoReplyEligible: true, autoReplyHandledAt: null,
          conversation: { calendarId, resolvedAt: null, platform: { in: [...workflowPlatforms] } } },
        _min: { platformCreatedAt: true },
      });
      for (const thread of pending) {
        if (thread._min.platformCreatedAt) await startTeamWait(tx, thread.conversationId, thread._min.platformCreatedAt);
      }
      await tx.socialLeadMessage.updateMany({
        where: { autoReplyEligible: true, autoReplyHandledAt: null, conversation: { calendarId } },
        data: { autoReplyHandledAt: new Date(), autoReplyClaimedAt: null, autoReplyHandoffReason: "Automatic replies were disabled by the workspace manager." },
      });
    }
    if (followUpPolicy) await tx.inboxFollowUp.updateMany({
      where: { conversation: { calendarId }, state: "PENDING", ...(followUpPolicy.enabled ? { OR: [{ kind: { notIn: followUpPolicy.enquiries } }, { step: { gt: followUpPolicy.maxPerEnquiry } }] } : {}) },
      data: { state: "CANCELLED", reason: "Automatic follow-up settings changed.", processedAt: new Date() },
    });
    return completeSetup && !saved.setupCompletedAt ? tx.socialInboxSettings.findUniqueOrThrow({ where: { calendarId } }) : saved;
  });
  return NextResponse.json({ setupCompletedAt: settings.setupCompletedAt?.toISOString() ?? null, followUpPolicy: parseFollowUpPolicy(settings.followUpPolicy), responsePolicy: parseResponsePolicy(settings.responsePolicy), clientAccessEnabled: settings.clientAccessEnabled, aiAutoReplyEnabled: settings.aiAutoReplyEnabled, commentAutoReplyEnabled: settings.commentAutoReplyEnabled, aiAutoReplyInstructions: settings.aiAutoReplyInstructions, aiReplyProfile: normalizeReplyProfile(settings.aiReplyProfile) });
}
