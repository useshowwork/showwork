import { hasConversationWorkflow, startTeamWait, unansweredMessages } from "@/lib/socialMessaging/conversationWorkflow";
import { visibleInboxConnection } from "@/lib/socialMessaging/visibility";
import { calendarFeatureGate } from "@/lib/calendarPermissions";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { db } from "@/lib/db";
import { SOCIAL_LEAD_STATUSES } from "@/lib/socialInbox";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; conversationId: string }> }) {
  const creator = await getCurrentCreator();
  if (!creator) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id: calendarId, conversationId } = await params;
  if (!(await hasCalendarPermission(creator.id, calendarId, "inbox.reply"))) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const featureLock = await calendarFeatureGate(calendarId, "socialInbox");
  if (featureLock) return featureLock;

  const body = await req.json().catch(() => null) as { leadStatus?: unknown; markRead?: unknown; aiAction?: unknown; confirmUnanswered?: unknown; keepWithTeam?: unknown; followUpAction?: unknown } | null;
  if (body?.followUpAction !== undefined) {
    const action = body.followUpAction;
    if (action !== "allow" && action !== "disallow" && action !== "cancel") return NextResponse.json({ error: "Choose a valid follow-up action." }, { status: 400 });
    const updated = await db.$transaction(async tx => {
      const thread = await tx.socialLeadConversation.findFirst({ where: { id: conversationId, calendarId, resolvedAt: null, ...visibleInboxConnection }, select: { id: true, platform: true, followUpOptedOutAt: true } });
      if (!thread || !hasConversationWorkflow(thread.platform)) return false;
      if (action === "allow" && thread.followUpOptedOutAt) return "optedOut";
      if (action !== "cancel") await tx.socialLeadConversation.update({
        where: { id: thread.id }, data: { allowAutomaticFollowUp: action === "allow" },
      });
      if (action !== "allow") await tx.inboxFollowUp.updateMany({
        where: { conversationId: thread.id, state: "PENDING" },
        data: { state: "CANCELLED", reason: "A teammate cancelled this follow-up.", processedAt: new Date() },
      });
      return true;
    });
    if (updated === "optedOut") return NextResponse.json({ error: "The customer opted out of follow-ups." }, { status: 409 });
    return updated ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }
  if (body?.aiAction !== undefined) {
    const action = body.aiAction;
    if (typeof action !== "string" || !["takeover", "resume", "resumeRespond", "resolve", "reopen"].includes(action)) {
      return NextResponse.json({ error: "Choose a valid conversation action." }, { status: 400 });
    }
    if (action === "resumeRespond") {
      const lock = await calendarFeatureGate(calendarId, "aiAutoReplies");
      if (lock) return lock;
    }
    const scope = { id: conversationId, calendarId, ...visibleInboxConnection };
    const result = await db.$transaction(async tx => {
      const thread = await tx.socialLeadConversation.findFirst({ where: scope });
      if (!thread) return { error: "Conversation not found.", status: 404 };
      const workflow = hasConversationWorkflow(thread.platform);
      if (!workflow && ["resolve", "reopen", "resumeRespond"].includes(action)) return { error: "This action is unavailable on this channel.", status: 409 };
      if (thread.resolvedAt && action !== "reopen") return { error: "Reopen the conversation first.", status: 409 };
      const now = new Date();
      const [unanswered] = workflow ? await unansweredMessages(tx, conversationId, action === "resumeRespond") : [];
      if (action === "resolve" && (thread.waitingSince || unanswered) && body.confirmUnanswered !== true) {
        return { error: "The customer has an unanswered message. Resolve anyway?", status: 409, code: "UNANSWERED_MESSAGES" };
      }
      if (action === "resumeRespond") {
        const settings = await tx.socialInboxSettings.findUnique({ where: { calendarId }, select: { aiAutoReplyEnabled: true } });
        if (!settings?.aiAutoReplyEnabled) return { error: "Turn on automatic replies in inbox settings first.", status: 409 };
      }
      const resume = action === "resume" || action === "resumeRespond";
      const changed = await tx.socialLeadConversation.updateMany({
        where: { ...scope, updatedAt: thread.updatedAt },
        data: {
          ...(action === "resolve" ? { resolvedAt: now, reopenWithTeam: body.keepWithTeam === true, waitingSince: null, responseStage: -1, unreadCount: 0 } : {}),
          ...(action === "reopen" ? { resolvedAt: null } : {}),
          ...(action === "takeover" && workflow ? { assignedCreatorId: thread.assignedCreatorId ?? creator.id } : {}),
          aiPausedAt: resume ? null : now,
          aiHandoffReason: resume ? null : "A team member is handling this conversation.",
          aiHandoffAcknowledgedAt: resume ? null : now,
          aiControlVersion: { increment: 1 },
          aiHandoffOfferedAt: null, aiHandoffOfferMessageId: null,
        },
      });
      if (!changed.count) return { error: "The conversation changed. Refresh and try again.", status: 409 };
      if (action === "resolve" || (action === "takeover" && !thread.allowAutomaticFollowUp)) await tx.inboxFollowUp.updateMany({
        where: { conversationId, state: "PENDING" },
        data: { state: "CANCELLED", reason: action === "takeover" ? "A teammate took over." : "The conversation was resolved.", processedAt: now },
      });
      if (action !== "reopen") await tx.socialLeadMessage.updateMany({
        where: { conversationId, direction: "INBOUND", autoReplyEligible: true, autoReplyHandledAt: null },
        data: { autoReplyHandledAt: now, autoReplyClaimedAt: null, autoReplyHandoffReason: "The conversation’s AI control changed." },
      });
      if (action === "takeover" && unanswered) await startTeamWait(tx, conversationId, unanswered.platformCreatedAt, false);
      if (action === "resumeRespond" && unanswered) await tx.socialLeadMessage.update({
        where: { id: unanswered.id },
        data: { autoReplyEligible: true, autoReplyHandledAt: null, autoReplyClaimedAt: null, autoReplyAttemptCount: 0, autoReplyHandoffReason: "A teammate asked AI to respond." },
      });
      return { messageId: action === "resumeRespond" ? unanswered?.id : undefined };
    });
    if (result.status) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    if (result.messageId) {
      const { dispatchSocialInboxAutoReply } = await import("@/lib/socialMessaging/dispatchAutoReply");
      await dispatchSocialInboxAutoReply(result.messageId);
    }
    return NextResponse.json({ ok: true });
  }
  if (body?.markRead === true) {
    const updated = await db.socialLeadConversation.updateMany({ where: { id: conversationId, calendarId, ...visibleInboxConnection }, data: { unreadCount: 0 } });
    if (!updated.count) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  if (typeof body?.leadStatus !== "string" || !SOCIAL_LEAD_STATUSES.includes(body.leadStatus as (typeof SOCIAL_LEAD_STATUSES)[number])) {
    return NextResponse.json({ error: "Choose a valid lead status." }, { status: 400 });
  }
  if (!(await hasCalendarPermission(creator.id, calendarId, "leads.manage"))) return NextResponse.json({ error: "You do not have permission to manage leads." }, { status: 403 });
  const updated = await db.socialLeadConversation.updateMany({ where: { id: conversationId, calendarId, ...visibleInboxConnection }, data: { leadStatus: body.leadStatus as (typeof SOCIAL_LEAD_STATUSES)[number] } });
  if (!updated.count) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  await db.calendarLead.updateMany({
    where: { calendarId, socialConversationId: conversationId },
    data: { status: body.leadStatus === "NOT_A_LEAD" ? "LOST" : body.leadStatus as "NEW" | "CONTACTED" | "QUALIFIED" | "CUSTOMER" },
  });
  return NextResponse.json({ ok: true });
}
