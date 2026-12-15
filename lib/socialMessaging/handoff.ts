import { hasConversationWorkflow, unansweredMessages } from "./conversationWorkflow";
import { db } from "@/lib/db";
import { handoffRecipientIds } from "./handoffRecipients";
export { handoffRecipientIds } from "./handoffRecipients";

/** Only the first transition opens an alert; follow-up messages never resume AI. */
export async function handoffSocialConversation(conversationId: string, reason: string, expectedVersion?: number) {
  return db.$transaction(async tx => {
    const changed = await tx.socialLeadConversation.updateMany({
      where: { id: conversationId, resolvedAt: null, aiPausedAt: null, ...(expectedVersion === undefined ? {} : { aiControlVersion: expectedVersion }) },
      data: { aiPausedAt: new Date(), aiHandoffOfferedAt: null, aiHandoffOfferMessageId: null, aiHandoffReason: reason.slice(0, 1000), aiHandoffAcknowledgedAt: null, aiControlVersion: { increment: 1 } },
    });
    if (!changed.count) return changed;
    const thread = await tx.socialLeadConversation.findUniqueOrThrow({ where: { id: conversationId }, select: { aiControlVersion: true, platform: true, calendar: { select: { managerId: true, collaborators: { select: { creatorId: true, role: true, permissions: true, customPermissions: true } } } } } });
    if (hasConversationWorkflow(thread.platform)) {
      const [waiting] = await unansweredMessages(tx, conversationId);
      if (waiting) await tx.socialLeadConversation.updateMany({
        where: { id: conversationId, waitingSince: null },
        data: { waitingSince: waiting.platformCreatedAt, responseStage: 0, responseVersion: { increment: 1 } },
      });
    }
    await tx.inboxHandoffNotification.createMany({ data: handoffRecipientIds(thread.calendar.managerId, thread.calendar.collaborators).map(recipientId => ({ conversationId, eventVersion: thread.aiControlVersion, recipientId })), skipDuplicates: true });
    return changed;
  });
}

/** Explicit requests bypass generation, so even a model failure cannot ignore them. */
export function explicitHumanRequest(text: string): boolean {
  return /\b(?:speak|talk|chat|connect|transfer)\s+(?:me\s+)?(?:to|with)\s+(?:a\s+|an\s+|your\s+|the\s+)?(?:real\s+|human\s+)?(?:human|person|agent|representative|manager|owner|someone)\b/i.test(text)
    || /\b(?:want|need|prefer|like)\s+(?:to\s+(?:speak|talk|chat)\s+(?:to|with)\s+)?(?:a\s+|your\s+|a member of (?:your|the)\s+)?(?:human|person|sales rep(?:resentative)?|team member|team)\b/i.test(text)
    || /^\s*yes[\s,.:!–—-]+(?:please\s+)?connect me(?:\s+please)?[.!?\s]*$/i.test(text)
    || /^\s*(?:human|real person|human agent|agent|representative)(?:\s+please)?[.!?\s]*$/i.test(text)
    || /\b(?:stop|don['’]?t|do not)\s+(?:using\s+)?(?:the\s+)?(?:bot|ai|automated replies)\b/i.test(text);
}

export function requiredHandoffReason(text: string): string | null {
  if (explicitHumanRequest(text)) return "The customer asked to speak to a person.";
  return null;
}
