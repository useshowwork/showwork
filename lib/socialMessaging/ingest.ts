import { scheduleFollowUp } from "./followUpSchedule";
import { optsOutOfFollowUps } from "./followUpPolicy";
import { hasConversationWorkflow, startTeamWait } from "./conversationWorkflow";
import { defaultResponsePolicy, parseResponsePolicy } from "./responsePolicy";
import { TEAM_ACKNOWLEDGEMENT } from "./handoffConsent";
import { handoffEchoWindow } from "./handoffEcho";
import type { SocialConnection } from "@prisma/client";
import { db } from "@/lib/db";
import { socialStatusToPipeline } from "@/lib/calendarLeads";

export type IncomingMessage = { conversationId: string; messageId: string; participantId: string; name?: string; username?: string; text: string; createdAt: Date; outbound: boolean; autoReplyEligible?: boolean; externalEcho?: boolean };
/** A duplicate provider delivery never increments unread counts or creates
 * another lead. Message + inbox + CRM writes commit together. */
export async function ingestSocialMessage(connection: SocialConnection, event: IncomingMessage) {
  return db.$transaction(async tx => {
    if (connection.platform === "WHATSAPP") {
      // Hold the connection until this message commits so a revocation cannot
      // race an older webhook and recreate live inbox state after cleanup.
      const [current] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "SocialConnection" WHERE id = ${connection.id}
          AND "calendarId" = ${connection.calendarId} AND status = 'CONNECTED'
          AND "connectedAt" = ${connection.connectedAt}
          AND "metaAuthorizedAt" IS NOT DISTINCT FROM ${connection.metaAuthorizedAt ?? null}
        FOR SHARE`;
      if (!current) return false;
    }
    const conversation = await tx.socialLeadConversation.upsert({
      where: { socialConnectionId_providerConversationId: { socialConnectionId: connection.id, providerConversationId: event.conversationId } },
      create: { calendarId: connection.calendarId, socialConnectionId: connection.id, platform: connection.platform, providerConversationId: event.conversationId, participantPlatformId: event.participantId, participantName: event.name, participantUsername: event.username }, update: {},
    });
    // Instagram can echo the system handoff reply under a different provider ID.
    // The durable send row already represents that reply.
    if (connection.platform === "INSTAGRAM" && event.outbound && event.text === TEAM_ACKNOWLEDGEMENT) {
      const candidates = await tx.socialLeadMessage.findMany({
        where: {
          conversationId: conversation.id, direction: "OUTBOUND", text: event.text, sentByCreatorId: null,
          platformCreatedAt: handoffEchoWindow(event.createdAt),
        },
        select: { id: true },
      });
      if (candidates.length && await tx.socialInboxOutbound.findFirst({
        where: { conversationId: conversation.id, messageId: { in: candidates.map(message => message.id) }, state: "SENT" },
        select: { id: true },
      })) return false;
    }
    const workflow = hasConversationWorkflow(connection.platform);
    const reopen = workflow && !event.outbound && conversation.resolvedAt && event.createdAt > conversation.resolvedAt;
    const settings = reopen ? await tx.socialInboxSettings.findUnique({ where: { calendarId: connection.calendarId }, select: { responsePolicy: true } }) : null;
    const reopenWithAi = !!event.autoReplyEligible && !conversation.reopenWithTeam &&
      (parseResponsePolicy(settings?.responsePolicy) ?? defaultResponsePolicy).reopenWithAi;
    const useAi = !!event.autoReplyEligible && (reopen ? reopenWithAi : !conversation.aiPausedAt && !conversation.resolvedAt);
    const inserted = await tx.socialLeadMessage.createMany({ data: [{ conversationId: conversation.id, providerMessageId: event.messageId, direction: event.outbound ? "OUTBOUND" : "INBOUND", status: event.outbound ? "SENT" : "RECEIVED", text: event.text, platformCreatedAt: event.createdAt, autoReplyEligible: !event.outbound && useAi }], skipDuplicates: true });
    if (!inserted.count) return false;
    const optedOut = workflow && !event.outbound && optsOutOfFollowUps(event.text);
    if (optedOut) await tx.socialLeadConversation.updateMany({
      where: { id: conversation.id, followUpOptedOutAt: null },
      data: { followUpOptedOutAt: new Date(), allowAutomaticFollowUp: false },
    });
    if (workflow && !event.outbound) await tx.inboxFollowUp.updateMany({
      where: { conversationId: conversation.id, state: "PENDING" },
      data: { state: "CANCELLED", reason: "The customer sent a new message.", processedAt: new Date() },
    });
    if (!event.outbound) await tx.socialLeadConversation.update({ where: { id: conversation.id }, data: {
      unreadCount: { increment: 1 }, ...(conversation.aiPausedAt ? { aiHandoffAcknowledgedAt: null } : {}),
    } });
    await tx.socialLeadConversation.updateMany({ where: { id: conversation.id, OR: [{ lastMessageAt: null }, { lastMessageAt: { lte: event.createdAt } }] }, data: { lastMessageAt: event.createdAt, lastMessagePreview: event.text.slice(0, 500), ...(event.name ? { participantName: event.name } : {}), ...(event.username ? { participantUsername: event.username } : {}) } });
    if (reopen) await tx.socialLeadConversation.updateMany({
      where: { id: conversation.id, resolvedAt: conversation.resolvedAt },
      data: { resolvedAt: null, aiPausedAt: reopenWithAi ? null : new Date(), aiHandoffReason: reopenWithAi ? null : "The conversation reopened with the team.",
        aiHandoffAcknowledgedAt: null, assignedCreatorId: reopenWithAi ? null : conversation.assignedCreatorId, aiControlVersion: { increment: 1 } },
    });
    if (workflow && !event.outbound && !useAi && (!conversation.resolvedAt || reopen)) {
      const answered = await tx.socialLeadMessage.findFirst({
        where: { conversationId: conversation.id, direction: "OUTBOUND", text: { not: TEAM_ACKNOWLEDGEMENT }, status: { in: ["SENT", "DELIVERED", "READ"] }, platformCreatedAt: { gte: event.createdAt } },
        select: { id: true },
      });
      if (!answered) await startTeamWait(tx, conversation.id, event.createdAt);
    }
    if (workflow && event.outbound && event.externalEcho && !conversation.resolvedAt) {
      const matchingMessages = await tx.socialLeadMessage.findMany({
        where: { conversationId: conversation.id, direction: "OUTBOUND", text: event.text, platformCreatedAt: handoffEchoWindow(event.createdAt) },
        select: { id: true },
      });
      const tracked = await tx.socialInboxOutbound.findFirst({
        where: { conversationId: conversation.id, OR: [
          { providerMessageId: event.messageId },
          { messageId: { in: matchingMessages.map(message => message.id) }, state: { in: ["SENDING", "SENT", "UNCONFIRMED"] } },
        ] },
        select: { id: true },
      });
      if (!tracked) {
        await tx.inboxFollowUp.updateMany({
          where: { conversationId: conversation.id, state: "PENDING" },
          data: { state: "CANCELLED", reason: "A teammate took over.", processedAt: new Date() },
        });
        await tx.socialLeadConversation.updateMany({
          where: { id: conversation.id, resolvedAt: null },
          data: { aiPausedAt: new Date(), aiHandoffAcknowledgedAt: new Date(), aiHandoffReason: "A team member replied on the connected channel.",
            aiHandoffOfferedAt: null, aiHandoffOfferMessageId: null, aiControlVersion: { increment: 1 } },
        });
        const cleared = await tx.socialLeadConversation.updateMany({
          where: { id: conversation.id, waitingSince: { lte: event.createdAt } },
          data: { waitingSince: null, responseStage: -1 },
        });
        if (cleared.count) {
          const next = await tx.socialLeadMessage.findFirst({
            where: { conversationId: conversation.id, direction: "INBOUND", platformCreatedAt: { gt: event.createdAt } },
            orderBy: { platformCreatedAt: "asc" }, select: { platformCreatedAt: true },
          });
          if (next) await startTeamWait(tx, conversation.id, next.platformCreatedAt);
        }
        if (conversation.allowAutomaticFollowUp) {
          const reply = await tx.socialLeadMessage.findUnique({
            where: { conversationId_providerMessageId: { conversationId: conversation.id, providerMessageId: event.messageId } },
            select: { id: true },
          });
          if (reply) await scheduleFollowUp(tx, {
            conversationId: conversation.id, replyMessageId: reply.id, text: event.text,
            sentAt: event.createdAt, replyStartedAt: event.createdAt, human: true,
          });
        }
      }
    }
    const phone = connection.platform === "WHATSAPP" ? `+${event.participantId}` : undefined;
    if (!event.outbound) await tx.calendarLead.upsert({ where: { socialConversationId: conversation.id }, create: { calendarId: connection.calendarId, socialConversationId: conversation.id, name: event.name || event.username || `${connection.platform} contact`, username: event.username, phone, status: socialStatusToPipeline(conversation.leadStatus), source: "SOCIAL" }, update: { ...(event.name ? { name: event.name } : {}), ...(event.username ? { username: event.username } : {}), ...(phone ? { phone } : {}) } });
    return true;
  });
}
