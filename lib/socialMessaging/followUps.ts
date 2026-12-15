import { canUseCalendarFeature } from "@/lib/calendarPermissions";
import { db } from "@/lib/db";
import { hasConversationWorkflow } from "./conversationWorkflow";
import { followUpText, parseFollowUpPolicy } from "./followUpPolicy";
import { nextFollowUpTime } from "./followUpSchedule";
import { findInboxSend, sendDurableInboxReply } from "./outbound";
import { sendSocialInboxMessage, supportsMessaging } from "./registry";

async function eligible(id: string, step: number) {
  const job = await db.inboxFollowUp.findUnique({
    where: { id },
    include: { conversation: { include: {
      connection: true,
      calendar: { select: { inboxSettings: true, instagramPageId: true } },
    } } },
  });
  if (!job || job.state !== "PENDING" || job.step !== step) return null;
  const thread = job.conversation;
  const settings = thread.calendar.inboxSettings;
  const policy = parseFollowUpPolicy(settings?.followUpPolicy);
  if (!policy?.enabled || !policy.enquiries.some(kind => kind === job.kind) || step > policy.maxPerEnquiry ||
      !hasConversationWorkflow(thread.platform) || !supportsMessaging(thread.platform) ||
      thread.connection?.status !== "CONNECTED" || thread.resolvedAt || thread.followUpOptedOutAt || thread.waitingSince ||
      thread.aiControlVersion !== job.controlVersion || (thread.aiPausedAt && !thread.allowAutomaticFollowUp) ||
      ["CUSTOMER", "NOT_A_LEAD"].includes(thread.leadStatus)) return null;
  const latestInbound = await db.socialLeadMessage.findFirst({
    where: { conversationId: thread.id, direction: "INBOUND", isImportedHistory: false },
    orderBy: [{ platformCreatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    select: { id: true, platformCreatedAt: true },
  });
  const latestReply = await db.socialLeadMessage.findFirst({
    where: { conversationId: thread.id, direction: "OUTBOUND", status: { in: ["SENT", "DELIVERED", "READ"] } },
    orderBy: [{ platformCreatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  const expiresAt = (latestInbound?.platformCreatedAt.getTime() ?? 0) + 86_400_000;
  if (latestInbound?.id !== job.anchorMessageId || latestReply?.id !== job.replyMessageId ||
      Date.now() >= expiresAt || !(await canUseCalendarFeature(thread.calendarId, "aiAutoReplies"))) return null;
  const next = nextFollowUpTime(new Date(), policy.businessHoursOnly, settings?.responsePolicy);
  if (next.getTime() >= expiresAt) return null;
  return { thread, policy, next, expiresAt };
}

export async function processInboxFollowUps() {
  const now = new Date();
  const staleAt = new Date(now.getTime() - 5 * 60_000);
  const claimable = { OR: [{ claimedAt: null }, { claimedAt: { lt: staleAt } }] };
  const due = await db.inboxFollowUp.findMany({
    where: { state: "PENDING", dueAt: { lte: now }, ...claimable },
    orderBy: { dueAt: "asc" }, take: 20,
  });
  for (const job of due) {
    const scope = { id: job.id, step: job.step, state: "PENDING" };
    const claim = await db.inboxFollowUp.updateMany({ where: { ...scope, ...claimable }, data: { claimedAt: now } });
    if (!claim.count) continue;
    const owned = { ...scope, claimedAt: now };
    const operationKey = `follow-up:${job.id}:${job.step}`;
    try {
      const existing = await findInboxSend(job.conversationId, operationKey);
      const current = await eligible(job.id, job.step);
      if (!current || existing) {
        await db.inboxFollowUp.updateMany({ where: owned, data: {
          state: existing?.state === "SENT" ? "SENT" : existing && ["SENDING", "UNCONFIRMED"].includes(existing.state) ? "UNCONFIRMED" : "SKIPPED",
          processedAt: new Date(), reason: existing ? "Previous send attempt recorded." : "Conversation or channel eligibility changed.",
        } });
        continue;
      }
      if (current.next.getTime() > Date.now()) {
        await db.inboxFollowUp.updateMany({ where: owned, data: { dueAt: current.next, claimedAt: null } });
        continue;
      }
      const operation = await sendDurableInboxReply({
        conversationId: job.conversationId, operationKey, text: followUpText(job.kind, job.step), isAiGenerated: true, isFollowUp: true,
        beforeSend: async () => {
          const updated = await eligible(job.id, job.step);
          return !!updated && updated.next.getTime() <= Date.now();
        },
        send: () => sendSocialInboxMessage({
          connection: current.thread.connection!, conversationId: current.thread.providerConversationId,
          recipientId: current.thread.participantPlatformId, instagramPageId: current.thread.calendar.instagramPageId, text: followUpText(job.kind, job.step),
        }),
      });
      const completedAt = new Date();
      const nextDue = nextFollowUpTime(new Date(completedAt.getTime() + current.policy.delayHours * 3_600_000),
        current.policy.businessHoursOnly, current.thread.calendar.inboxSettings?.responsePolicy);
      if (operation.state === "SENT" && job.step < current.policy.maxPerEnquiry && nextDue.getTime() < current.expiresAt) {
        await db.inboxFollowUp.updateMany({ where: owned, data: { step: { increment: 1 }, replyMessageId: operation.messageId, dueAt: nextDue, claimedAt: null } });
      } else {
        await db.inboxFollowUp.updateMany({ where: owned, data: {
          state: operation.state === "SENT" ? "SENT" : operation.state === "CANCELLED" ? "SKIPPED" : "UNCONFIRMED",
          processedAt: completedAt,
        } });
      }
    } catch {
      // The outbound ledger retains any ambiguous send. A later claim checks it before contacting the provider.
      console.error("Inbox follow-up processing failed.");
    }
  }
}
